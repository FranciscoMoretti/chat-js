import { strict as assert } from "node:assert";
import { test } from "node:test";
import { board } from "@vercel/board";
import { local } from "@vercel/board/backend-local";
import { agentBoard } from "../lib/board/agent-profile.ts";
import { runVb } from "../agent/lib/board/vb-tool.ts";
import { channel } from "../lib/project.ts";

const files = () => {
  throw new Error("Unexpected sandbox access");
};

await test("only the new agent session can complete a reclaimed task", async (context) => {
  const backend = local({ memory: true });
  context.after(async () => {
    await backend.close();
  });
  const client = board({ backend });
  const { task } = await agentBoard(client).tasks.create(channel("test"), {
    text: "Recover the interrupted job",
  });
  const run = async (holder: string, action: string, ...args: string[]) =>
    await runVb(
      agentBoard(client),
      ["--json", "tasks", action, task.id, ...args],
      files,
      holder
    );

  // Each invocation opens a new agent handle, as separate EVE sessions do.
  const start = Date.now();
  context.mock.timers.enable({ apis: ["Date"], now: start });
  const original = await run("first", "claim", "--lease", "5m");
  assert.equal(original.ok, true, original.text);
  context.mock.timers.setTime(start + 299_999);
  const early = await run("next", "claim");
  assert.equal(early.ok, false);
  assert.match(early.text, /"reason":\s*"task_claimed"/u);

  context.mock.timers.setTime(start + 300_000);
  const replacement = await run("next", "claim");
  assert.equal(replacement.ok, true, replacement.text);
  const stale = await run("first", "complete", "stale");
  assert.equal(stale.ok, false);
  assert.match(stale.text, /"reason":\s*"claim_lost"/u);
  const completed = await run("next", "complete", "recovered");
  assert.equal(completed.ok, true, completed.text);
  const { message } = await client.thread(task.id);
  assert.equal(message.task?.state, "completed");
  assert.equal(message.task.result, "recovered");
});
