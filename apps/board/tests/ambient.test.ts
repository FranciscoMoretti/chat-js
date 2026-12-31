import { expect, test } from "bun:test";
import { ambientGranted, ambientMemberReply } from "../lib/board/ambient";

test("only a live member reply to an explicitly granted workspace thread can trigger an ambient turn", () => {
  const original = process.env.BOARD_AMBIENT_THREADS;
  const by = { principal: "board", profile: "m-owner", actor: "board+m-owner" };
  const post = { re: "42", by, author: null, deleted: false };
  try {
    delete process.env.BOARD_AMBIENT_THREADS;
    expect(ambientMemberReply(post, "board")).toBe(false);
    const workspace = crypto.randomUUID();
    process.env.BOARD_AMBIENT_THREADS = `legacy:42, ${workspace}:msg_42, legacy:*`;
    expect(ambientMemberReply(post, "board")).toBe(true);
    expect(ambientMemberReply(post, "board", workspace)).toBe(false);
    expect(
      ambientMemberReply({ ...post, re: "msg_42" }, "board", workspace)
    ).toBe(true);
    expect(ambientGranted("legacy", "43")).toBe(false);
    expect(ambientMemberReply({ ...post, re: null }, "board")).toBe(false);
    expect(ambientMemberReply({ ...post, deleted: true }, "board")).toBe(false);
    expect(
      ambientMemberReply({ ...post, schedule: { id: "s", n: 0 } }, "board")
    ).toBe(false);
    expect(ambientMemberReply(post, "other")).toBe(false);
    for (const profile of ["agent", "agent-named", "slack:user:U7", "wake"]) {
      expect(
        ambientMemberReply(
          { ...post, by: { ...by, profile, actor: `board+${profile}` } },
          "board"
        )
      ).toBe(false);
    }
    process.env.BOARD_AMBIENT_THREADS = "";
    expect(ambientMemberReply(post, "board")).toBe(false);
  } finally {
    if (original === undefined) {
      delete process.env.BOARD_AMBIENT_THREADS;
    } else {
      process.env.BOARD_AMBIENT_THREADS = original;
    }
  }
});
