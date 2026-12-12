import { expect, test } from "bun:test";
import { checkReadiness } from "./runtime/readiness";

test("readiness runs the supplied probes together without a host or database", async () => {
  const started = Promise.withResolvers<null>();
  const signals: AbortSignal[] = [];
  const probe = async (signal: AbortSignal) => {
    signals.push(signal);
    if (signals.length === 2) {
      started.resolve(null);
    }
    await started.promise;
  };
  const ready = await checkReadiness(probe, [probe]);
  expect(ready).toBe(true);
  expect(signals).toHaveLength(2);
  expect(signals[0]).toBeInstanceOf(AbortSignal);
  expect(signals[0]).toBe(signals[1]);
});

test("a host with no additional dependencies still requires a healthy worker", async () => {
  const unavailable = await checkReadiness(() => {
    throw new Error("worker unavailable");
  }, []);
  expect(unavailable).toBe(false);
});
