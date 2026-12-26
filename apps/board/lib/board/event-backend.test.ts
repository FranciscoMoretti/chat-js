import { expect, test } from "bun:test";
import { local } from "@vercel/board/backend-local";
import { withEventDeadline } from "./event-backend";

test("an SSE deadline survives the SDK seconds-to-milliseconds conversion", async () => {
  const backend = local({ memory: true });
  const caller = { self: null, origin: {} };
  const signal = AbortSignal.timeout(5000);
  const waits: number[] = [];
  const page = Promise.resolve({ events: [], cursor: "7" });
  backend.events = async (who, query, deadline) => {
    expect(who).toBe(caller);
    expect(query.after).toBe("7");
    expect(deadline).toBe(signal);
    waits.push((query.wait ?? 0) * 1000);
    return await page;
  };
  const feed = withEventDeadline(backend);
  try {
    await feed.events(caller, { after: "7", wait: 261.679 }, signal);
    await feed.events(caller, { after: "7", wait: 1.5 }, signal);
    await feed.events(caller, { after: "7", wait: 0 }, signal);
    expect(waits).toEqual([262_000, 1500, 0]);
  } finally {
    await backend.close();
  }
});
