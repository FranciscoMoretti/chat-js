import { setTimeout as delay } from "node:timers/promises";

const DEPENDENCY_TIMEOUT_MS = 4000;
const READINESS_TIMEOUT_MS = 4500;

type ReadinessCheck = (signal: AbortSignal) => Promise<void>;

export const checkReadiness = async (
  checkWorker: ReadinessCheck,
  dependencies: readonly ReadinessCheck[]
): Promise<boolean> => {
  // Public readiness reveals no database, agent or credential details.
  // The shared worker must be ready before the host sends traffic to this instance.
  const timeout = new AbortController();
  const signal = AbortSignal.timeout(DEPENDENCY_TIMEOUT_MS);
  try {
    await Promise.race([
      Promise.all(
        [...dependencies, checkWorker].map(async (check) => {
          await check(signal);
        })
      ),
      (async () => {
        await delay(READINESS_TIMEOUT_MS, null, { signal: timeout.signal });
        throw new Error("Readiness timed out");
      })(),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    timeout.abort();
  }
};
