import { expect, test } from "bun:test";

test("typing reads bound active waits and discard results after membership expires", async () => {
  // Isolate the delayed backend from other tests that load the real Board.
  const child = Bun.spawn(
    [
      "bun",
      "--eval",
      `
      import { mock } from "bun:test";
      import assert from "node:assert/strict";
      const started = Promise.withResolvers();
      const delivery = Promise.withResolvers();
      const waits = [];
      let revoked = false;
      mock.module("./lib/workspace/access.ts", () => ({
        authorizeBoard: async () => ({
          workspace: { id: "workspace" },
          revalidate: async () => revoked ? new Response("Removed", {status: 403}) : null,
        }),
      }));
      mock.module("./lib/workspace/board.ts", () => ({
        memberActor: mock(), agentActor: mock(), boardPrincipal: mock(), profileRequest: mock(),
        requestBoard: async (_, path) => {
          const query = new URL(path, "http://localhost").searchParams;
          waits.push([query.get("after"), query.get("wait")]);
          if (query.get("after") !== "1") {
            return Response.json({ cursor: "0", typing: [] });
          }
          started.resolve();
          return delivery.promise;
        },
      }));
      mock.module("./lib/workspace/store.ts", () => ({prefixFor: () => "workspace/", inProcess: mock(), remoteStore: mock(), fetchLocalBoard: mock(), privateCredential: "unused"}));
      const { GET } = await import("./app/api/workspace/board/[...path]/route.ts");
      const { makeBoardClient } = await import("./lib/board/client/transport.ts");
      const client = makeBoardClient({ request: GET });
      const channel = "workspace/general";
      const signal = new AbortController().signal;
      await client.listTyping(channel, signal);
      await client.listTyping(channel, signal, { cursor: "0", active: false });
      await client.listTyping(channel, signal, { cursor: "0", active: true });
      assert.deepEqual(waits, [[null, null], ["0", "20"], ["0", "3"]]);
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
