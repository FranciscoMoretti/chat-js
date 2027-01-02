import { openingBranch } from "./conversation-navigation";
import { projectSession } from "./project-session";
import {
  projectConversation,
  resolveCancellation,
} from "./project-conversation";
import { forkAttempt, previewEdit } from "./conversation-intent";
import type {
  LogicalChatSnapshot,
  LogicalBranch,
  NativeChatAgent,
} from "./logical-chat";
import { logicalResponseSlots } from "@/chatjs/plugins/parallel-responses/logical-response-slots";
import { conversationOf } from "eve/client";
import type { EveMessage } from "eve/client";
import { describe, expect, it, vi } from "vitest";

import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";

import { LogicalChat, logicalChatBusy } from "./logical-chat";
import { sharedPromptMessageId } from "@/chatjs/core/chat/contracts";
import type { ReadonlyEveMessagePart } from "./readonly-message-types";

const message = (
  id: string,
  role: EveMessage["role"],
  turnId: string,
  text = id
): EveMessage => ({
  id,
  metadata: { turnId },
  parts: [{ text, type: "text" }],
  role,
});
const branch = (
  id: string,

  extra: ReadonlyNativeSurface<Partial<LogicalBranch>> = {}
): LogicalBranch => ({
  createdAt: "2026-09-20T10:00:00Z",
  forkTurnId: null,
  id,
  initialModelId: "same-model",
  operationId: id,
  parentBranchId: null,
  sessionId: `session-${id}`,
  ...extra,
});
const agent = (
  messages: readonly Readonly<
    Omit<EveMessage, "parts"> & {
      readonly parts: readonly ReadonlyEveMessagePart[];
    }
  >[],
  status: NativeChatAgent["status"] = "idle"
): Parameters<LogicalChat["observe"]>[1] => ({
  ...conversationOf([]),
  messages,
  cancel: async () => await Promise.reject(new Error("unused")),
  clear: async () => await Promise.reject(new Error("unused")),
  compact: async () => await Promise.reject(new Error("unused")),
  end: async () => await Promise.reject(new Error("unused")),
  follow: vi.fn<() => void>(),
  error: undefined,
  events: [],
  prewarm: vi.fn<NativeChatAgent["prewarm"]>().mockResolvedValue(),
  newSession: vi.fn<() => void>(),
  replaceSession: vi.fn<NativeChatAgent["replaceSession"]>(),
  respond: async () => await Promise.reject(new Error("unused")),
  resume: vi.fn<NativeChatAgent["resume"]>().mockResolvedValue(),
  send: async () => await Promise.reject(new Error("unused")),
  session: undefined,
  status,
});

const prefix = [
  message("u1", "user", "turn_0"),
  message("turn_0:assistant", "assistant", "turn_0"),
];
const seededPrefix = prefix.map((entry, index) => ({
  ...entry,
  id: `import:imported:${index}`,
  metadata: { imported: true as const, historyId: String(index) },
}));
const original = [
  ...prefix,
  message("u2", "user", "turn_1"),
  message("turn_1:assistant", "assistant", "turn_1"),
];
describe("logical chat over native sessions", () => {
  it("keeps complete copied histories independent across replay order", () => {
    const chat = new LogicalChat("chat", "root");
    chat.setBranches([
      branch("root"),
      branch("retry", {
        forkKind: "regenerate",
        forkTurnId: "turn_1",
        parentBranchId: "root",
      }),
      branch("edit", {
        forkKind: "edit",
        forkTurnId: "turn_1",
        parentBranchId: "root",
      }),
    ]);
    chat.observe(
      "retry",
      agent([
        ...prefix,
        message("retry-user", "user", "turn_1"),
        message("turn_1:assistant", "assistant", "turn_1", "retry"),
      ])
    );
    chat.observe(
      "edit",
      agent([
        ...prefix,
        message("edited-user", "user", "turn_1"),
        message("turn_1:assistant", "assistant", "turn_1", "edit"),
      ])
    );
    chat.observe("root", agent(original));
    expect(chat.logicalId("retry", "retry-user")).not.toBe(
      chat.logicalId("root", "u2")
    );
    expect(chat.logicalId("edit", "edited-user")).not.toBe(
      chat.logicalId("root", "u2")
    );
    expect(chat.versions("root", "turn_1:assistant").items).toHaveLength(1);
    expect(chat.versions("root", "u2").items).toHaveLength(1);
    chat.selectNode(chat.logicalId("retry", "turn_1:assistant") ?? "missing");
    expect(chat.getSnapshot().branchId).toBe("retry");
    const reload = new LogicalChat("chat", "retry");
    reload.setBranches(chat.getSnapshot().branches);
    for (const [id, native] of chat.getSnapshot().agents) {
      reload.observe(id, native);
    }
    expect([...reload.getSnapshot().aliases]).toEqual([
      ...chat.getSnapshot().aliases,
    ]);
  });
  it("shares one prompt, respects declared sibling order, and isolates background updates", () => {
    const chat = new LogicalChat("chat", "left");
    chat.setBranches(
      [branch("right", { createdAt: "2026-09-19" }), branch("left")],
      [{ id: "group", operationIds: ["left", "right"] }]
    );
    chat.observe(
      "right",
      agent(
        [
          message("right-user", "user", "turn_0"),
          message("turn_0:assistant", "assistant", "turn_0"),
        ],
        "busy"
      )
    );
    chat.observe("left", agent(prefix));
    expect(chat.logicalId("right", "right-user")).toBe(
      chat.logicalId("left", "u1")
    );
    const siblings = chat.versions("left", "turn_0:assistant");
    expect(siblings.index).toBe(0);
    expect(siblings.items).toHaveLength(2);
    chat.leave();
    chat.selectVersion(siblings.items[0]);
    chat.observe(
      "right",
      agent(
        [
          message("right-user", "user", "turn_0"),
          message("turn_0:assistant", "assistant", "turn_0", "late"),
        ],
        "busy"
      )
    );
    expect(chat.getSnapshot().branchId).toBe("left");
    expect(logicalChatBusy(chat.getSnapshot())).toBe(true);
  });
  it("selects rightmost descendants with atomic path/index publication", () => {
    const chat = new LogicalChat("chat", "root");
    chat.setBranches([
      branch("root"),
      branch("retry", {
        forkKind: "regenerate",
        forkTurnId: "turn_1",
        parentBranchId: "root",
      }),
    ]);
    chat.observe("root", agent(original));
    chat.observe(
      "retry",
      agent([
        ...prefix,
        message("retry-u", "user", "turn_1"),
        message("turn_1:assistant", "assistant", "turn_1"),
        message("u3", "user", "turn_2"),
        message("turn_2:assistant", "assistant", "turn_2"),
      ])
    );
    const unsubscribe = chat.subscribe(() => {
      const snapshot = chat.getSnapshot();
      for (const path of snapshot.paths.values()) {
        for (const id of path) {
          expect(snapshot.nodes.has(id)).toBe(true);
        }
      }
    });
    chat.selectNode(chat.logicalId("root", "u2") ?? "missing");
    expect(chat.getSnapshot().cursorId).toBe(
      chat.logicalId("root", "turn_1:assistant")
    );
    unsubscribe();
  });
  it("keeps source content unchanged when copies use independent identities", () => {
    const chat = new LogicalChat("chat", "root");
    chat.setBranches([
      branch("root"),
      branch("retry", {
        forkKind: "regenerate",
        forkTurnId: "turn_1",
        parentBranchId: "root",
      }),
    ]);
    chat.observe("root", agent(original));
    chat.observe(
      "retry",
      agent([
        message("u1", "user", "turn_0", "corrupt"),
        prefix[1],
        message("ru", "user", "turn_1"),
      ])
    );
    expect(
      chat.getSnapshot().nodes.get(chat.logicalId("root", "u1") ?? "missing")
        ?.message.parts
    ).toEqual(original[0].parts);
    chat.observe(
      "retry",
      agent([
        message("unknown", "user", "turn_0"),
        prefix[1],
        message("ru", "user", "turn_1"),
      ])
    );
    expect(chat.getSnapshot().error).toBeUndefined();
    expect(chat.getSnapshot().paths.has("retry")).toBe(true);
  });
});

it("keeps a selected retry pending until its assistant binds", () => {
  const chat = new LogicalChat("chat", "root");
  chat.setBranches([
    branch("root"),
    branch("retry", {
      forkKind: "regenerate",
      forkTurnId: "turn_1",
      parentBranchId: "root",
    }),
  ]);
  chat.observe("root", agent(original));
  chat.observe(
    "retry",
    agent([...seededPrefix, message("retry-u", "user", "turn_1")], "busy")
  );
  const selections: string[] = [];
  chat.selectBranch("retry", () => {
    selections.push(chat.getSnapshot().branchId);
  });
  expect(selections).toEqual([]);
  expect(chat.getSnapshot().branchId).toBe("root");
  chat.observe(
    "retry",
    agent(
      [
        ...seededPrefix,
        message("retry-u", "user", "turn_1"),
        message("turn_1:assistant", "assistant", "turn_1"),
      ],
      "busy"
    )
  );
  expect(chat.getSnapshot().branchId).toBe("retry");
  expect(selections).toEqual(["retry"]);
});

it("navigation revokes a delayed pending response without affecting its native observer", () => {
  const chat = new LogicalChat("chat", "root");
  chat.setBranches([
    branch("root"),
    branch("retry", {
      forkKind: "regenerate",
      forkTurnId: "turn_1",
      parentBranchId: "root",
    }),
  ]);
  chat.observe("root", agent(original));
  const selections: string[] = [];
  chat.selectBranch("retry", () => {
    selections.push(chat.getSnapshot().branchId);
  });
  expect(selections).toEqual([]);
  chat.leave();
  chat.selectNode(chat.logicalId("root", "turn_1:assistant") ?? "missing");
  chat.observe(
    "retry",
    agent(
      [
        ...prefix,
        message("retry-u", "user", "turn_1"),
        message("turn_1:assistant", "assistant", "turn_1"),
      ],
      "busy"
    )
  );
  expect(chat.getSnapshot().branchId).toBe("root");
  expect(chat.getSnapshot().agents.get("retry")?.status).toBe("busy");
  expect(selections).toEqual([]);
});

it("isolates command locks, failures and cancellation generations per execution", () => {
  const chat = new LogicalChat("chat", "root");
  expect(chat.commands.claim("root")).toBe(true);
  expect(chat.commands.claim("root")).toBe(false);
  expect(chat.commands.claim("other")).toBe(true);
  chat.commands.update("root", {
    cancellation: 1,
    failure: new Error("late failure"),
    pending: false,
  });
  expect(chat.commands.get("other").failure).toBeUndefined();
  expect(chat.commands.get("other").cancellation).toBe(0);
  expect(chat.commands.get("other").pending).toBe(true);
});

it("registration before the URL transition does not revoke initial follow", () => {
  const chat = new LogicalChat("chat", "root");
  chat.setBranches([branch("root")]);
  chat.setVisible(false);
  chat.observe("root", agent([prefix[0]], "busy"));
  chat.setVisible(true);
  chat.observe("root", agent(prefix));
  expect(chat.getSnapshot().cursorId).toBe(
    chat.logicalId("root", "turn_0:assistant")
  );
});

it("places edit and regenerated versions at the selected message, preserving prefix identity", () => {
  const chat = new LogicalChat("chat", "root");
  chat.setBranches([
    branch("root"),
    branch("edit", {
      parentBranchId: "root",
      forkKind: "edit",
      forkMessageId: "u2",
    }),
    branch("retry", {
      parentBranchId: "root",
      forkKind: "regenerate",
      forkMessageId: "u2",
    }),
  ]);
  chat.observe(
    "edit",
    agent([
      ...seededPrefix,
      message("edited", "user", "turn_0"),
      message("edited-answer", "assistant", "turn_0"),
    ])
  );
  chat.observe(
    "retry",
    agent([
      ...seededPrefix,
      message("retried", "user", "turn_0", "u2"),
      message("retried-answer", "assistant", "turn_0"),
    ])
  );
  chat.observe("root", agent(original));
  const snapshot = chat.getSnapshot();
  const root = snapshot.paths.get("root") ?? [];
  const edit = snapshot.paths.get("edit") ?? [];
  const retry = snapshot.paths.get("retry") ?? [];
  expect(edit.slice(0, 2)).toEqual(root.slice(0, 2));
  expect(retry.slice(0, 3)).toEqual(root.slice(0, 3));
  expect(snapshot.children.get(root[1])).toEqual([root[2], edit[2]]);
  expect(snapshot.children.get(root[2])).toEqual([root[3], retry[3]]);
  expect(chat.logicalId("edit", "import:imported:0")).toBe(root[0]);
});

it("resolves edits of inherited seed messages through their source aliases", () => {
  const chat = new LogicalChat("chat", "nested");
  chat.setBranches([
    branch("root"),
    branch("edit", {
      parentBranchId: "root",
      forkKind: "edit",
      forkMessageId: "u2",
    }),
    branch("nested", {
      parentBranchId: "edit",
      forkKind: "edit",
      forkMessageId: "import:imported:0",
    }),
  ]);
  chat.observe(
    "nested",
    agent([
      message("replacement", "user", "turn_0"),
      message("answer", "assistant", "turn_0"),
    ])
  );
  chat.observe(
    "edit",
    agent([...seededPrefix, message("changed", "user", "turn_0")])
  );
  chat.observe("root", agent(original));
  const snapshot = chat.getSnapshot();
  expect(snapshot.error).toBeUndefined();
  expect(snapshot.paths.get("nested")).toHaveLength(2);
  expect(snapshot.children.get(null)).toHaveLength(2);
  expect(
    snapshot.nodes.get(snapshot.paths.get("edit")?.[0] ?? "")?.branchId
  ).toBe("root");
});

it("preserves both shared prompts when a nested branch copies its parent history (#1012)", () => {
  const chat = new LogicalChat("chat", "nested");
  chat.setBranches(
    [
      branch("root"),
      branch("nested", { parentBranchId: "root", forkKind: "comparison" }),
    ],
    [
      { id: "amber", operationIds: ["root"] },
      { id: "cobalt", operationIds: ["nested"] },
    ]
  );
  chat.observe("root", agent(prefix));
  chat.observe("nested", agent([...seededPrefix, ...prefix]));
  const inherited = chat.logicalId("nested", seededPrefix[1].id);
  expect(chat.getSnapshot().nodes.get(inherited ?? "")?.branchId).toBe("root");
  expect(chat.logicalId("nested", seededPrefix[0].id)).toBe(
    sharedPromptMessageId("amber")
  );
  expect(chat.logicalId("nested", prefix[0].id)).toBe(
    sharedPromptMessageId("cobalt")
  );
});

it("keeps the selected comparison retry and uses the latest same-prompt retry in background slots", () => {
  const chat = new LogicalChat("chat", "right");
  const ids = ["left", "right"];
  chat.setBranches(
    [
      branch("left"),
      branch("right"),
      branch("retry", {
        parentBranchId: "left",
        forkKind: "regenerate",
        forkMessageId: "u1",
      }),
      branch("latest", {
        createdAt: "2026-09-21",
        parentBranchId: "retry",
        forkKind: "regenerate",
        forkMessageId: "u1",
      }),
      branch("edit", {
        createdAt: "2026-09-22",
        parentBranchId: "left",
        forkKind: "edit",
        forkMessageId: "u1",
      }),
      branch("later", {
        createdAt: "2026-09-23",
        parentBranchId: "left",
        forkKind: "regenerate",
        forkMessageId: "u2",
      }),
    ],
    [
      {
        id: "group",
        operationIds: ids,
        details: {
          kind: "parallel-responses",
          candidates: ids.map((operationId) => ({
            operationId,
            modelId: operationId,
          })),
        },
      },
    ]
  );
  chat.observe("left", agent(original));
  for (const id of ["right", "retry", "latest", "edit"]) {
    chat.observe(id, agent(prefix));
  }
  chat.observe("later", agent([...seededPrefix, ...prefix]));
  const slots = () =>
    logicalResponseSlots(chat.getSnapshot(), sharedPromptMessageId("group"))
      ?.slots;
  expect(slots()?.map((slot) => slot.attempt?.branch.id)).toEqual([
    "latest",
    "right",
  ]);
  const selected = chat.logicalId("retry", "turn_0:assistant");
  if (selected === undefined) {
    throw new Error("Missing retry");
  }
  chat.selectNode(selected);
  expect(slots()?.[0]).toMatchObject({
    selected: true,
    attempt: { branch: { id: "retry" } },
  });
});

it("separates regeneration of an imported prefix from regeneration of a comparison answer", () => {
  const chat = new LogicalChat("chat", "local");
  chat.setBranches(
    [
      branch("source"),
      branch("copy", { forkKind: "comparison", parentBranchId: "source" }),
      branch("local", {
        forkKind: "regenerate",
        parentBranchId: "copy",
        forkMessageId: "u1",
      }),
      branch("history", {
        forkKind: "regenerate",
        parentBranchId: "copy",
        forkMessageId: "import:imported:0",
      }),
    ],
    [
      {
        id: "group",
        operationIds: ["copy"],
        details: {
          kind: "parallel-responses",
          candidates: [{ operationId: "copy", modelId: "one" }],
        },
      },
    ]
  );
  chat.observe("source", agent(prefix));
  chat.observe("copy", agent([...seededPrefix, ...prefix]));
  chat.observe("local", agent([...seededPrefix, ...prefix]));
  chat.observe("history", agent(prefix));
  const slots = logicalResponseSlots(
    chat.getSnapshot(),
    sharedPromptMessageId("group")
  );
  expect(slots?.slots[0].attempt?.branch.id).toBe("local");
  expect(chat.logicalId("history", "u1")).not.toBe(
    sharedPromptMessageId("group")
  );
});

const project = (
  kind: "edit" | "regenerate",
  snapshot: LogicalChatSnapshot
) => {
  const attempt = forkAttempt(
    {
      operationId: "11111111-1111-4111-8111-111111111111",
      fork: { branchId: "root", beforeMessageId: "u1" },
      forkKind: kind,
      message: "revised",
    },
    "root",
    true
  );
  return projectConversation(
    snapshot,
    snapshot,
    {
      fork: {
        kind: "failed",
        attempt,
        failure: { kind: "unconfirmed", notice: "Retry" },
      },
      editing: undefined,
      delivery: { kind: "draft" },
    },
    snapshot.agents
  );
};

const native = (turn: string) => ({
  ...agent(original, "busy"),
  ...conversationOf([
    {
      type: "turn.started",
      data: { turnId: turn, follows: null, cause: { deliveryId: "d" } },
      meta: { at: "2026-11-02T00:00:01Z", position: { line: 2, index: 0 } },
    },
  ]),
});

it("projects a single edit or regeneration location and ignores unrelated navigation", () => {
  const chat = new LogicalChat("chat", "root");
  chat.setBranches([branch("root"), branch("other")]);
  chat.observe("root", agent(original));
  const guard = chat.navigationGuard();
  const source = chat.getSnapshot();
  expect(project("edit", source)).toMatchObject({
    placement: { kind: "editor", message: "u1" },
    messages: original,
  });
  expect(project("regenerate", source)).toMatchObject({
    placement: { kind: "response", message: "turn_0:assistant" },
  });
  chat.selectBranch("other");
  chat.observe("other", agent(prefix));
  expect(guard()).toBe(false);
  expect(project("edit", chat.getSnapshot())).toMatchObject({
    placement: { kind: "hidden" },
  });
  chat.observe("root", agent([...original, message("u3", "user", "turn_2")]));
  expect(chat.getSnapshot().branchId).toBe("other");
});
it("invalidates cancellation handles when EVE advances to another turn", () => {
  const chat = new LogicalChat("chat", "root");
  chat.setBranches([branch("root")]);
  chat.observe("root", native("first"));
  const snapshot = chat.getSnapshot();
  const view = projectConversation(
    snapshot,
    snapshot,
    {
      fork: { kind: "draft" },
      editing: undefined,
      delivery: { kind: "draft" },
    },
    snapshot.agents
  );
  if (view.kind !== "ready" || !view.stop) {
    throw new Error("Missing active turn");
  }
  expect(resolveCancellation(snapshot, view.stop)).toBe(
    snapshot.agents.get("root")
  );
  chat.observe("root", native("second"));
  expect(resolveCancellation(chat.getSnapshot(), view.stop)).toBeUndefined();
});

it("chooses the URL branch before replay and ignores late histories", () => {
  const family = [branch("old"), branch("new", { createdAt: "2027-01-01" })];
  expect(openingBranch(family, "old", "outside")).toBe("new");
  expect(openingBranch(family, "old", null, "old")).toBe("old");
  expect(openingBranch(family, "new", "old")).toBe("old");
  const chat = new LogicalChat("chat", openingBranch(family, "old", "new"));
  chat.setBranches(family);
  chat.observe("old", agent(original));
  expect(chat.getSnapshot().branchId).toBe("new");
  expect(chat.getSnapshot().cursorId).toBeNull();
  chat.observe("new", agent(prefix));
  chat.selectBranch("old");
  chat.observe("new", agent(original));
  expect(chat.getSnapshot().branchId).toBe("old");
});

it("separates turn ownership from transport work and catch-up", () => {
  const open = native("t");
  expect(projectSession({ ...open, status: "idle" }, true).active?.turnId).toBe(
    "t"
  );
  expect(projectSession(agent(original, "busy"), true).active).toBeUndefined();
  for (const hasMessages of [false, true]) {
    const view = projectSession({ ...open, status: "resuming" }, hasMessages);
    expect(view.active).toBeUndefined();
    expect(view.inputDisabled).toBe(true);
    expect(view.phase.kind).toBe(hasMessages ? "refreshing" : "loading");
  }
});
it("retains execution, drops idle observers and resumes from a matching EVE snapshot", () => {
  const chat = new LogicalChat("chat", "root");
  chat.setBranches([branch("root"), branch("other")]);
  const session = { sessionId: "session-other", streamIndex: 13 };
  const idle = { ...agent(original), session };
  chat.observe("root", agent(prefix));
  chat.observe("other", { ...idle, status: "busy" });
  expect([...chat.observers(false)]).toEqual(["other"]);
  chat.observe("other", idle);
  expect([...chat.observers(true)]).toEqual(["root"]);
  chat.detach("other", session.sessionId);
  expect(chat.getSnapshot().agents.has("other")).toBe(false);
  expect(chat.getSnapshot().paths.has("other")).toBe(true);
  expect(chat.seed("other", session.sessionId)).toEqual({
    initialSession: session,
    initialEvents: idle.events,
  });
  expect(chat.seed("other", "different")).toEqual({
    initialSession: { sessionId: "different", streamIndex: 0 },
  });
  chat.selectBranch("other");
  expect(chat.observers(true).has("other")).toBe(true);
  chat.setBranches([branch("other", { sessionId: "new" })]);
  expect(chat.seed("other", session.sessionId)).toEqual({
    initialSession: { sessionId: session.sessionId, streamIndex: 0 },
  });
});

it("keeps one provisional edit across binding until EVE has a local prompt or a load error", () => {
  const chat = new LogicalChat("chat", "root");
  chat.setBranches([
    branch("root"),
    branch("edited", {
      parentBranchId: "root",
      forkKind: "edit",
      forkTurnId: "turn_1",
    }),
  ]);
  chat.observe("root", agent(original));
  const attempt = forkAttempt(
    {
      operationId: "11111111-1111-4111-8111-111111111111",
      forkKind: "edit",
      fork: { branchId: "root", beforeMessageId: "u2" },
      message: "replacement",
    },
    "root"
  );
  const submitting = { kind: "submitting", attempt } as const;
  const bound = { kind: "bound", id: attempt.id } as const;
  const view = (fork: typeof submitting | typeof bound) => {
    const snapshot = chat.getSnapshot();
    return projectConversation(
      snapshot,
      snapshot,
      { editing: undefined, fork, delivery: { kind: "draft" } },
      snapshot.agents
    );
  };
  const expected = {
    messages: prefix,
    placement: {
      kind: "provisional",
      edit: { id: attempt.id, message: "replacement" },
    },
    stop: null,
  };
  expect(view(submitting)).toMatchObject(expected);
  chat.selectBranch("edited", undefined, previewEdit(submitting));
  chat.observe("edited", agent(seededPrefix, "resuming"));
  expect(view(bound)).toMatchObject(expected);
  chat.observe("edited", { ...agent([]), error: new Error("offline") });
  expect(chat.getSnapshot().branchId).toBe("edited");
  expect(view(bound)).toMatchObject({
    presentation: { phase: { kind: "unavailable" } },
  });
  chat.observe(
    "edited",
    agent([...seededPrefix, message("new", "user", "turn_1", "replacement")])
  );
  expect(view(bound)).toMatchObject({ placement: { kind: "notice" } });
});

it("indexes unopened edits and regenerated answers by their durable anchors", () => {
  const chat = new LogicalChat("chat", "root");
  chat.setBranches([
    branch("root"),
    branch("first", {
      forkKind: "edit",
      parentBranchId: "root",
      forkMessageId: "u2",
      forkPrefixLength: 2,
    }),
    branch("next", {
      forkKind: "edit",
      parentBranchId: "first",
      forkMessageId: "changed",
      forkPrefixLength: 2,
    }),
    branch("regen", {
      forkKind: "regenerate",
      parentBranchId: "root",
      forkMessageId: "u2",
      forkPrefixLength: 2,
    }),
  ]);
  chat.observe("root", agent(original));
  expect([...chat.observers(true)]).toEqual(["root"]);
  const versions = chat.versions("root", "u2");
  expect(versions.items).toMatchObject([
    { kind: "node" },
    { kind: "branch", id: "first" },
    { kind: "branch", id: "next" },
  ]);
  expect(chat.versions("root", "turn_1:assistant").items).toMatchObject([
    { kind: "node" },
    { kind: "branch", id: "regen" },
  ]);
  chat.selectVersion(versions.items[1]);
  expect(chat.getSnapshot().branchId).toBe("first");
  expect(chat.observers(true)).toEqual(new Set(["root", "first"]));
  chat.observe(
    "first",
    agent([...seededPrefix, message("changed", "user", "turn_0")])
  );
  expect(chat.versions("first", "changed")).toMatchObject({
    index: 1,
    items: [{ kind: "node" }, { kind: "node" }, { kind: "branch", id: "next" }],
  });
});

it("hydrates only the chosen binding and never overwrites a newer local cursor", () => {
  const chat = new LogicalChat("chat", "root");
  chat.setBranches([branch("root"), branch("other")]);
  const snapshot = {
    session: { sessionId: "session-root", streamIndex: 18 },
    events: native("t").events,
  };
  const cold = {
    initialSession: { sessionId: "session-root", streamIndex: 0 },
  };
  chat.hydrate("other", snapshot);
  chat.hydrate("root", {
    ...snapshot,
    session: { sessionId: "session-other", streamIndex: 18 },
  });
  expect(chat.seed("root", "session-root")).toEqual(cold);
  chat.hydrate("root", snapshot);
  expect(chat.seed("root", "session-root")).toEqual({
    initialSession: snapshot.session,
    initialEvents: snapshot.events,
  });
  chat.observe("root", {
    ...agent(original),
    session: { ...snapshot.session, streamIndex: 21 },
  });
  chat.hydrate("root", snapshot);
  expect(chat.seed("root", "session-root").initialSession.streamIndex).toBe(21);
});
