import { expect, test } from "bun:test";

test("failed wake attempts keep upstream details out of logs and thread replies", async () => {
  const child = Bun.spawn(
    [
      "bun",
      "--eval",
      `
        import { sendToAgent } from "./integrations/factory/lib/board/wake.ts";
        let attempts = 0;
        await sendToAgent(
          {reply: (_, text) => console.log(JSON.stringify({ attempts, text }))},
          {thread:"42", key:"cursor", text:"private message"},
          () => { attempts++; throw new Error("token=test-secret"); },
          1
        );
      `,
    ],
    {
      cwd: new URL("../", import.meta.url).pathname,
      env: { ...process.env, NODE_ENV: "production" },
    }
  );
  const [logs, errors, status] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  expect(status).toBe(0);
  expect(logs + errors).not.toMatch(/test-secret|private message/u);
  expect(logs).toContain('"module":"board.wake"');
  expect(logs).toContain('"reason":"delivery"');
  expect(logs).toContain(
    JSON.stringify({
      attempts: 3,
      text: "The agent couldn't start. Reply here to try again.",
    })
  );
});
