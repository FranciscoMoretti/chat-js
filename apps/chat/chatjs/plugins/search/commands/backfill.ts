import { scanBoundConversations } from "@/chatjs/integrations/chat/conversation-maintenance";

import { assertAgentConfigured } from "@/lib/eve/readiness";
import { backfillEveSearchConversation } from "@/chatjs/plugins/search/search-backfill";
import { db } from "@/lib/db/client";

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
    await db.$client.end({ timeout: DATABASE_SHUTDOWN_TIMEOUT_SECONDS });
    return { kind: "complete" };
  } catch (error) {
    return { error, kind: "failure" };
  }
};

const main = async (): Promise<number> => {
  assertAgentConfigured();
  let indexed = INITIAL_PROGRESS_COUNT;
  let failed = INITIAL_PROGRESS_COUNT;
  const progress = () => {
    console.info(`Search backfill: ${indexed} indexed, ${failed} failed.`);
  };
  for await (const {
    ownerId,
    branchId,
    sessionId,
  } of scanBoundConversations()) {
    try {
      await backfillEveSearchConversation(ownerId, branchId, sessionId);
      indexed += BACKFILL_COUNT_INCREMENT;
    } catch (error) {
      failed += BACKFILL_COUNT_INCREMENT;
      console.error(
        `Search backfill failed for conversation ${branchId}. Rerun to retry.`,
        error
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

const shutdownDatabase = async (exitStatus: number): Promise<number> => {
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
        "Search backfill database shutdown failed.",
        finalShutdownOutcome.error
      );
    }
    console.error(
      "Search backfill database shutdown timed out; forcing process exit."
    );
    await flushOutputBeforeForcedExit();
    process.exit(FAILURE_EXIT_STATUS);
  }
  deadline.cancel();
  if (firstOutcome.kind === "failure") {
    console.error(
      "Search backfill database shutdown failed.",
      firstOutcome.error
    );
    return FAILURE_EXIT_STATUS;
  }
  return exitStatus;
};
void (async (): Promise<void> => {
  let exitStatus = SUCCESS_EXIT_STATUS;
  try {
    exitStatus = await main();
  } catch (error) {
    console.error(
      "Search backfill could not start. Check the database and EVE configuration.",
      error
    );
    exitStatus = FAILURE_EXIT_STATUS;
  } finally {
    exitStatus = await shutdownDatabase(exitStatus);
  }
  process.exitCode = exitStatus;
})();
