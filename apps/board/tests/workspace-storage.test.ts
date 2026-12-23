import { expect, test } from "bun:test";
import { storeCache } from "../lib/workspace/store-cache";
import { isDemoDeployment } from "../lib/workspace/demo";
import { workspaceKey } from "../lib/workspace/policy";

test("storage keys preserve deployment votes and separate personal threads", () => {
  expect(workspaceKey("legacy", "42")).toBe("42");
  expect(workspaceKey("a", "42")).not.toBe(workspaceKey("b", "42"));
  expect(isDemoDeployment({ APP_URL: "https://board.chatjs.dev" })).toBe(true);
  expect(isDemoDeployment({ APP_URL: "https://team.example" })).toBe(false);
  expect(isDemoDeployment({ BOARD_DEMO: "1" })).toBe(true);
});

test("a live stream pins its backend until cancellation and idle eviction closes it", async () => {
  const closed: string[] = [];
  const opened: string[] = [];
  const cache = storeCache(async (id) => {
    opened.push(id);
    return await Promise.resolve({
      close: async () => {
        closed.push(id);
        await Promise.resolve();
      },
      fetch: async () =>
        await Promise.resolve(
          id === "first"
            ? new Response(new ReadableStream(), {
                headers: { "content-type": "text/event-stream" },
              })
            : new Response(id)
        ),
    });
  }, 1);
  const request = new Request("https://board.example/api/board/events");
  const first = await cache("first", request);
  const busy = await cache("second", request);
  expect(busy.status).toBe(503);
  expect(closed).toEqual([]);
  await first.body?.cancel();
  await Bun.sleep(0);
  const second = await cache("second", request);
  expect(await second.text()).toBe("second");
  await cache("second", request);
  expect(opened).toEqual(["first", "second"]);
  expect(closed).toEqual(["first"]);
});
