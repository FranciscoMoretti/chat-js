import { setTimeout as delay } from "node:timers/promises";
import { beforeEach, expect, it, vi } from "vitest";
import { ClientError } from "eve/client";
import type { SessionStreamEvent } from "eve/client";
import { reconcileEveOwnerUsage } from "./reconcile-usage";
import type { withUsageReconciliation } from "@/lib/db/eve-billing";

const mocks = vi.hoisted(() => ({
  advanceChild: vi.fn(),
  bindings: vi.fn(),
  child: vi.fn(),
  children: vi.fn(),
  cursor: vi.fn(),
  env: {
    EVE_INTERNAL_ORIGIN: "http://worker.local",
  },
  events: new Map<string, SessionStreamEvent[]>(),
  ingest: vi.fn(),
  sweep: vi.fn<typeof withUsageReconciliation>(),
  advance: vi.fn(),
  read: vi.fn<(sessionId: string) => Promise<void>>(),
  recover: vi.fn(),
  retire: vi.fn(),
  settleRetired: vi.fn(),
  streamOptions: vi.fn(),
}));
vi.mock("../db/eve-subagents", () => ({
  advanceEveSubagentUsageCursor: mocks.advanceChild,
  getEveSubagent: mocks.child,
  listEveSubagents: mocks.children,
}));
vi.mock("./deletion-lifecycle", () => ({
  requireEveDeletionLifecycle: () => ({ retire: mocks.retire }),
}));
vi.mock("./retire-session", () => ({
  retireEveSessionForDeletion: mocks.settleRetired,
}));
vi.mock("./recover-creations", () => ({ recoverEveCreations: mocks.recover }));
vi.mock("../db/eve-usage-bindings", () => ({
  listEveUsageBindings: mocks.bindings,
}));
vi.mock("../db/eve-billing", () => ({
  advanceEveUsageCursor: mocks.advance,
  getEveUsageCursor: mocks.cursor,
  withUsageReconciliation: mocks.sweep,
}));
vi.mock("@/lib/eve/connection-env", () => ({ getEveEnv: () => mocks.env }));
vi.mock("./readiness", () => ({ assertAgentConfigured: vi.fn() }));
vi.mock("../db/owned-chats", () => ({
  recordEveConversationActivity: vi.fn(),
}));
vi.mock("./usage", () => ({ ingestEveUsage: mocks.ingest }));
vi.mock("eve/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("eve/client")>()),
  Client: class {
    public sessions = {
      attach: (sessionId: string) => {
        const state = { streamIndex: 0 };
        return {
          id: sessionId,
          state,
          async *stream(options: {
            readonly startIndex: number;
          }): AsyncGenerator<SessionStreamEvent, void> {
            mocks.streamOptions(options);
            await mocks.read(sessionId);
            for (const event of mocks.events.get(sessionId) ?? []) {
              if (event.meta.position.line < options.startIndex) {
                continue;
              }
              state.streamIndex = event.meta.position.line + 1;
              yield event;
            }
          },
        };
      },
    };
  },
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.events.clear();
  mocks.ingest.mockResolvedValue(true);
  mocks.children.mockResolvedValue([]);
  mocks.cursor.mockResolvedValue(0);
  mocks.sweep.mockImplementation(async (_owner, reconcile) => {
    await reconcile(true, new Set());
  });
  mocks.bindings.mockResolvedValue(
    Array.from({ length: 8 }, (_value, index) => ({
      sessionId: String(index),
      state: "bound",
    }))
  );
});

it("keeps four reads busy when one conversation is slow", async () => {
  const gates = Array.from({ length: 8 }, (): PromiseWithResolvers<void> =>
    Promise.withResolvers()
  );
  mocks.read.mockImplementation(async (id) => {
    await gates[Number(id)].promise;
  });
  const reconciliation = reconcileEveOwnerUsage("owner");
  await expect.poll(() => mocks.read.mock.calls.length).toBe(4);
  gates[1].resolve();
  await expect.poll(() => mocks.read.mock.calls.length).toBe(5);
  expect(
    mocks.read.mock.calls.map(([id]: Readonly<[sessionId: string]>) => id)
  ).toEqual(["0", "1", "2", "3", "4"]);
  for (const gate of gates) {
    gate.resolve();
  }
  await reconciliation;
  expect(
    mocks.read.mock.calls.map(([id]: Readonly<[sessionId: string]>) => id)
  ).toEqual(["0", "1", "2", "3", "4", "5", "6", "7"]);
});

it("stops scheduling on failure and waits for in-flight billing reads", async () => {
  const gates = Array.from({ length: 4 }, (): PromiseWithResolvers<void> =>
    Promise.withResolvers()
  );
  mocks.read.mockImplementation(async (id) => {
    await gates[Number(id)].promise;
  });
  let finished = false;
  const reconciliation = reconcileEveOwnerUsage("owner").finally(() => {
    finished = true;
  });
  const rejection = expect(reconciliation).rejects.toThrow("lost stream");
  await expect.poll(() => mocks.read.mock.calls.length).toBe(4);
  gates[1].reject(new Error("lost stream"));
  // Let the failed worker observe the rejection before another read completes.
  await delay(0);
  expect(finished).toBe(false);
  for (const gate of gates) {
    gate.resolve();
  }
  await rejection;
  expect(mocks.read).toHaveBeenCalledTimes(4);
});

it.each([true, false])(
  "rejects uncertain ownership before reading streams (sweep due: %s)",
  async (due) => {
    mocks.sweep.mockImplementationOnce(async (_owner, reconcile) => {
      await reconcile(due, new Set());
    });
    mocks.bindings.mockResolvedValue([
      { sessionId: "owned", state: "bound" },
      { id: "old-branch", sessionId: null, state: "uncertain" },
    ]);
    await expect(reconcileEveOwnerUsage("owner")).rejects.toMatchObject({
      context: {
        stage: "unresolved_binding",
        branchId: "old-branch",
        state: "uncertain",
      },
    });
    expect(mocks.read).not.toHaveBeenCalled();
  }
);

const usageEvent = (line: number, index = 0): SessionStreamEvent => ({
  type: "model.settled",
  data: { runId: "run", outcome: "failed" },
  scope: { turnId: "turn_0" },
  meta: {
    at: "2026-09-28T00:00:00Z",
    position: { line, index },
    endOfLine: true,
  },
});

it("rejects silent cancellation before advancing a partially read stream", async () => {
  const controller = new AbortController();
  const timeout = vi
    .spyOn(AbortSignal, "timeout")
    .mockReturnValueOnce(controller.signal);
  try {
    mocks.bindings.mockResolvedValue([{ sessionId: "root", state: "bound" }]);
    mocks.events.set("root", [usageEvent(0)]);
    mocks.ingest.mockImplementationOnce(() => {
      controller.abort(new Error("usage read timed out"));
      return true;
    });
    await expect(reconcileEveOwnerUsage("owner")).rejects.toThrow(
      "usage read timed out"
    );
    expect(mocks.advance).not.toHaveBeenCalled();
  } finally {
    timeout.mockRestore();
  }
});

it("skips every event on the overlap line and bills new events once", async () => {
  mocks.bindings.mockResolvedValue([{ sessionId: "root", state: "bound" }]);
  mocks.cursor.mockResolvedValue(10);
  const appended = usageEvent(10);
  mocks.events.set("root", [usageEvent(9), usageEvent(9, 1), appended]);
  await reconcileEveOwnerUsage("owner");
  expect(mocks.ingest).toHaveBeenCalledExactlyOnceWith(
    "owner",
    "root",
    appended
  );
  expect(mocks.advance).toHaveBeenCalledExactlyOnceWith("owner", "root", 11);
});

it.each([false, true])(
  "rejects shortened root streams (replaying: %s)",
  async (replay) => {
    mocks.bindings.mockResolvedValue([{ sessionId: "root", state: "bound" }]);
    mocks.cursor.mockResolvedValue(10);
    mocks.events.set("root", [usageEvent(8)]);
    mocks.sweep.mockImplementationOnce(async (_owner, reconcile) => {
      await reconcile(true, new Set(replay ? ["root"] : []));
    });
    await expect(reconcileEveOwnerUsage("owner")).rejects.toMatchObject({
      context: { stage: "stream_rewound", sessionId: "root", cursor: 10 },
    });
    expect(mocks.advance).not.toHaveBeenCalled();
  }
);

it("finishes interrupted commands before selecting usage streams", async () => {
  mocks.recover.mockImplementation(() => {
    mocks.bindings.mockResolvedValue([
      { sessionId: "recovered", state: "bound" },
    ]);
  });
  await reconcileEveOwnerUsage("owner");
  expect(mocks.recover).toHaveBeenCalledWith("owner");
  expect(mocks.read).toHaveBeenCalledWith("recovered");
});
it("does not admit new work when recovery remains unavailable", async () => {
  mocks.recover.mockRejectedValue(new Error("worker unavailable"));
  await expect(reconcileEveOwnerUsage("owner")).rejects.toThrow(
    "worker unavailable"
  );
  expect(mocks.bindings).not.toHaveBeenCalled();
});
it("resumes reads at the persisted billing cursor without following live work", async () => {
  mocks.bindings.mockResolvedValue([{ sessionId: "session", state: "bound" }]);
  mocks.cursor.mockResolvedValue(17);
  mocks.events.set("session", [usageEvent(16)]);
  await reconcileEveOwnerUsage("owner");
  expect(mocks.streamOptions).toHaveBeenCalledWith(
    expect.objectContaining({ follow: false, startIndex: 16 })
  );
});

it("reconciles only the target during a owner cooldown, then sweeps when due", async () => {
  mocks.sweep.mockImplementationOnce(async (_owner, reconcile) => {
    await reconcile(false, new Set());
  });
  await reconcileEveOwnerUsage("owner", "target");
  expect(mocks.read.mock.calls).toEqual([["target"]]);
  expect(mocks.bindings).toHaveBeenCalledWith("owner", false);
  mocks.read.mockClear();
  mocks.sweep.mockImplementationOnce(async (_owner, reconcile) => {
    await reconcile(true, new Set());
  });
  await reconcileEveOwnerUsage("owner", "target");
  expect(mocks.read).toHaveBeenCalledTimes(8);
});

it("does not bypass reconciliation failures", async () => {
  mocks.sweep.mockRejectedValue(new Error("Unpriced usage"));
  await expect(reconcileEveOwnerUsage("owner", "target")).rejects.toThrow(
    "Unpriced usage"
  );
});
it("rate-limits unpriced history, then replays it when the sweep is due", async () => {
  mocks.bindings.mockResolvedValue([
    { sessionId: "failed-attempt", state: "bound" },
  ]);
  mocks.cursor.mockResolvedValue(20);
  mocks.events.set("failed-attempt", [usageEvent(19)]);
  mocks.sweep.mockImplementationOnce(async (_owner, reconcile) => {
    await reconcile(false, new Set(["failed-attempt"]));
  });
  await reconcileEveOwnerUsage("owner", "failed-attempt");
  expect(mocks.read).not.toHaveBeenCalled();
  mocks.sweep.mockImplementationOnce(async (_owner, reconcile) => {
    await reconcile(true, new Set(["failed-attempt"]));
  });
  await reconcileEveOwnerUsage("owner", "failed-attempt");
  expect(mocks.streamOptions).toHaveBeenCalledWith(
    expect.objectContaining({ startIndex: 0 })
  );
});

it("reconciles child tails even when the root cursor is unchanged and preserves original event identity", async () => {
  mocks.bindings.mockResolvedValue([{ sessionId: "root", state: "bound" }]);
  mocks.cursor.mockResolvedValue(20);
  mocks.events.set("root", [usageEvent(19)]);
  mocks.children.mockResolvedValue([
    {
      rootSessionId: "root",
      rootTurnId: "turn_4",
      sessionId: "child",
      usageStreamIndex: 2,
    },
  ]);
  const event = usageEvent(2);
  mocks.events.set("child", [usageEvent(1), event]);
  await reconcileEveOwnerUsage("owner");
  expect(mocks.read.mock.calls).toEqual([["root"], ["child"]]);
  expect(mocks.ingest).toHaveBeenCalledExactlyOnceWith(
    "owner",
    "child",
    event,
    {
      sessionId: "root",
      turnId: "turn_4",
    }
  );
  expect(mocks.advanceChild).toHaveBeenCalledWith("owner", "child", 3);
});

it("admits work without advancing child progress when a completed child charge remains unknown", async () => {
  mocks.bindings.mockResolvedValue([{ sessionId: "root", state: "bound" }]);
  mocks.children.mockResolvedValue([
    {
      rootSessionId: "root",
      rootTurnId: "turn_2",
      sessionId: "child",
      usageStreamIndex: 0,
    },
  ]);
  mocks.events.set("child", [
    {
      type: "call.settled",
      data: {
        callId: "unpriced-tool",
        outcome: "completed",
        output: {
          kind: "chatjs.tool-result",
          version: 1,
          status: "success",
          output: null,
          usage: {},
        },
      },
      scope: { turnId: "turn_0" },
      meta: {
        at: "2026-09-28T00:00:00Z",
        position: { line: 0, index: 0 },
        endOfLine: true,
      },
    },
  ]);
  mocks.ingest.mockResolvedValue(false);
  await expect(reconcileEveOwnerUsage("owner")).resolves.toBeUndefined();
  expect(mocks.advanceChild).not.toHaveBeenCalled();
});
it("settles newly discovered descendants before admitting the next turn", async () => {
  mocks.bindings.mockResolvedValue([{ sessionId: "root", state: "bound" }]);
  mocks.children.mockResolvedValue([
    {
      rootSessionId: "root",
      rootTurnId: "turn_1",
      sessionId: "child",
      usageStreamIndex: 0,
    },
  ]);
  mocks.child.mockResolvedValue({
    rootSessionId: "root",
    rootTurnId: "turn_1",
    sessionId: "grandchild",
    usageStreamIndex: 0,
  });
  mocks.events.set("child", [
    {
      data: {
        owner: { callId: "call" },
        stream: "/eve/v1/session/grandchild/stream",
        name: "worker",
        sessionId: "grandchild",
      },
      scope: { turnId: "turn_0" },
      meta: {
        at: "2026-09-28T00:00:00Z",
        position: { line: 0, index: 0 },
        endOfLine: true,
      },
      type: "child.opened",
    },
  ]);
  await reconcileEveOwnerUsage("owner");
  expect(mocks.read.mock.calls).toEqual([["root"], ["child"], ["grandchild"]]);
});
it("rejects a child with no owned root before reading streams", async () => {
  mocks.children.mockResolvedValue([
    { rootSessionId: null, sessionId: "orphan" },
  ]);
  await expect(reconcileEveOwnerUsage("owner")).rejects.toMatchObject({
    context: { stage: "missing_root", sessionId: "orphan" },
  });
  expect(mocks.read).not.toHaveBeenCalled();
});

it.each([false, true])(
  "rejects shortened child streams (replaying: %s)",
  async (replay) => {
    mocks.bindings.mockResolvedValue([{ sessionId: "root", state: "bound" }]);
    mocks.children.mockResolvedValue([
      {
        rootSessionId: "root",
        rootTurnId: "turn",
        sessionId: "child",
        usageStreamIndex: 3,
      },
    ]);
    mocks.events.set("child", [usageEvent(1)]);
    mocks.sweep.mockImplementationOnce(async (_owner, reconcile) => {
      await reconcile(true, new Set(replay ? ["root"] : []));
    });
    await expect(reconcileEveOwnerUsage("owner")).rejects.toMatchObject({
      context: { stage: "child_stream_rewound", sessionId: "child", cursor: 3 },
    });
    expect(mocks.advanceChild).not.toHaveBeenCalled();
    expect(mocks.advance).not.toHaveBeenCalled();
  }
);

it.each([false, true])(
  "admits unrelated work without rereading deletion history (retirement receipt exists: %s)",
  async (alreadyRetired) => {
    mocks.bindings.mockResolvedValue([
      { sessionId: "deleting", state: "deleting" },
      { sessionId: "active", state: "bound" },
    ]);
    mocks.children.mockResolvedValueOnce([
      {
        rootSessionId: "deleting",
        sessionId: "purged-child",
        usageStreamIndex: 3,
      },
    ]);
    mocks.retire.mockImplementation(
      async (ids: readonly string[], settle: (id: string) => Promise<void>) => {
        if (!alreadyRetired) {
          await Promise.all(ids.map(settle));
        }
      }
    );
    await reconcileEveOwnerUsage("owner");
    expect(mocks.retire).toHaveBeenCalledWith(
      ["deleting"],
      expect.any(Function)
    );
    if (alreadyRetired) {
      expect(mocks.settleRetired).not.toHaveBeenCalled();
    } else {
      expect(mocks.settleRetired).toHaveBeenCalledExactlyOnceWith(
        "owner",
        "deleting"
      );
    }
    expect(mocks.read.mock.calls).toEqual([["active"]]);
  }
);

it.each([false, true])(
  "keeps work fenced if deletion usage cannot settle (sweep due: %s)",
  async (due) => {
    mocks.sweep.mockImplementationOnce(async (_owner, reconcile) => {
      await reconcile(due, new Set());
    });
    mocks.bindings.mockResolvedValue([
      { sessionId: "deleting", state: "deleting" },
    ]);
    mocks.retire.mockRejectedValue(
      new Error("Deletion usage remains unresolved")
    );
    await expect(reconcileEveOwnerUsage("owner")).rejects.toThrow(
      "Deletion usage remains unresolved"
    );
    expect(mocks.read).not.toHaveBeenCalled();
  }
);

it("attributes a failed sweep to the failing read after the others drain", async () => {
  mocks.sweep.mockImplementationOnce(async (_owner, reconcile) => {
    await reconcile(true, new Set());
  });
  mocks.bindings.mockResolvedValue([
    { id: "first", sessionId: "broken", state: "bound" },
    {
      id: "second",
      sessionId: "healthy",
      state: "bound",
    },
  ]);
  mocks.cursor.mockResolvedValueOnce(17).mockResolvedValueOnce(20);
  mocks.events.set("healthy", [usageEvent(19)]);
  mocks.read
    .mockRejectedValueOnce(new Error("lost stream"))
    .mockResolvedValueOnce(undefined);
  await expect(reconcileEveOwnerUsage("owner")).rejects.toMatchObject({
    context: {
      stage: "usage_stream",
      branchId: "first",
      sessionId: "broken",
      cursor: 17,
    },
  });
});

const missing = () =>
  new ClientError(
    404,
    JSON.stringify({ error: "Session not found.", ok: false })
  );
it("isolates a missing checkpointed historical root and retries it on the next sweep", async () => {
  mocks.bindings.mockResolvedValue([
    { id: "old", sessionId: "old-session", state: "bound" },
    { id: "here", sessionId: "current", state: "bound" },
  ]);
  mocks.cursor
    .mockResolvedValueOnce(25)
    .mockResolvedValueOnce(0)
    .mockResolvedValueOnce(25);
  mocks.read.mockRejectedValueOnce(missing());
  await reconcileEveOwnerUsage("owner", "current");
  expect(mocks.advance).not.toHaveBeenCalled();
  mocks.events.set("old-session", [usageEvent(25)]);
  await reconcileEveOwnerUsage("owner", "current");
  expect(mocks.advance).toHaveBeenCalledWith("owner", "old-session", 26);
});
it.each([
  "target",
  "edit source",
  "child",
  "unpriced",
  "unknown",
  "forbidden",
  "route",
  "unavailable",
  "all missing",
])("still blocks admission on %s", async (reason) => {
  const rows = [{ id: "old", sessionId: "session", state: "bound" }];
  if (reason !== "all missing") {
    rows.push({ id: "here", sessionId: "current", state: "bound" });
  }
  if (reason === "child") {
    mocks.children.mockResolvedValue([
      { rootSessionId: "session", sessionId: "child" },
    ]);
  }
  mocks.bindings.mockResolvedValue(rows);
  mocks.cursor.mockResolvedValueOnce(reason === "unknown" ? 0 : 25);
  mocks.sweep.mockImplementationOnce(async (_owner, reconcile) => {
    await reconcile(true, new Set(reason === "unpriced" ? ["session"] : []));
  });
  const failures = new Map([
    ["forbidden", new ClientError(403, "Forbidden")],
    ["route", new ClientError(404, "Page not found")],
    ["unavailable", new ClientError(503, "Unavailable")],
  ]);
  mocks.read.mockRejectedValueOnce(failures.get(reason) ?? missing());
  await expect(
    reconcileEveOwnerUsage(
      "owner",
      reason === "target" ? "session" : undefined,
      reason === "edit source" ? "old" : undefined
    )
  ).rejects.toMatchObject({ context: { stage: "usage_stream" } });
  expect(mocks.advance).not.toHaveBeenCalled();
});
