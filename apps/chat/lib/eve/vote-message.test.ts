import { beforeEach, expect, test, vi } from "vitest";
import { voteEveMessage } from "@/chatjs/plugins/feedback/vote-message";

const calls = vi.hoisted(() => ({
  lookup: vi.fn(),
  save: vi.fn(),
  connect: vi.fn(),
  attach: vi.fn(),
  snapshot: vi.fn(),
  replay: vi.fn(),
}));
vi.mock("@/chatjs/plugins/feedback/feedback-queries", () => ({
  saveEveMessageVote: calls.save,
}));
vi.mock("../db/owned-branches", () => ({
  getOwnedBranchSession: calls.lookup,
}));
vi.mock("./connection-env", () => ({
  getEveEnv: () => ({
    EVE_INTERNAL_ORIGIN: "https://worker.example",
    EVE_GATEWAY_SECRET: "test-secret",
    WORKFLOW_POSTGRES_URL: "postgres://localhost/workflow",
  }),
}));
vi.mock("eve/client", () => ({
  Client: class {
    constructor(options: unknown) {
      calls.connect(options);
    }
    sessions = { attach: calls.attach };
  },
  conversationOf: calls.replay,
}));

const vote: Parameters<typeof voteEveMessage>[1] = {
  branchId: "branch",
  messageId: "reply",
  type: "up",
};
beforeEach(() => {
  vi.resetAllMocks();
  calls.lookup.mockResolvedValue("native-session");
  calls.attach.mockReturnValue({ snapshot: calls.snapshot });
  calls.snapshot.mockResolvedValue({ events: ["native-event"] });
  calls.replay.mockReturnValue({
    messages: [
      { id: "reply", role: "assistant" },
      { id: "prompt", role: "user" },
    ],
  });
});

test("reads the owner's bound session before voting on its assistant reply", async () => {
  const { signal } = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(signal);
  try {
    await voteEveMessage("owner", vote);
    expect(calls.lookup).toHaveBeenCalledWith("owner", "branch");
    expect(calls.connect).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        baseUrl: "https://worker.example",
        headers: { "x-chatjs-owner": "owner" },
        auth: { bearer: "test-secret" },
        redirect: "error",
      })
    );
    expect(calls.attach).toHaveBeenCalledExactlyOnceWith("native-session");
    expect(timeout).toHaveBeenCalledWith(15_000);
    expect(calls.snapshot).toHaveBeenCalledExactlyOnceWith({ signal });
    expect(calls.replay).toHaveBeenCalledExactlyOnceWith(["native-event"]);
    expect(calls.save).toHaveBeenCalledExactlyOnceWith(
      "owner",
      "branch",
      "reply",
      true,
      "native-session"
    );
  } finally {
    timeout.mockRestore();
  }
});

test("missing access prevents a worker read and non-assistant messages cannot receive votes", async () => {
  calls.lookup.mockResolvedValueOnce(null);
  expect(await voteEveMessage("stranger", vote)).toBeNull();
  expect(calls.connect).not.toHaveBeenCalled();
  expect(
    await voteEveMessage("owner", { ...vote, messageId: "prompt" })
  ).toBeNull();
  expect(calls.save).not.toHaveBeenCalled();
});

test("a replacement session during worker I/O invalidates the vote", async () => {
  calls.lookup
    .mockResolvedValueOnce("native-session")
    .mockResolvedValueOnce("replacement");
  expect(await voteEveMessage("owner", vote)).toBeNull();
  expect(calls.save).not.toHaveBeenCalled();
});
