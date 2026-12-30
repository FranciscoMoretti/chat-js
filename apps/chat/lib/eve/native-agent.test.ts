import { beforeEach, expect, test, vi } from "vitest";
import { dynamicEvaluate } from "@eve-test/dist/src/dynamic/definition.js";
import { MockLanguageModelV4 } from "ai/test";
import { testDynamicContext } from "../../tests/helpers/eve-dynamic-context";
import agent from "../../agent/agent";

const mocks = vi.hoisted(() => ({
  resolve: vi.fn(),
  defaultModel: vi.fn(),
  billing: { debit: undefined },
  profileModel: vi.fn(),
  modelSettings: { modelIds: ["test/allowed"], model: "test/preferred" },
}));
vi.mock("@/lib/agent-config", () => ({ agentModel: "test/native" }));
const resolve = dynamicEvaluate(agent.model);
vi.mock("@/integrations/models", () => ({
  webModels: mocks.modelSettings,
}));
vi.mock("@/integrations/billing", () => ({ billing: mocks.billing }));
vi.mock("@/chatjs/generated/installed-session-profiles", () => ({
  installedSessionProfiles: [
    { authenticator: "chatjs-guest", resolveModel: mocks.profileModel },
  ],
}));
vi.mock("./model-selection", () => ({
  loadDefaultEveWebModelId: mocks.defaultModel,
  resolveEveModel: mocks.resolve,
}));
vi.mock("../../agent/lib/chat/session-model", () => {
  throw new Error("Unmetered agents must not load session accounting.");
});
vi.mock("./tool-availability", () => ({
  installedToolAvailabilityMiddleware: () => ({ specificationVersion: "v4" }),
}));
vi.mock("eve/context", () => ({
  defineState: <T>(_name: string, initial: () => T) => {
    let value = initial();
    return {
      get: () => value,
      update: (update: (state: T) => T) => {
        value = update(value);
      },
    };
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.modelSettings.modelIds = ["test/allowed"];
  mocks.defaultModel.mockResolvedValue("test/allowed");
});

test.each(["slack-webhook", "discord", "schedule", undefined])(
  "native caller %s resolves the native model without a ChatJS account or ledger",
  async (authenticator) => {
    const identity = {
      authenticator: authenticator ?? "runtime",
      principalId: "native-caller",
      principalType: "user",
      attributes: { modelId: "untrusted/override" },
    };
    expect(
      await resolve(
        testDynamicContext({
          session: {
            id: "native",
            auth: { current: identity, initiator: identity },
          },
        })
      )
    ).toBe("test/native");
    expect(mocks.resolve).not.toHaveBeenCalled();
  }
);

test("web model selection rejects models outside an explicit list", async () => {
  const identity = {
    authenticator: "chatjs-gateway",
    principalId: "owner",
    principalType: "user",
    attributes: { modelId: "untrusted/override" },
  };
  await expect(
    resolve(
      testDynamicContext({
        session: {
          id: "native",
          auth: { current: identity, initiator: identity },
        },
      })
    )
  ).rejects.toThrow("not enabled");
  expect(mocks.resolve).not.toHaveBeenCalled();
});

test("web chat without billing resolves its model without an accounting adapter", async () => {
  const model = new MockLanguageModelV4({ modelId: "test/allowed" });
  mocks.resolve.mockResolvedValue({ model });
  const identity = {
    authenticator: "chatjs-gateway",
    principalId: "owner",
    principalType: "user",
    attributes: {},
  };
  await resolve(
    testDynamicContext({
      session: {
        id: "web-without-billing",
        auth: { current: identity, initiator: identity },
      },
    })
  );
  expect(mocks.defaultModel).toHaveBeenCalledWith("test/preferred");
  expect(mocks.resolve).toHaveBeenCalledWith("test/allowed");
});

test("an empty list lets the gateway resolve a discovered web model", async () => {
  mocks.modelSettings.modelIds = [];
  const modelId = "test/discovered";
  mocks.resolve.mockResolvedValue({
    model: new MockLanguageModelV4({ modelId }),
  });
  const identity = {
    authenticator: "chatjs-gateway",
    principalId: "owner",
    principalType: "user",
    attributes: { modelId },
  };
  await resolve(
    testDynamicContext({
      session: {
        id: "web-discovery",
        auth: { current: identity, initiator: identity },
      },
    })
  );
  expect(mocks.resolve).toHaveBeenCalledWith(modelId);
  expect(mocks.defaultModel).not.toHaveBeenCalled();
});

test("the guest profile owns selection and a failure never falls back to native execution", async () => {
  const identity = {
    authenticator: "chatjs-guest",
    principalId: "guest",
    principalType: "user",
    attributes: {},
  };
  const ctx = testDynamicContext({
    session: { id: "guest", auth: { current: identity, initiator: identity } },
  });
  const selection = {
    model: new MockLanguageModelV4({ modelId: "test/guest" }),
  };
  mocks.profileModel
    .mockResolvedValueOnce(selection)
    .mockRejectedValueOnce(new Error("Access revoked"));
  expect(await resolve(ctx)).toBe(selection);
  expect(mocks.profileModel).toHaveBeenCalledWith(ctx, "test/native");
  await expect(resolve(ctx)).rejects.toThrow("Access revoked");
  expect(mocks.resolve).not.toHaveBeenCalled();
});

test("a missing session profile cannot fall through to the native model", async () => {
  const identity = {
    authenticator: "chatjs-removed",
    principalId: "guest",
    principalType: "user",
    attributes: {},
  };
  await expect(
    resolve(
      testDynamicContext({
        session: {
          id: "removed",
          auth: { current: identity, initiator: identity },
        },
      })
    )
  ).rejects.toThrow("not installed");
});
