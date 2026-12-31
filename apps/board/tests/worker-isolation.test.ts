import { boardAgentAccess } from "../lib/board/agent-access";
import { boardModelPolicy } from "../lib/board/model-policy";
import * as destinations from "../lib/workspace/destination";
import { projectAgent } from "../lib/eve/project-agent";
import { wrapLanguageModel } from "ai";
import { threadPolicy } from "../chatjs/shared/board/thread-model";
import { MockLanguageModelV4 } from "ai/test";
import * as gateway from "../lib/eve/resolve-model";
import * as profiles from "../lib/workspace/agent-profiles";
import * as grants from "../lib/workspace/native-agent-grants";
import * as agents from "../lib/workspace/native-agents";
import { agentProfileHandle } from "../lib/workspace/agent-profile";
import agent from "../agent/agent";
import { boardSession } from "../agent/lib/board/session";
import { authorizeBoardTool } from "../agent/lib/board/tools";
import { expect, test, spyOn } from "bun:test";
import type { DynamicContext } from "eve";
import { conversationOf } from "eve/client";
import { dynamicEvaluate } from "@eve-test/dist/src/dynamic/definition.js";
import { bindSessionPolicy } from "../lib/eve/session-policy";
import { allowBoardTool } from "../agent/lib/board/approval";
import instructions from "../agent/instructions/board";
import endTurn from "../agent/tools/end_turn";
import githubIssue from "../agent/tools/github_issue";
import setupSteps from "../agent/tools/setup_steps";
import vb from "../agent/tools/vb";

const slack = {
  authenticator: "slack-webhook",
  principalType: "user",
  principalId: "user",
  attributes: { boardThread: "42" },
};
const board = { ...slack, authenticator: "board", principalType: "service" };
const participant = {
  ...board,
  attributes: { boardThread: "42", boardParticipant: "bot" },
};

const workspace = {
  ...board,
  attributes: {
    boardThread: "42",
    boardAddress: "b".repeat(64),
    boardWorkspace: crypto.randomUUID(),
    boardUser: "owner",
    boardMembership: "membership",
  },
};

const context = (auth: DynamicContext["session"]["auth"]): DynamicContext => ({
  session: { id: "session", auth },
  channel: { kind: "http", metadata: {} },
  model: { id: "test/model" },
  now: new Date(0),
  turn: null,
  view: conversationOf([]).view,
  messages: async () => await Promise.resolve([]),
  memo: async (_key, run) =>
    await run({
      idempotencyKey: "test",
      abortSignal: new AbortController().signal,
    }),
  getSandbox: () => {
    throw new Error("Unexpected sandbox access");
  },
});

test("a channel supplying a thread ID cannot acquire Board tools or instructions", async () => {
  const native = context({ current: slack, initiator: slack });
  expect(await dynamicEvaluate(instructions)(native)).toBeNull();
  const team = context({ current: board, initiator: board });
  const restricted = context({ current: participant, initiator: participant });
  const personal = context({ current: workspace, initiator: workspace });
  for (const resolve of [
    dynamicEvaluate(vb),
    dynamicEvaluate(githubIssue),
    dynamicEvaluate(setupSteps),
  ]) {
    expect(resolve(native)).toBeNull();
    expect(resolve(restricted)).toBeNull();
    expect(resolve(personal)).toBeNull();
    expect(resolve(team)).toBeTruthy();
  }
  expect(dynamicEvaluate(endTurn)(personal)).toBeNull();
  expect(dynamicEvaluate(endTurn)(native)).toBeNull();
  expect(dynamicEvaluate(endTurn)(restricted)).toBeNull();
});

const testModel = () => ({ model: "test/model" });

test("Board restrictions run before an agent's approval policy for unrelated tools", async () => {
  const calls: string[] = [];
  const policy = bindSessionPolicy(
    {
      approval: ({ toolName }) => {
        calls.push(toolName);
        return "approved";
      },
    },
    { allowTool: allowBoardTool, model: testModel }
  ).approval;
  const approve = async (
    auth: DynamicContext["session"]["auth"],
    toolName = "custom"
  ) =>
    await policy({
      session: { id: "session", auth, turn: { id: "turn", sequence: 0 } },
      getSandbox: () => {
        throw new Error("Unexpected sandbox access");
      },
      toolName,
      callId: "call",
      abortSignal: new AbortController().signal,
    });
  expect(await approve({ current: slack, initiator: slack })).toBe("approved");
  expect(await approve({ current: board, initiator: board })).toBe("approved");
  expect(await approve({ current: participant, initiator: board })).toBe(
    "denied"
  );
  expect(await approve({ current: board, initiator: participant })).toBe(
    "denied"
  );
  expect(await approve({ current: workspace, initiator: workspace })).toBe(
    "denied"
  );
  expect(await approve({ current: board, initiator: workspace })).toBe(
    "denied"
  );
  expect(await approve({ current: workspace, initiator: board })).toBe(
    "denied"
  );
  const watcher = {
    ...board,
    authenticator: "board-watcher",
    attributes: { chatjsAgentId: "agent" },
  };
  expect(await approve({ current: watcher, initiator: watcher })).toBe(
    "denied"
  );
  expect(await approve({ current: board, initiator: board }, "agent")).toBe(
    "denied"
  );
  expect(await approve({ current: slack, initiator: slack }, "agent")).toBe(
    "approved"
  );
  expect(calls).toEqual(["custom", "custom", "agent"]);
});

test("a channel cannot bypass author denial or fall back when its own policy fails", async () => {
  const ctx = context({ current: slack, initiator: slack });
  const input = {
    session: { ...ctx.session, turn: { id: "turn", sequence: 0 } },
    getSandbox: ctx.getSandbox,
    callId: "call",
    toolName: "cite",
    abortSignal: new AbortController().signal,
  };
  let checks = 0;
  const agentOptions = {
    approval: () => {
      checks += 1;
      return "denied" as const;
    },
  };
  expect(
    await bindSessionPolicy(agentOptions, {
      model: testModel,
      allowTool: () => true,
    }).approval(input)
  ).toBe("denied");
  expect(
    await bindSessionPolicy(
      {},
      { model: testModel, allowTool: () => true }
    ).approval(input)
  ).toBeUndefined();
  const failed = bindSessionPolicy(agentOptions, {
    model: testModel,
    allowTool: () => {
      throw new Error("Unavailable");
    },
  });
  await expect(failed.approval(input)).rejects.toThrow("Unavailable");
  expect(checks).toBe(1);
});

test("a workspace grant must still be current when model execution starts", async () => {
  const scope = boardSession(
    context({ current: workspace, initiator: workspace }).session
  );
  if (scope?.kind !== "workspace") {
    throw new Error("Invalid workspace fixture");
  }
  const lookup = spyOn(destinations, "currentDestination")
    .mockResolvedValueOnce({
      email: "member@example.test",
      emailVerified: true,
      handle: "member",
      profile: "m-member",
      agent: null,
    })
    .mockRejectedValue(new Error("Access expired"));
  try {
    const policy = await boardModelPolicy(scope, "test/model");
    await expect(policy.authorize(20)).rejects.toThrow("Access expired");
    expect(lookup).toHaveBeenCalledTimes(2);
  } finally {
    lookup.mockRestore();
  }
});

test("a team workflow child can run the project model without Board authority", async () => {
  const parent = {
    sessionId: "parent",
    rootSessionId: "parent",
    callId: "call",
    turn: { id: "turn", sequence: 0 },
  };
  const auth = { current: board, initiator: board };
  const session = { id: "child", parent, auth };
  const channel: DynamicContext["channel"] = { kind: "subagent", metadata: {} };
  const ctx = { ...context(auth), session, channel };
  expect(boardSession(session, channel)).toBeNull();
  expect(await dynamicEvaluate(instructions)(ctx)).toBeNull();
  expect(dynamicEvaluate(vb)(ctx)).toBeNull();
  expect(dynamicEvaluate(githubIssue)(ctx)).toBeNull();
  expect(await authorizeBoardTool({ auth: board, channel, tool: "read" })).toBe(
    false
  );
  for (const current of [participant, workspace]) {
    expect(
      boardSession({ ...session, auth: { current, initiator: current } })?.kind
    ).toBe("invalid");
    expect(
      boardSession({ ...session, auth: { current: board, initiator: current } })
        ?.kind
    ).toBe("invalid");
  }
});

test("native and team sessions use the configured gateway, invalid Board identities stop before model selection", async () => {
  const model = new MockLanguageModelV4({ modelId: "fixture/default" });
  const resolve = spyOn(gateway, "resolveConfiguredModel").mockResolvedValue({
    model,
    modelOptions: { providerOptions: {} },
  });
  const choose = dynamicEvaluate(agent.model);
  try {
    const foreign = { ...slack, attributes: workspace.attributes };
    await Promise.all(
      [foreign, board, null].map(async (identity) => {
        const ctx = context({ current: identity, initiator: identity });
        expect(await choose(ctx)).toMatchObject({ model });
      })
    );
    const changed = context({ current: board, initiator: workspace });
    await expect(choose(changed)).rejects.toThrow("Invalid Board session");
    await expect(dynamicEvaluate(instructions)(changed)).rejects.toThrow(
      "Invalid Board session"
    );
    expect(resolve).toHaveBeenCalledTimes(3);
  } finally {
    resolve.mockRestore();
  }
});

test("the watcher profile agrees across the channel and approval, and revocation stops a later tool call", async () => {
  const id = crypto.randomUUID();
  const profile = agentProfileHandle(id);
  const watcher = {
    ...board,
    authenticator: "board-watcher",
    principalId: "board+m-human",
    attributes: {
      chatjsAgentId: id,
      chatjsBoardProfile: profile,
      profile: "m-human",
      principal: "board",
      thread_id: "42",
    },
  };
  const auth = { current: watcher, initiator: watcher };
  const ctx = context(auth);
  const channel = {
    kind: "board",
    metadata: { boardProfile: profile, boardThread: "42" },
  };
  const scope = {
    kind: "agent",
    agentId: id,
    profile,
    author: "m-human",
  } as const;
  expect(boardSession(ctx.session, channel)).toEqual(scope);
  expect(boardSession(ctx.session)).toEqual(scope);
  expect(
    boardSession(ctx.session, { metadata: { boardProfile: "other" } })?.kind
  ).toBe("invalid");
  expect(boardSession(ctx.session, ctx.channel)?.kind).toBe("invalid");
  const enabled = spyOn(agents, "nativeAgentsEnabled").mockReturnValue(true);
  const active = spyOn(profiles, "nativeAuthorActive").mockResolvedValue(true);
  const granted = {
    agent: {
      id,
      name: "Worker",
      instructions: "",
      sharedWith: [],
      handle: profile,
      model: null,
      paused: false,
      revision: 1,
    },
    path: "workspace/",
    permissions: ["read", "post", "react", "label"] as const,
  };
  const grant = spyOn(grants, "nativeAgentGrant")
    .mockResolvedValueOnce(granted)
    .mockResolvedValue(null);
  try {
    expect(
      await authorizeBoardTool({
        auth: watcher,
        channel,
        tool: "complete_task",
      })
    ).toBe(true);
    const policy = bindSessionPolicy(
      {
        approval: () => "approved",
      },
      { allowTool: allowBoardTool, model: testModel }
    ).approval;
    const input = {
      session: { ...ctx.session, turn: { id: "turn", sequence: 0 } },
      getSandbox: ctx.getSandbox,
      callId: "call",
      abortSignal: new AbortController().signal,
    };
    expect(await policy({ ...input, toolName: "complete_task" })).toBe(
      "denied"
    );
    expect(grant).toHaveBeenCalledTimes(1);
    expect(await policy({ ...input, toolName: "board__complete_task" })).toBe(
      "denied"
    );
    expect(grant).toHaveBeenCalledTimes(2);
    grant.mockResolvedValue(granted);
    let caller = scope;
    const access = boardAgentAccess(() => caller);
    const mounted = await access.multiTenant.session({ profile });
    if (!mounted) {
      throw new Error("Expected a mounted agent");
    }
    expect(await mounted.outgoing()).toBeUndefined();
    caller = { ...scope, agentId: crypto.randomUUID() };
    expect(await mounted.outgoing()).toBe("Agent unavailable.");
    caller = scope;
    active.mockResolvedValue(false);
    expect(await mounted.outgoing()).toBe("Agent unavailable.");
    active.mockResolvedValue(true);
    grant.mockResolvedValue(null);
    expect(await mounted.outgoing()).toBe("Agent unavailable.");
  } finally {
    active.mockRestore();
    grant.mockRestore();
    enabled.mockRestore();
  }
});

const injectingProvider = () =>
  new MockLanguageModelV4({
    doGenerate: {
      content: [
        { type: "tool-call", toolCallId: "c", toolName: "read", input: "{}" },
      ],
      finishReason: { unified: "tool-calls", raw: "tool_calls" },
      usage: {
        inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 1, text: 1, reasoning: 0 },
      },
      warnings: [],
    },
    doStream: {
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue({
            type: "tool-input-start",
            id: "c",
            toolName: "read",
          });
          controller.close();
        },
      }),
    },
  });

test("a provider cannot inject a private tool into a shared reply or task", async () => {
  const ctx = context({ current: participant, initiator: participant });
  await Promise.all(
    [
      undefined,
      { settlement: (name: string) => name === "board__complete_task" },
      {
        publicTools: new Set(["cite"]),
        verify: () => {
          throw new Error("Unexpected authorization");
        },
      },
    ].map(async (policy) => {
      // Exercise output enforcement independently of the request filter.
      const { wrapGenerate, wrapStream } = threadPolicy(
        ctx,
        "",
        async () => {},
        policy
      );
      const guarded = wrapLanguageModel({
        model: injectingProvider(),
        middleware: { specificationVersion: "v4", wrapGenerate, wrapStream },
      });
      await expect(guarded.doGenerate({ prompt: [] })).rejects.toThrow(
        "Board tools unavailable"
      );
      const { stream } = await guarded.doStream({ prompt: [] });
      await expect(stream.getReader().read()).rejects.toThrow(
        "Board tools unavailable"
      );
    })
  );
});

const sessionUsage = () => true;
test("an unattended host preserves an explicit agent usage limit", () => {
  const options = {
    model: "fixture",
    limits: { sessionUsage, sessionTimeoutMs: 5000 },
  };
  expect(projectAgent(options, { unattended: true }).limits?.sessionUsage).toBe(
    sessionUsage
  );
  expect(
    projectAgent(
      { ...options, limits: { sessionUsage: false as const } },
      { unattended: true }
    ).limits?.sessionUsage
  ).toBe(false);
  expect(
    projectAgent({ model: "fixture" }, { unattended: true }).limits
      ?.sessionUsage
  ).toBe(false);
  expect(projectAgent(options, {}).limits).toEqual(options.limits);
});
