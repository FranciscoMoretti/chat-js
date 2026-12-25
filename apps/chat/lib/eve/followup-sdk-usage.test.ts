import { accountTurn } from "./session-identity";
import { textModel } from "../../tests/helpers/text-model";
import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, expect, it, vi } from "vitest";

import { generateEveFollowupSuggestions } from "@/chatjs/plugins/followup-suggestions/generate-suggestions";

const model = textModel("This is not valid JSON", {
  cost: "0.00001",
  generationId: "paid-invalid-output",
});
const mocks = vi.hoisted(() => ({
  resolveEveModel: vi.fn(),
  authorize: vi.fn(),
  begin: vi.fn(),
  finish: vi.fn(),
  logError: vi.fn(),
  claim: vi.fn(),
  finishSuggestions: vi.fn(),
}));
vi.mock("@/chatjs/plugins/followup-suggestions/followup-queries", () => ({
  claimEveFollowup: mocks.claim,
  finishEveFollowup: mocks.finishSuggestions,
}));
vi.mock("../logger", () => ({
  createModuleLogger: () => ({ error: mocks.logError }),
}));
vi.mock("../db/eve-model-ledger", () => ({
  eveModelLedger: {
    authorize: mocks.authorize,
    begin: mocks.begin,
    finish: mocks.finish,
  },
}));
vi.mock("../db/eve-subagents", () => ({ registerEveSubagent: vi.fn() }));
vi.mock("./conversation-scope", () => ({
  resolveEveConversationScope: vi.fn(),
}));
vi.mock("./model-selection", () => ({
  resolveEveModel: mocks.resolveEveModel,
}));
// vi.mock factories are hoisted, but the resolved model is configured after this module initializes it.
beforeEach(() => {
  vi.clearAllMocks();
  mocks.claim.mockResolvedValue("chat");
  mocks.finishSuggestions.mockResolvedValue(null);
  mocks.resolveEveModel.mockResolvedValue({ model, modelOptions: {} });
  mocks.begin.mockReset();
  mocks.finish.mockReset();
});
vi.mock("../agent-config", () => ({
  agentConfig: {
    tools: {
      followupSuggestions: {
        default: "google/gemini-2.5-flash-lite",
        enabled: true,
      },
    },
  },
}));

const completion = (principalId: string) => {
  const turn = accountTurn(
    {
      id: "session",
      parent: undefined,
      auth: {
        initiator: {
          principalId,
          principalType: "user",
          authenticator: "chatjs-gateway",
          attributes: {},
        },
        current: null,
      },
    },
    "turn"
  );
  if (!turn) {
    throw new Error("Expected an account turn");
  }
  return { ...turn, eventId: "completion" };
};

it("the real AI SDK delivers usage before rejecting invalid structured suggestions", async () => {
  await generateEveFollowupSuggestions(
    { assistant: "Because.", user: "Why?" },
    completion("owner")
  );
  expect(mocks.begin).toHaveBeenCalledOnce();
  expect(mocks.finish).toHaveBeenCalledWith(
    expect.objectContaining({
      ownerId: "owner",
      sessionId: "session",
      turnId: "turn",
    }),
    expect.objectContaining({
      providerMetadata: {
        gateway: { cost: "0.00001", generationId: "paid-invalid-output" },
      },
    })
  );
  expect(model.doGenerateCalls).toHaveLength(1);
});

it("refuses an unauthorized follow-up without generating or recording an attempt", async () => {
  const unauthorized = new MockLanguageModelV4();
  mocks.resolveEveModel.mockResolvedValue({
    model: unauthorized,
    modelOptions: {},
  });
  mocks.authorize.mockRejectedValueOnce(new Error("owner mismatch"));
  await generateEveFollowupSuggestions(
    { assistant: "Because.", user: "Why?" },
    completion("other")
  );
  expect(mocks.authorize).toHaveBeenCalledOnce();
  expect(unauthorized.doGenerateCalls).toHaveLength(0);
  expect(mocks.begin).not.toHaveBeenCalled();
  expect(mocks.finish).not.toHaveBeenCalled();
  expect(mocks.finishSuggestions).not.toHaveBeenCalled();
});

it("leaves a rejected provider attempt unpriced without retrying or inventing a receipt", async () => {
  const failedModel = new MockLanguageModelV4({
    doGenerate: vi.fn().mockRejectedValue(new Error("provider unavailable")),
  });
  mocks.resolveEveModel.mockResolvedValue({
    model: failedModel,
    modelOptions: {},
  });
  await generateEveFollowupSuggestions(
    { assistant: "Because.", user: "Why?" },
    completion("owner")
  );
  expect(mocks.begin).toHaveBeenCalledOnce();
  expect(mocks.finish).not.toHaveBeenCalled();
  expect(failedModel.doGenerateCalls).toHaveLength(1);
  expect(mocks.logError).toHaveBeenCalledWith(
    {
      eventId: "completion",
      sessionId: "session",
      turnId: "turn",
      errorType: "Error",
    },
    "Follow-up generation or storage failed"
  );
});

it("returns valid suggestions despite a failed receipt write", async () => {
  mocks.finish.mockRejectedValue(new Error("receipt storage unavailable"));
  const suggestions = [
    "What comes next?",
    "Why does that happen?",
    "Can you explain more?",
  ];
  const successfulModel = textModel(JSON.stringify({ suggestions }), {
    cost: "0.001",
  });
  mocks.resolveEveModel.mockResolvedValue({
    model: successfulModel,
    modelOptions: {},
  });
  await generateEveFollowupSuggestions(
    { assistant: "Because.", user: "Why?" },
    completion("owner")
  );
  expect(mocks.finishSuggestions).toHaveBeenCalledWith(
    "owner",
    "chat",
    "completion",
    suggestions
  );
  expect(successfulModel.doGenerateCalls).toHaveLength(1);
  expect(mocks.finish).toHaveBeenCalledOnce();
  expect(mocks.logError).toHaveBeenCalledWith(
    expect.objectContaining({
      errorType: "error",
      stage: "receipt",
      sessionId: "session",
      turnId: "turn",
    }),
    "Eve accounting requires review"
  );
});

it("does not bind paid suggestions to a service, guest or changed account", () => {
  const owner = {
    principalId: "owner",
    principalType: "user",
    attributes: {},
    authenticator: "chatjs-gateway",
  } as const;
  const root = { id: "session", parent: undefined };
  for (const auth of [
    {
      initiator: { ...owner, principalType: "service" as const },
      current: null,
    },
    { initiator: { ...owner, authenticator: "guest" }, current: null },
    { initiator: owner, current: { ...owner, principalId: "other" } },
  ]) {
    expect(accountTurn({ ...root, auth }, "turn")).toBeNull();
  }
});
