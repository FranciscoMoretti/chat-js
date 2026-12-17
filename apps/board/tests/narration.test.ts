import { expect, test } from "bun:test";

test("speech provider errors fall back to captions without logging upstream details", async () => {
  // Isolate the mocked provider from the actual installed gateway.
  const child = Bun.spawn(
    [
      "bun",
      "--eval",
      `
      import { mock } from "bun:test";
      mock.module("ai", () => ({
        gateway: { speechModel: () => ({}) },
        generateSpeech: () => { throw new Error("private-upstream"); },
      }));
      mock.module("./integrations/worker/lib/gateway.ts", () => ({ usesVercelGateway: true }));
      const {default: narrate} = await import("./integrations/worker/agent/tools/narrate.ts");
      const result = await narrate.execute(
        {line:"private-caption"},
        {getSandbox: () => ({run: () => ({exitCode: 0, stdout: ""})})}
      );
      console.log(result);
    `,
    ],
    { cwd: new URL("../", import.meta.url).pathname, stderr: "pipe" }
  );
  const [out, err, status] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  expect(status, err).toBe(0);
  expect(out).toContain("captioned only");
  expect(err).toContain("Using captions only");
  expect(out + err).not.toMatch(/private-upstream|private-caption/u);
});
