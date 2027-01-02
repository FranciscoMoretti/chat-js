import { ClientError } from "eve/client";
import { z } from "zod";
import type { ClientSession, SessionStreamEvent } from "eve/client";
import { AdmissionError } from "./admission-diagnostics";

const STREAM_READ_TIMEOUT_MS = 15_000;

const missingSession = z.strictObject({
  ok: z.literal(false),
  error: z.literal("Session not found."),
});
export class MissingUsageHistoryError extends AdmissionError {
  override name = "MissingUsageHistoryError";
}

const isMissingSession = (error: unknown): boolean => {
  if (
    !(error instanceof ClientError) ||
    error.status !== 404 ||
    error.code !== "http_error"
  ) {
    return false;
  }
  try {
    return missingSession.safeParse(JSON.parse(error.body)).success;
  } catch {
    return false;
  }
};

/** Read a fresh EVE session handle. The cursor counts durable lines, each of
 * which can contain several events. Read one line of overlap to distinguish
 * an unchanged stream from one truncated before the saved cursor. */
export const readUsageStream = async (
  session: ClientSession,
  {
    cursor,
    replayUnpriced,
    kind,
  }: {
    readonly cursor: number;
    readonly replayUnpriced: boolean;
    readonly kind: "root" | "child";
  },
  ingest: (event: SessionStreamEvent) => Promise<void>
): Promise<number> => {
  const signal = AbortSignal.timeout(STREAM_READ_TIMEOUT_MS);
  const startIndex = replayUnpriced ? 0 : Math.max(0, cursor - 1);
  let received = false;
  let stage = "usage_stream";
  try {
    for await (const event of session.stream({
      follow: false,
      // Bound retries on historical reads so a persistent 404 survives the deadline.
      reconnect: { maxAttempts: 2 },
      signal,
      startIndex,
    })) {
      received = true;
      if (!replayUnpriced && cursor > 0 && event.meta.position.line < cursor) {
        continue;
      }
      stage = "ingest_usage";
      await ingest(event);
      stage = "usage_stream";
    }
    // EVE can stop iteration quietly on cancellation. A partial read is not a receipt.
    signal.throwIfAborted();
  } catch (error) {
    const context = { stage, sessionId: session.id, cursor };
    if (
      kind === "root" &&
      cursor > 0 &&
      !received &&
      !replayUnpriced &&
      !signal.aborted &&
      isMissingSession(error)
    ) {
      throw new MissingUsageHistoryError(context, error);
    }
    throw new AdmissionError(context, error);
  }
  const { streamIndex } = session.state;
  if (streamIndex < cursor) {
    throw new AdmissionError(
      {
        stage: kind === "child" ? "child_stream_rewound" : "stream_rewound",
        sessionId: session.id,
        cursor,
      },
      kind === "child"
        ? "Eve child stream is shorter than its durable billing cursor."
        : "Eve stream is shorter than its durable billing cursor."
    );
  }
  return streamIndex;
};
