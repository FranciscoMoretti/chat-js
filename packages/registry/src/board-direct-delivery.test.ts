import { acceptDelivery } from "./shared/board/thread-channel";
import { boardAnswer } from "./shared/board/participation";
import { expect, test } from "bun:test";
import {
  replyAfterAttachment,
  sendDirectAttachment,
} from "../../../apps/board/agent/lib/board/direct-reply";

import {
  directMentionHistoryId,
  replyAfterDelivery,
} from "./shared/board/direct-reply";

const caller = {
  attributes: {
    boardThread: "board-thread",
    boardAddress: "test",
    boardOperation: "op",
  },
  authenticator: "board",
  principalId: "factory",
  principalType: "service",
};
const thread = "board-thread";
const marker = directMentionHistoryId(caller, "test", "op");
const mention = {
  turnId: "turn",
  deliveryId: "mention",
  history: [{ id: marker }],
};
const ambient = {
  turnId: mention.turnId,
  deliveryId: "ambient",
  parts: [{ kind: "text", text: marker }],
};

test("a queued mention survives a later ambient delivery sharing the same auth", () => {
  expect(replyAfterDelivery(null, ambient, caller, thread)).toBeNull();
  const pending = replyAfterDelivery(null, mention, caller, thread);
  expect(pending?.deliveryId).toBe(mention.deliveryId);
  expect(replyAfterDelivery(pending, ambient, caller, thread)).toBe(pending);
  expect(
    replyAfterDelivery(null, mention, caller, "another-thread")
  ).toBeNull();
  expect(
    replyAfterDelivery(
      null,
      mention,
      { ...caller, principalId: "other" },
      thread
    )
  ).toBeNull();
});

test("a steered mention can get its own answer after an attachment in the same turn", () => {
  const first = replyAfterDelivery(null, mention, caller, thread);
  if (!first) {
    throw new Error("expected a direct mention");
  }
  const attached = replyAfterAttachment(first, first);
  expect(attached?.attached).toBe(true);
  expect(replyAfterDelivery(attached, mention, caller, thread)).toBe(attached);
  expect(replyAfterDelivery(attached, ambient, caller, thread)).toBe(attached);

  const second = replyAfterDelivery(
    attached,
    { ...mention, deliveryId: "next" },
    caller,
    thread
  );
  expect(second).toEqual({ ...first, deliveryId: "next", attached: false });
  expect(replyAfterAttachment(second, first)).toBe(second);
});

const directDelivery = {
  operation: "op",
  turnId: "attachment-turn",
  deliveryId: "delivery-1",
  thread,
  attached: false,
};

const attachmentStore = () => {
  const keys = new Set<string>();
  const missing = Object.assign(new Error("No reply yet"), {
    code: "post_not_found",
  });
  return {
    keys,
    posted: async (key: string) => {
      if (!keys.has(key)) {
        throw missing;
      }
      return await Promise.resolve(key);
    },
  };
};

test("parallel attachment calls serialize by delivery and only the winning call uploads", async () => {
  const store = attachmentStore();
  const entered = Promise.withResolvers<boolean>();
  const release = Promise.withResolvers<boolean>();
  let uploads = 0;
  let state = { ...directDelivery };
  const attempt = async () =>
    await sendDirectAttachment({
      sessionId: "session",
      delivery: directDelivery,
      posted: store.posted,
      send: async (key) => {
        uploads += 1;
        entered.resolve(true);
        await release.promise;
        store.keys.add(key);
        return { ok: true, text: "uploaded" };
      },
      record: () => {
        state = replyAfterAttachment(state, directDelivery) ?? state;
      },
    });
  const first = attempt();
  await entered.promise;
  const second = attempt();
  release.resolve(true);
  const [posted, duplicate] = await Promise.all([first, second]);
  expect(posted).toBe("uploaded");
  expect(duplicate).toContain("already been posted");
  expect(uploads).toBe(1);
  expect(state.attached).toBe(true);
});

test("a failed attachment releases its delivery and a lost success is reconciled from Board", async () => {
  const store = attachmentStore();
  const attempts: string[] = [];
  let recorded = 0;
  const attempt = async () =>
    await sendDirectAttachment({
      sessionId: "retry-session",
      delivery: directDelivery,
      posted: store.posted,
      send: async (key) => {
        attempts.push(key);
        if (attempts.length === 1) {
          return await Promise.resolve({ ok: false, text: "File missing" });
        }
        store.keys.add(key);
        throw new TypeError("response lost after write");
      },
      record: () => {
        recorded += 1;
      },
    });
  const [first, second] = await Promise.all([attempt(), attempt()]);
  expect(first).toBe("File missing");
  expect(second).toContain("already been posted");
  expect(recorded).toBe(1);
  expect(attempts).toHaveLength(2);
  expect(attempts[1]).toBe(attempts[0]);
  expect(await attempt()).toContain("already been posted");
  expect(attempts).toHaveLength(2);
});

test("connected workers require an authenticated delivery mode and a member for ambient replies", () => {
  const granted = {
    thread: "42",
    directMention: false,
    ambient: true as const,
  };
  expect(acceptDelivery(granted, true)).toBe(true);
  expect(acceptDelivery({ thread: "42", directMention: true }, true)).toBe(
    true
  );
  expect(acceptDelivery({ thread: "42", directMention: false }, true)).toBe(
    false
  );
  expect(acceptDelivery({ ...granted, directMention: true }, true)).toBe(false);
  expect(acceptDelivery({ ...granted, participant: "outside" }, true)).toBe(
    false
  );
  expect(
    acceptDelivery(
      { ...granted, githubSender: { id: 42, login: "outside" } },
      true
    )
  ).toBe(false);
  expect(acceptDelivery(granted, false)).toBe(false);
});

test("ambient publication needs an explicit, nonempty answer", () => {
  expect(boardAnswer("[reply] Here is the fix.", true)).toBe(
    "Here is the fix."
  );
  expect(boardAnswer("  [reply]  ", true)).toBe("");
  expect(boardAnswer("[quiet]", true)).toBe("");
  expect(boardAnswer("I have no answer.", true)).toBe("");
  expect(boardAnswer("Here is the fix.", false)).toBe("Here is the fix.");
});
