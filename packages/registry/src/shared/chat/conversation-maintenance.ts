import { assertAgentConfigured } from "@/lib/eve/readiness";
import { and, asc, eq, gt, isNotNull, ne } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { eveConversation } from "@/lib/db/schema";

const PAGE_SIZE = 50;

/**
 * Operator commands only. Recheck each binding at read and write time.
 * @yields {{branchId:string, ownerId:string, sessionId:string}} Bound branch identities across all owners in branch ID order.
 */
export const scanBoundConversations = async function* scanBoundConversations() {
  let cursor: string | undefined;
  while (true) {
    // oxlint-disable-next-line no-await-in-loop -- Each page starts after the previous page's last branch.
    const rows = await getDb()
      .select({
        branchId: eveConversation.id,
        ownerId: eveConversation.ownerId,
        sessionId: eveConversation.sessionId,
      })
      .from(eveConversation)
      .where(
        and(
          eq(eveConversation.state, "bound"),
          isNotNull(eveConversation.sessionId),
          ne(eveConversation.sessionId, ""),
          cursor === undefined ? undefined : gt(eveConversation.id, cursor)
        )
      )
      .orderBy(asc(eveConversation.id))
      .limit(PAGE_SIZE);
    for (const { branchId, ownerId, sessionId } of rows) {
      cursor = branchId;
      if (sessionId !== null) {
        yield { branchId, ownerId, sessionId };
      }
    }
    if (rows.length < PAGE_SIZE) {
      return;
    }
  }
};

const DATABASE_SHUTDOWN_TIMEOUT_SECONDS = 5;
const MILLISECONDS_PER_SECOND = 1000;
const DATABASE_SHUTDOWN_TIMEOUT_MILLISECONDS =
  DATABASE_SHUTDOWN_TIMEOUT_SECONDS * MILLISECONDS_PER_SECOND;
const SHUTDOWN_TERMINATION_GRACE_MILLISECONDS = 250;
const SHUTDOWN_OUTPUT_FLUSH_TIMEOUT_MILLISECONDS = 250;
const PROGRESS_INTERVAL = 50;
const FAILURE_EXIT_STATUS = 1;
const SUCCESS_EXIT_STATUS = 0;
const INITIAL_PROGRESS_COUNT = 0;
const BACKFILL_COUNT_INCREMENT = 1;

type DatabaseShutdownOutcome =
  | { kind: "complete" }
  | { error: unknown; kind: "failure" };

const createDelay = (
  milliseconds: number
): { cancel: () => void; promise: Promise<boolean> } => {
  const delaySignal = Promise.withResolvers<boolean>();
  const timer = setTimeout(() => {
    delaySignal.resolve(true);
  }, milliseconds);
  return {
    cancel: () => {
      clearTimeout(timer);
      delaySignal.resolve(false);
    },
    promise: delaySignal.promise,
  };
};

const endDatabaseClient = async (): Promise<DatabaseShutdownOutcome> => {
  try {
    await getDb().$client.end({ timeout: DATABASE_SHUTDOWN_TIMEOUT_SECONDS });
    return { kind: "complete" };
  } catch (error) {
    return { error, kind: "failure" };
  }
};

type IndexBranch = (
  ownerId: string,
  branchId: string,
  sessionId: string
) => Promise<void>;

const main = async (label: string, index: IndexBranch): Promise<number> => {
  assertAgentConfigured();
  let indexed = INITIAL_PROGRESS_COUNT;
  let failed = INITIAL_PROGRESS_COUNT;
  const progress = () => {
    console.info(`${label} backfill: ${indexed} indexed, ${failed} failed.`);
  };
  for await (const {
    ownerId,
    branchId,
    sessionId,
  } of scanBoundConversations()) {
    try {
      await index(ownerId, branchId, sessionId);
      indexed += BACKFILL_COUNT_INCREMENT;
    } catch {
      failed += BACKFILL_COUNT_INCREMENT;
      console.error(
        `${label} backfill failed for conversation ${branchId}. Rerun to retry.`
      );
    }
    if ((indexed + failed) % PROGRESS_INTERVAL === 0) {
      progress();
    }
  }
  if ((indexed + failed) % PROGRESS_INTERVAL !== 0) {
    progress();
  }
  if (failed > INITIAL_PROGRESS_COUNT) {
    return FAILURE_EXIT_STATUS;
  }
  return SUCCESS_EXIT_STATUS;
};

const flushOutputBeforeForcedExit = async (): Promise<void> => {
  const stdoutFlushed = Promise.withResolvers<boolean>();
  const stderrFlushed = Promise.withResolvers<boolean>();
  process.stdout.write("", () => {
    stdoutFlushed.resolve(true);
  });
  process.stderr.write("", () => {
    stderrFlushed.resolve(true);
  });
  const flushDeadline = createDelay(SHUTDOWN_OUTPUT_FLUSH_TIMEOUT_MILLISECONDS);
  await Promise.race([
    Promise.all([stdoutFlushed.promise, stderrFlushed.promise]),
    flushDeadline.promise,
  ]);
  flushDeadline.cancel();
};

const shutdownDatabase = async (
  label: string,
  exitStatus: number
): Promise<number> => {
  const deadline = createDelay(DATABASE_SHUTDOWN_TIMEOUT_MILLISECONDS);
  const shutdown = endDatabaseClient();
  const firstOutcome = await Promise.race([shutdown, deadline.promise]);
  if (typeof firstOutcome === "boolean") {
    const terminationGrace = createDelay(
      SHUTDOWN_TERMINATION_GRACE_MILLISECONDS
    );
    const finalShutdownOutcome = await Promise.race([
      shutdown,
      terminationGrace.promise,
    ]);
    if (
      typeof finalShutdownOutcome === "object" &&
      finalShutdownOutcome.kind === "failure"
    ) {
      console.error(
        `${label} backfill database shutdown failed.`,
        finalShutdownOutcome.error
      );
    }
    console.error(
      `${label} backfill database shutdown timed out. Forcing process exit.`
    );
    await flushOutputBeforeForcedExit();
    process.exit(FAILURE_EXIT_STATUS);
  }
  deadline.cancel();
  if (firstOutcome.kind === "failure") {
    console.error(
      `${label} backfill database shutdown failed.`,
      firstOutcome.error
    );
    return FAILURE_EXIT_STATUS;
  }
  return exitStatus;
};
/** Operator entry point. Owns the process exit status and the database client. */
export const runConversationBackfill = async (
  label: string,
  index: IndexBranch
): Promise<void> => {
  let exitStatus = SUCCESS_EXIT_STATUS;
  try {
    exitStatus = await main(label, index);
  } catch {
    console.error(
      `${label} backfill stopped. Check the database and EVE configuration.`
    );
    exitStatus = FAILURE_EXIT_STATUS;
  } finally {
    exitStatus = await shutdownDatabase(label, exitStatus);
  }
  process.exitCode = exitStatus;
};
