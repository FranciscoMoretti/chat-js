import { expect, test } from "bun:test";
import { isDedicatedChannelSecret } from "./shared/board/connection";
import { boardParticipation } from "./shared/board/participation";
import { withBoardThreads } from "./shared/board/standalone";

test("Board pairing rejects short, padded and reused secrets", () => {
  const value = "b".repeat(64);
  expect(isDedicatedChannelSecret(undefined)).toBe(false);
  expect(isDedicatedChannelSecret("short")).toBe(false);
  expect(isDedicatedChannelSecret(` ${value}`)).toBe(false);
  expect(isDedicatedChannelSecret(value)).toBe(true);
  for (const name of ["EVE_GATEWAY_SECRET", "AUTH_SECRET", "BOARD_SECRET"]) {
    const original = process.env[name];
    try {
      process.env[name] = value;
      expect(isDedicatedChannelSecret(value)).toBe(false);
    } finally {
      if (original === undefined) {
        Reflect.deleteProperty(process.env, name);
      } else {
        process.env[name] = original;
      }
    }
  }
});

test("participation starts text-only and rejects delegation, execution and connection tools", () => {
  const defaults = boardParticipation();
  expect(defaults.toolNames.size).toBe(0);
  expect(defaults.specialists).toBe(false);
  for (const name of [
    "agent",
    "bash",
    "read_file",
    "workflow",
    "private__search",
    "../lookup",
  ]) {
    expect(() => boardParticipation({ tools: [name] })).toThrow(
      "public EVE tools"
    );
  }
  expect([...boardParticipation({ tools: ["cite"] }).toolNames]).toEqual([
    "cite",
  ]);
});

test("a leftover Board channel cannot attach if either root restriction is missing", () => {
  const options = { model: "openai/gpt-5-mini" };
  const board = withBoardThreads(options);
  expect(() =>
    board.channel({ ...options, approval: board.agent.approval })
  ).toThrow("root EVE agent");
  expect(() => board.channel({ model: board.agent.model })).toThrow(
    "root EVE agent"
  );
  expect(board.channel(board.agent)).toBeDefined();
});
