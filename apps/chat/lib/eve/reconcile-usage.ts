import { AdmissionError } from "./admission-diagnostics";
import { reconcileEveSubagentUsage } from "./reconcile-subagent-usage";
import { requireEveDeletionLifecycle } from "./deletion-lifecycle";
import { retireEveSessionForDeletion } from "./retire-session";
import { Client } from "eve/client";
import { listEveSubagents } from "@/lib/db/eve-subagents";
import {
  advanceEveUsageCursor,
  getEveUsageCursor,
  withUsageReconciliation,
} from "@/lib/db/eve-billing";
import type { SessionStreamEvent } from "eve/client";
import { assertAgentConfigured } from "./readiness";
import { getEveConnectionOptions } from "./connection-options";
import { MissingUsageHistoryError, readUsageStream } from "./usage-stream";
import { recordEveConversationActivity } from "../db/owned-chats";
import { ingestEveUsage } from "./usage";
import { listEveUsageBindings } from "@/lib/db/eve-usage-bindings";
import { recoverEveCreations } from "./recover-creations";
import {
  reportEveAccountingIssue,
  tryEveAccountingWrite,
} from "./accounting-log";

const MAX_CONCURRENT_USAGE_READS = 4;

/**
 * Repair missed usage/activity hooks from Eve's authoritative stream.
 * @param {string} ownerId - Owner whose root and descendant usage will be ingested.
 * @param {string} sessionId - Root session whose cursor advances only after reconciliation succeeds.
 * @param {boolean} replayUnpriced - Replay the root and descendants from the beginning to retry pricing. */
const reconcileEveUsage = async (
  ownerId: string,
  sessionId: string,
  replayUnpriced = false
): Promise<void> => {
  assertAgentConfigured();
  const cursor = await getEveUsageCursor(ownerId, sessionId);
  const client = new Client(getEveConnectionOptions(ownerId));
  const session = client.sessions.attach(sessionId);
  let unresolved = false;
  let latestActivity: SessionStreamEvent | undefined;
  const streamIndex = await readUsageStream(
    session,
    { cursor, replayUnpriced, kind: "root" },
    async (event) => {
      if (event.type === "delivery.consumed" || event.type === "turn.settled") {
        latestActivity = event;
      }
      if (!(await ingestEveUsage(ownerId, sessionId, event))) {
        unresolved = true;
      }
    }
  );
  if (!(await reconcileEveSubagentUsage(ownerId, sessionId, replayUnpriced))) {
    unresolved = true;
  }
  if (latestActivity) {
    await recordEveConversationActivity(
      ownerId,
      sessionId,
      new Date(latestActivity.meta.at)
    );
  }
  if (unresolved) {
    // Keep replay available for missing tool receipts without blocking admission.
    return;
  }
  if (streamIndex > cursor) {
    await tryEveAccountingWrite({ ownerId, sessionId }, "cursor", async () => {
      await advanceEveUsageCursor(ownerId, sessionId, streamIndex);
    });
  }
};

const reconcileOwnerStreams = async (
  ownerId: string,
  sweepDue: boolean,
  unpricedSessions: Readonly<ReadonlySet<string>>,
  sessionId?: string,
  sourceBranchId?: string
): Promise<void> => {
  // A cooldown limits history reads, never ownership or retirement checks.
  const ownerBindings = await listEveUsageBindings(ownerId, sweepDue);
  const invalid = ownerBindings.find(
    (row) =>
      (row.state !== "bound" && row.state !== "deleting") ||
      typeof row.sessionId !== "string" ||
      row.sessionId === ""
  );
  if (invalid) {
    throw new AdmissionError(
      {
        stage: "unresolved_binding",
        branchId: invalid.id,
        state: invalid.state,
      },
      "Resolve uncertain session creation before starting more work."
    );
  }
  assertAgentConfigured();
  const deletingSessions = new Set(
    ownerBindings.flatMap((row) =>
      row.state === "deleting" && typeof row.sessionId === "string"
        ? [row.sessionId]
        : []
    )
  );
  if (deletingSessions.size > 0) {
    // Reuse durable settlement receipts: partial cleanup may already have erased
    // native streams. Never skip deleting usage merely because access is revoked.
    await requireEveDeletionLifecycle(ownerId).retire(
      [...deletingSessions],
      async (id) => {
        await retireEveSessionForDeletion(ownerId, id);
      }
    );
  }
  if (!sweepDue) {
    if (
      typeof sessionId === "string" &&
      sessionId !== "" &&
      !unpricedSessions.has(sessionId)
    ) {
      await reconcileEveUsage(ownerId, sessionId);
    }
    return;
  }
  const bindings = ownerBindings.filter((row) => row.state === "bound");
  const ownerChildren = await listEveSubagents(ownerId);
  for (const child of ownerChildren) {
    if (typeof child.rootSessionId !== "string" || child.rootSessionId === "") {
      throw new AdmissionError(
        { stage: "missing_root", sessionId: child.sessionId },
        "Native child has no owned root session."
      );
    }
  }
  // A missing historical root can be retried at its unchanged checkpoint.
  // Require a successful peer read to distinguish this from a worker-wide outage.
  let missing: MissingUsageHistoryError | undefined;
  let healthy = false;
  const rootsWithChildren = new Set(
    ownerChildren.map((child) => child.rootSessionId)
  );
  const pending = bindings.values();
  let failure:
    | {
        cause: unknown;
      }
    | undefined;
  // A slow stream occupies only its own slot. On failure, drain existing reads
  // before returning so a retry cannot overlap billing work left by this call.
  const worker = async (): Promise<void> => {
    while (!failure) {
      const next = pending.next();
      if (next.done === true) {
        return;
      }
      try {
        if (
          typeof next.value.sessionId === "string" &&
          next.value.sessionId !== ""
        ) {
          // oxlint-disable-next-line eslint/no-await-in-loop -- Discover and settle descendants before their durable cursor advances; each of four workers must finish its read and observe shared failure before scheduling another.
          await reconcileEveUsage(
            ownerId,
            next.value.sessionId,
            unpricedSessions.has(next.value.sessionId)
          );
          healthy = true;
        }
      } catch (error) {
        const id = next.value.sessionId;
        if (
          error instanceof MissingUsageHistoryError &&
          typeof id === "string" &&
          error.context.sessionId === id &&
          id !== sessionId &&
          (sourceBranchId === undefined || next.value.id !== sourceBranchId) &&
          !rootsWithChildren.has(id)
        ) {
          reportEveAccountingIssue(
            { ownerId, sessionId: id },
            "missing-history",
            error
          );
          missing ??= error;
          continue;
        }
        failure ??= {
          cause:
            error instanceof AdmissionError
              ? new AdmissionError(
                  { ...error.context, branchId: next.value.id },
                  error.cause
                )
              : new AdmissionError(
                  {
                    stage: "usage_read",
                    branchId: next.value.id,
                    sessionId: next.value.sessionId ?? undefined,
                  },
                  error
                ),
        };
      }
    }
  };
  await Promise.all(
    Array.from(
      { length: Math.min(MAX_CONCURRENT_USAGE_READS, bindings.length) },
      worker
    )
  );
  if (failure) {
    throw failure.cause;
  }
  if (!healthy && missing) {
    throw missing;
  }
};

const reconcileEveOwnerUsage = async (
  ownerId: string,
  sessionId?: string,
  sourceBranchId?: string
): Promise<void> => {
  await recoverEveCreations(ownerId);
  // Hooks record normal usage. Check the active stream on every send and
  // sweep all owner sessions periodically to recover missed receipts.
  await withUsageReconciliation(ownerId, async (sweepDue, unpricedSessions) => {
    await reconcileOwnerStreams(
      ownerId,
      sweepDue,
      unpricedSessions,
      sessionId,
      sourceBranchId
    );
  });
};

export { reconcileEveOwnerUsage, reconcileEveUsage };
