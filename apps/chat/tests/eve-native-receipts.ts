import type { SessionStreamEvent } from "eve/client";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";

const attempt = z.object({
  sessionId: z.string(),
  state: z.enum(["pending", "returned"]),
});

interface Group {
  sessionId: string;
  turnId: string;
  ledger: string[];
  native: string[];
  pending: number;
}

const COST_SCALE = 12;

const compareAmounts = (record: Group) => ({
  ...record,
  sameAmounts: isDeepStrictEqual(
    record.native.toSorted(),
    record.ledger.toSorted()
  ),
  incomplete:
    record.pending > 0 ||
    record.ledger.includes("unpriced") ||
    record.native.includes("unpriced"),
});

const alreadyCompared = (
  seen: Map<string, SessionStreamEvent>,
  sessionId: string,
  event: SessionStreamEvent
): boolean => {
  const { line, index } = event.meta.position;
  const key = JSON.stringify([sessionId, line, index]);
  const prior = seen.get(key);
  if (!prior) {
    seen.set(key, event);
    return false;
  }
  if (!isDeepStrictEqual(prior, event)) {
    throw new Error("Conflicting receipt at the same EVE position.");
  }
  return true;
};

const recordedTurn = (
  event: Extract<SessionStreamEvent, { type: "usage.recorded" }>,
  summaries: ReadonlySet<string>,
  rootTurnId?: string
) => {
  const { kind, owner } = event.data;
  if (kind !== "model" || !owner || !("runId" in owner)) {
    return null;
  }
  return (
    rootTurnId ??
    (summaries.has(owner.runId) ? "chatjs:maintenance" : event.scope?.turnId)
  );
};

// Compare a single owned root and its verified descendants. Only the caller
// can supply the child-to-root attribution. The events cannot grant access.
export const compareModelReceipts = (
  streams: readonly {
    sessionId: string;
    rootTurnId?: string;
    events: readonly SessionStreamEvent[];
  }[],
  rows: readonly {
    turnId: string;
    modelAttempt: unknown;
    costUsd: string | null;
  }[]
) => {
  const groups = new Map<string, Group>();
  const group = (sessionId: string, turnId: string) => {
    const key = JSON.stringify([sessionId, turnId]);
    const record = groups.get(key) ?? {
      sessionId,
      turnId,
      ledger: [],
      native: [],
      pending: 0,
    };
    groups.set(key, record);
    return record;
  };
  for (const row of rows) {
    if (row.modelAttempt === null) {
      continue;
    }
    const { sessionId, state } = attempt.parse(row.modelAttempt);
    const record = group(sessionId, row.turnId);
    if (state === "pending") {
      record.pending += 1;
    } else {
      record.ledger.push(row.costUsd ?? "unpriced");
    }
  }

  const seen = new Map<string, SessionStreamEvent>();
  let delegated = 0;
  let unattributed = 0;
  for (const { sessionId, rootTurnId, events } of streams) {
    const summaries = new Set<string>();
    for (const event of events) {
      if (event.type === "model.requested" && "changeId" in event.data.owner) {
        summaries.add(event.data.runId);
      }
      if (event.type !== "usage.recorded") {
        continue;
      }
      if (alreadyCompared(seen, sessionId, event)) {
        continue;
      }
      const { owner, usage } = event.data;
      if (owner && "callId" in owner) {
        // A parent's rollup overlaps the child's own model stream.
        delegated += 1;
        continue;
      }
      const turnId = recordedTurn(event, summaries, rootTurnId);
      if (typeof turnId !== "string" || turnId === "") {
        unattributed += 1;
        continue;
      }
      group(sessionId, turnId).native.push(
        usage.costUsd?.toFixed(COST_SCALE) ?? "unpriced"
      );
    }
  }

  // Compare a multiset of amounts, never a floating-point sum. An equal
  // subtotal cannot establish coverage of missing prices or pending attempts.
  const comparisons = [...groups.values()].map(compareAmounts);
  return { comparisons, delegated, unattributed };
};
