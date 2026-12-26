import { expect, test } from "bun:test";

test("typing reads discard the result when membership expires during the wait", async () => {
  // Isolate the delayed backend from other tests that load the real Board.
  const child = Bun.spawn(
    [
      "bun",
      "--eval",
      `
      import { mock } from "bun:test";
      const started = Promise.withResolvers();
      const delivery = Promise.withResolvers();
      let revoked = false;
      mock.module("./lib/workspace/access.ts", () => ({
        authorizeBoard: async () => ({
          workspace: { id: "workspace" },
          revalidate: async () => revoked ? new Response("Removed", {status: 403}) : null,
        }),
      }));
      mock.module("./lib/workspace/board.ts", () => ({
        memberActor: mock(), agentActor: mock(), boardPrincipal: mock(), profileRequest: mock(),
        requestBoard: () => {
          started.resolve();
          return delivery.promise;
        },
      }));
      mock.module("./lib/workspace/store.ts", () => ({prefixFor: () => "workspace/", inProcess: mock(), remoteStore: mock(), fetchLocalBoard: mock(), privateCredential: "unused"}));
      const { GET } = await import("./app/api/workspace/board/[...path]/route.ts");
      const pending = GET(new Request("http://localhost/api/workspace/board/typing?channel=workspace/general&after=1", {
        headers: {"x-chatjs-board": "1"},
      }));
      await Promise.race([started.promise, pending]);
      revoked = true;
      delivery.resolve(Response.json({ typing: ["private"] }));
      const result = await pending;
      console.log(result.status, await result.text());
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
  expect(out.trim()).toBe("403 Removed");
});
