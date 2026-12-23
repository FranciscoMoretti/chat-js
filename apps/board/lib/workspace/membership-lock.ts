import { createPostgresPool } from "../db/runtime-client";

// Schedule creation and removal also use this lock. A queued write must
// recheck the caller after acquiring it, before reaching the native service.
// Better Auth accepts an invitation in multiple statements. Serialize acceptance
// and removal for this address across replicas. A dedicated, bounded lock pool
// leaves the adapter's connections available while waiting for another request.
let locks: ReturnType<typeof createPostgresPool> | undefined;
export const withMembershipLock = async <T>(
  id: string,
  email: string,
  run: () => Promise<T>
) => {
  locks ??= createPostgresPool({
    max: 2,
    idle_timeout: 10,
    prepare: false,
  });
  const result = await locks.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${`${id}:${email}`},0))`;
    return { value: await run() };
  });
  return result.value;
};
