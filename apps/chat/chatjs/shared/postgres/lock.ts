import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import type postgres from "postgres";
import { createPostgresPool } from "@/lib/db/runtime-client";

const LOCK_TIMEOUT = "40s";
let lockPool: ReturnType<typeof createPostgresPool> | undefined;
const getLockPool = () =>
  (lockPool ??= createPostgresPool({
    max: 2,
    idle_timeout: 20,
    prepare: false,
  }));

const cancelInactiveQuery = (): void => {
  // No advisory-lock query is waiting to be cancelled.
};

interface LockCancellation {
  readonly aborted: ReadonlyNativeSurface<Promise<never>>;
  readonly dispose: () => void;
  readonly markStarted: () => void;
  readonly resetQuery: () => void;
  readonly waitFor: <Query extends Readonly<{ cancel: () => void }>>(
    query: Query
  ) => Query;
}
const createLockCancellation = (
  signal?: ReadonlyNativeSurface<AbortSignal>
): LockCancellation => {
  const aborted = Promise.withResolvers<never>();
  let workStarted = false;
  let cancelQuery = cancelInactiveQuery;
  const cancel = (): void => {
    cancelQuery();
    if (!workStarted) {
      aborted.reject(signal?.reason);
    }
  };
  signal?.addEventListener("abort", cancel, { once: true });
  return {
    aborted: aborted.promise,
    dispose: (): void => signal?.removeEventListener("abort", cancel),
    markStarted: (): void => {
      workStarted = true;
    },
    resetQuery: (): void => {
      cancelQuery = cancelInactiveQuery;
    },
    waitFor: <Query extends Readonly<{ cancel: () => void }>>(
      query: Query
    ): Query => {
      cancelQuery = (): void => {
        query.cancel();
      };
      return query;
    },
  };
};

type LockQuery = (
  template: ReadonlyNativeSurface<TemplateStringsArray>,
  ...parameters: readonly string[]
) => ReturnType<postgres.TransactionSql>;
const createLockedOperation =
  <Result>(
    options: Readonly<{
      cancellation: LockCancellation;
      key: string;
      run: () => Promise<Result>;
      signal?: ReadonlyNativeSurface<AbortSignal>;
    }>
  ): ((transaction: LockQuery) => Promise<{ value: Result }>) =>
  async (transaction: LockQuery): Promise<{ value: Result }> => {
    options.signal?.throwIfAborted();
    await transaction`select set_config('lock_timeout', ${LOCK_TIMEOUT}, true)`;
    options.signal?.throwIfAborted();
    try {
      await options.cancellation.waitFor(
        transaction`select pg_advisory_xact_lock(hashtextextended(${options.key}, 0))`
      );
    } finally {
      options.cancellation.resetQuery();
    }
    options.signal?.throwIfAborted();
    options.cancellation.markStarted();
    return { value: await options.run() };
  };
/** Wait on a separate pool so the lock holder can still use the app database.
 * @param {string} key - Namespaced identity of the resource to serialize.
 * @param {() => Promise<Result>} run - Work to finish before releasing the lock.
 * @param {ReadonlyNativeSurface<AbortSignal> | undefined} signal - Cancels a waiter. In-flight work finishes before cancellation propagates.
 * @returns {Promise<Result>} The result after releasing the transaction.
 */
export const withPostgresLock = async <Result>(
  key: string,
  run: () => Promise<Result>,
  signal?: ReadonlyNativeSurface<AbortSignal>
): Promise<Result> => {
  signal?.throwIfAborted();
  const cancellation = createLockCancellation(signal);
  try {
    const operation = getLockPool().begin(
      createLockedOperation({ cancellation, key, run, signal })
    );
    const result = await Promise.race([operation, cancellation.aborted]);
    signal?.throwIfAborted();
    return result.value;
  } finally {
    cancellation.dispose();
  }
};
