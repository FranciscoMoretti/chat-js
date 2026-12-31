import { dynamicEvaluate } from "@eve-test/dist/src/dynamic/definition.js";
import { testDynamicContext } from "../../tests/helpers/eve-dynamic-context";
import { testHookContext } from "../../tests/helpers/eve-hook-context";
import type { HookContext } from "eve/hooks";
import { beforeEach, expect, test, vi } from "vitest";

import conversation from "@/chatjs/plugins/projects/conversation-hook";
import followups from "@/agent/hooks/followup-suggestions";
import instructions from "@/chatjs/plugins/projects/instructions";

const projectInstructionsPrefix =
  "Current project instructions for this turn. Follow these instructions even when a previous assistant reply used different project instructions. Previous assistant replies are conversation history.";

const mocks = vi.hoisted(() => {
  const state: { content: string | null } = { content: null };
  return {
    followups: vi.fn(),
    project: vi.fn(),
    resolve: vi.fn(),
    state,
  };
});
vi.mock("@/chatjs/plugins/followup-suggestions/generate-suggestions", () => ({
  generateEveFollowupSuggestions: mocks.followups,
}));
vi.mock("eve/context", () => ({
  defineState: <Value>(
    _name: string,
    initial: () => Value
  ): { get: () => Value } => ({ get: initial }),
}));
vi.mock("eve/hooks", () => ({
  defineHook: <Value>(value: Value): Value => value,
}));

vi.mock("@/chatjs/plugins/projects/instructions-state", () => ({
  projectInstructions: {
    get: (): typeof mocks.state => mocks.state,
    update: (update: () => { content: string | null }): void => {
      mocks.state = update();
    },
  },
}));
vi.mock("./operations/binding", () => ({ confirmChatBinding: mocks.resolve }));
vi.mock("../db/owned-chats", () => ({
  recordEveConversationActivity: vi.fn(),
}));
vi.mock("@/chatjs/generated/installed-chat", async () => {
  const { default: handler0 } =
    await import("@/chatjs/plugins/projects/conversation/lifecycle");
  const { default: handler1 } =
    await import("@/chatjs/plugins/followup-suggestions/conversation/lifecycle");
  return {
    installedChat: [
      {
        pluginId: "projects",
        ...handler0,
      },
      {
        pluginId: "followup-suggestions",
        ...handler1,
      },
    ],
  };
});
vi.mock("@/chatjs/plugins/projects/database/project-queries", () => ({
  getEveConversationProject: mocks.project,
}));

const hookContext = (
  sequence: number,
  parent?: HookContext["session"]["parent"]
): HookContext<"*"> => ({
  ...testHookContext(),
  agent: { name: "chatjs" },
  channel: { kind: "http", metadata: {} },
  cancel: (): never => {
    throw new Error("Unexpected cancellation");
  },
  getSandbox: (): never => {
    throw new Error("Unexpected sandbox access");
  },
  session: {
    auth: {
      current: null,
      initiator: {
        attributes: {
          chatjsReservationId: "01912345-1234-7123-8123-123456789abc",
        },
        authenticator: "chatjs-gateway",
        principalId: "owner",
        principalType: "user",
      },
    },
    id: "native-session",
    parent,
    turn: { id: `turn_${sequence}`, sequence },
  },
});

const startTurn = async (
  sequence: number,
  parent?: HookContext["session"]["parent"]
) =>
  await conversation.events?.["turn.started"]?.(
    {
      data: {
        turnId: `turn_${sequence}`,
        cause: { deliveryId: `delivery_${sequence}` },
        follows: null,
      },
      type: "turn.started",
    },
    hookContext(sequence, parent)
  );

const readInstructions = async () =>
  await dynamicEvaluate(instructions)(
    testDynamicContext({
      session: hookContext(0).session,
    })
  );

beforeEach(() => {
  vi.resetAllMocks();
  mocks.state.content = null;
  mocks.resolve.mockImplementation(({ sessionId }: { sessionId: string }) => ({
    branchId: "conversation",
    ownerId: "owner",
    sessionId,
  }));
});

test("refreshes project instructions for each turn and clears them after detachment", async () => {
  mocks.project.mockResolvedValueOnce({ instructions: "First instruction" });
  await startTurn(0);
  expect(mocks.resolve).toHaveBeenCalledWith(
    {
      ownerId: "owner",
      sessionId: "native-session",
      reservationId: "01912345-1234-7123-8123-123456789abc",
    },
    expect.any(AbortSignal)
  );
  expect(mocks.project).toHaveBeenCalledWith("owner", "conversation");
  expect(await readInstructions()).toMatchObject({
    content: `${projectInstructionsPrefix}\n\nProject instructions:\nFirst instruction`,
  });
  const updatedProject = Promise.withResolvers<{ instructions: string }>();
  mocks.project.mockReturnValueOnce(updatedProject.promise);
  const started = startTurn(1);
  try {
    expect(await readInstructions()).toBeNull();
  } finally {
    updatedProject.resolve({ instructions: "Edited instruction" });
    await started;
  }
  expect(await readInstructions()).toMatchObject({
    content: `${projectInstructionsPrefix}\n\nProject instructions:\nEdited instruction`,
  });
  mocks.project.mockResolvedValueOnce(null);
  await startTurn(2);
  expect(await readInstructions()).toBeNull();
});

test("propagates required context failures and removes the previous turn's instructions", async () => {
  mocks.state.content = "Stale instructions";
  mocks.project.mockRejectedValueOnce(new Error("Database unavailable"));
  await expect(startTurn(1)).rejects.toThrow("Database unavailable");
  expect(await readInstructions()).toBeNull();
  mocks.resolve.mockRejectedValueOnce(new Error("Unbound session"));
  await expect(startTurn(2)).rejects.toThrow("Unbound session");
  expect(mocks.project).toHaveBeenCalledTimes(1);
});

// A nested child must use the root branch, not the immediate parent's session.
test("loads root project context for descendants", async () => {
  mocks.project.mockResolvedValueOnce({
    instructions: "Root project instruction",
  });
  await startTurn(0, {
    callId: "child-call",
    rootSessionId: "root-native",
    sessionId: "intermediate-child",
    turn: { id: "turn_7", sequence: 7 },
  });
  expect(mocks.resolve).toHaveBeenCalledWith(
    { ownerId: "owner", sessionId: "root-native", reservationId: undefined },
    expect.any(AbortSignal)
  );
  expect(await readInstructions()).toMatchObject({
    content: `${projectInstructionsPrefix}\n\nProject instructions:\nRoot project instruction`,
  });
});

test("generates user follow-up suggestions only for the root session", async () => {
  await followups.events?.["turn.settled"]?.(
    {
      data: { turnId: "turn_0", outcome: "completed" },
      type: "turn.settled",
    },
    hookContext(0, {
      callId: "child-call",
      rootSessionId: "root-native",
      sessionId: "root-native",
      turn: { id: "turn_7", sequence: 7 },
    })
  );
  expect(mocks.followups).not.toHaveBeenCalled();
  await followups.events?.["turn.settled"]?.(
    {
      data: { turnId: "turn_0", outcome: "completed" },
      type: "turn.settled",
    },
    hookContext(0)
  );
  expect(mocks.followups).toHaveBeenCalledExactlyOnceWith(
    { user: "", assistant: "" },
    expect.objectContaining({
      ownerId: "owner",
      sessionId: "native-session",
      turnId: "turn_0",
      eventId: JSON.stringify(["native-session", "turn_0", "completed"]),
    })
  );
});
