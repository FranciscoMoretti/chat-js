import { expect, test } from "bun:test";
import { boardRefresh, shouldRefresh } from "./refresh";

test("continuous events refresh during the burst, coalesce during a slow read and stop on unmount", async () => {
  const controller = new AbortController();
  const first = Promise.withResolvers<undefined>();
  const release = Promise.withResolvers<undefined>();
  const next = Promise.withResolvers<undefined>();
  let calls = 0;
  const refresh = boardRefresh(controller.signal, async () => {
    calls += 1;
    if (calls === 1) {
      first.resolve();
      await release.promise;
    } else {
      next.resolve();
    }
  });
  const burst = setInterval(refresh, 10);
  try {
    await first.promise;
    await Bun.sleep(200);
    expect(calls).toBe(1);
  } finally {
    clearInterval(burst);
    release.resolve();
  }
  await next.promise;
  refresh();
  controller.abort();
  await Bun.sleep(200);
  expect(calls).toBe(2);
});

test("one burst refreshes both affected threads and leaves unrelated reads alone", async () => {
  const controller = new AbortController();
  const batch = Promise.withResolvers<ReadonlySet<string>>();
  const queue = boardRefresh(controller.signal, batch.resolve);
  queue(
    JSON.stringify({
      type: "message.posted",
      message: { channel: "team/docs", id: "8", re: "2" },
    })
  );
  queue(
    JSON.stringify({
      type: "task.ready",
      message: { channel: "team/design", id: "4", re: null },
    })
  );
  const views = await batch.promise;
  const match = (...key: string[]) => shouldRefresh(views, ["board", ...key]);
  expect(match("channel", "team/docs")).toBe(true);
  expect(match("thread", "2")).toBe(true);
  expect(match("thread", "8")).toBe(false);
  expect(match("thread", "4")).toBe(true);
  expect(match("task-events", "4")).toBe(true);
  expect(match("inbox", "unread")).toBe(true);
  expect(match("channel", "team/other")).toBe(false);
  expect(match("search", "person")).toBe(true);
  expect(match("members")).toBe(false);
  expect(match("me")).toBe(false);
  controller.abort();
});
