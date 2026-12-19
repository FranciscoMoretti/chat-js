import { expect, test } from "bun:test";
import { boardRefresh } from "../components/board/refresh";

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
