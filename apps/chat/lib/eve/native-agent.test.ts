import { accountPolicy } from "../../agent/lib/chat/policy";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { dynamicEvaluate } from "@eve-test/dist/src/dynamic/definition.js";
import { MockLanguageModelV4 } from "ai/test";
import { testDynamicContext } from "../../tests/helpers/eve-dynamic-context";
import agent from "../../agent/agent";
import instructions from "../../agent/instructions/chat";
import { chatPolicy } from "./operations/policy";

const mocks = vi.hoisted(() => ({
  resolve: vi.fn(),
  defaultModel: vi.fn(),
  billing: { debit: undefined },
  profileModel: vi.fn(),
  modelSettings: { modelIds: ["test/allowed"], model: "test/preferred" },
}));
vi.mock("@/agent/options", () => ({ agentOptions: { model: "test/native" } }));
const resolve = dynamicEvaluate(agent.model);
vi.mock("@/lib/model-policy", () => ({
  modelPolicy: mocks.modelSettings,
}));
vi.mock("@/integrations/billing", () => ({ billing: mocks.billing }));
vi.mock("@/chatjs/generated/installed-session-profiles", () => ({
  installedSessionProfiles: [
    { authenticator: "chatjs-guest", resolveModel: mocks.profileModel },
  ],
}));
vi.mock("./model-selection", () => ({
  loadDefaultEveWebModelId: mocks.defaultModel,
}));
vi.mock("./resolve-model", () => ({ resolveConfiguredModel: mocks.resolve }));
vi.mock("./connection-env", () => ({
  getEveEnv: () => ({ EVE_GATEWAY_SECRET: "fixture-secret" }),
}));
vi.mock("./session-model", () => {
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
  vi.stubEnv("CHAT_APP_ORIGIN", undefined);
  mocks.modelSettings.modelIds = ["test/allowed"];
  mocks.defaultModel.mockResolvedValue("test/allowed");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const resolveInstructions = dynamicEvaluate(instructions);

test.each(["slack-webhook", "discord", "schedule", undefined])(
  "native caller %s resolves the native model without a ChatJS account or ledger",
  async (authenticator) => {
    const identity = {
      authenticator: authenticator ?? "runtime",
      principalId: "native-caller",
      principalType: "user",
      attributes: { modelId: "untrusted/override" },
    };
    vi.stubEnv("CHAT_APP_ORIGIN", "https://chat.example.test");
    const fetchPolicy = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchPolicy);
    const ctx = testDynamicContext({
      session: {
        id: "native",
        auth: { current: identity, initiator: identity },
      },
    });
    expect(await resolve(ctx)).toBe("test/native");
    expect(await resolveInstructions(ctx)).toBeNull();
    expect(fetchPolicy).not.toHaveBeenCalled();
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

test("a connected Chat selects the prompt and model once per turn without replacing worker execution", async () => {
  vi.stubEnv("CHAT_APP_ORIGIN", "https://chat.example.test");
  const modelId = "example/remote";
  mocks.resolve.mockResolvedValue({
    model: new MockLanguageModelV4({ modelId }),
  });
  const fetchPolicy = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({
        metered: false,
        storageReady: true,
        modelId,
        instructions: "Remote instructions",
      })
    )
    .mockResolvedValueOnce(
      Response.json({
        metered: false,
        storageReady: true,
        modelId: "other/model",
        instructions: "Replaced",
      })
    )
    .mockResolvedValueOnce(
      Response.json({
        modelId,
        instructions: "Remote instructions",
        metered: false,
        storageReady: true,
        credentials: "unexpected",
      })
    )
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", fetchPolicy);
  const identity = {
    authenticator: "chatjs-gateway",
    principalId: "owner",
    principalType: "user",
    attributes: { modelId },
  };
  const ctx = testDynamicContext({
    session: { id: "remote", auth: { current: identity, initiator: identity } },
    turn: { id: "one", status: "running", input: [] },
  });
  await resolve(ctx);
  expect(await resolveInstructions(ctx)).toMatchObject({
    content: "Remote instructions",
  });
  expect(mocks.resolve).toHaveBeenCalledWith(modelId);
  await expect(accountPolicy(ctx)).resolves.toMatchObject({
    storageReady: true,
  });
  await expect(
    accountPolicy({
      ...ctx,
      session: { ...ctx.session, auth: { initiator: identity, current: null } },
    })
  ).resolves.toMatchObject({ storageReady: false });
  expect(fetchPolicy).toHaveBeenCalledOnce();
  const [call] = fetchPolicy.mock.calls;
  expect(await new Request(...call).json()).toEqual({
    operation: "policy",
    input: { requested: modelId, selectedTool: null },
  });
  const next = testDynamicContext({
    ...ctx,
    turn: { id: "two", status: "running", input: [] },
  });
  await expect(resolve(next)).rejects.toThrow("different model");
  await expect(resolve(next)).rejects.toThrow();
  await expect(resolve(next)).rejects.toThrow("unavailable");
  expect(mocks.resolve).toHaveBeenCalledOnce();
});

test("Chat rechecks retained models and validates selected tools against the app catalog", async () => {
  await expect(
    chatPolicy({ retained: "test/removed", selectedTool: null })
  ).resolves.toMatchObject({ modelId: "test/allowed" });
  await expect(
    chatPolicy({ requested: "test/allowed", selectedTool: "unknown-tool" })
  ).rejects.toThrow();
});

test("Chat reports storage readiness without exposing its storage credential", async () => {
  vi.stubEnv("AWS_ENDPOINT_URL_S3", "private-storage-endpoint");
  const policy = await chatPolicy({
    requested: "test/allowed",
    selectedTool: null,
  });
  expect(policy.storageReady).toBe(true);
  expect(JSON.stringify(policy)).not.toContain("private-storage-endpoint");
  vi.stubEnv("AWS_ENDPOINT_URL_S3", "");
  expect(
    await chatPolicy({ requested: "test/allowed", selectedTool: null })
  ).toMatchObject({ storageReady: false });
});
