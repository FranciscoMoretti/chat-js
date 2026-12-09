import { expect, test } from "bun:test";
import { publishBoardText } from "../../../apps/board/scaffold/integrations/factory/agent/lib/publish-text";

test("a lost response retries the same Board reply and preserves Unicode across parts", async () => {
  const attempts: { id: string; text: string }[] = [];
  const text = `${"a".repeat(8999)}🌲done`;
  const publish = async () => {
    await publishBoardText({
      sessionId: "session",
      turnId: "turn",
      thread: "123",
      text,
      reply: async (thread, message) => {
        expect(thread).toBe("123");
        attempts.push(message);
        if (attempts.length === 2) {
          throw new TypeError(
            "Board accepted the reply but the connection closed"
          );
        }
        await Promise.resolve();
      },
    });
  };
  await publish();
  expect(attempts).toHaveLength(3);
  expect(attempts[0].text).toEndWith("🌲");
  expect(attempts[1].text).toBe("**Answer · part 2**\n\ndone");
  expect(attempts[2]).toEqual(attempts[1]);
  await publish();
  expect(attempts.slice(3)).toEqual(attempts.slice(0, 2));
});
