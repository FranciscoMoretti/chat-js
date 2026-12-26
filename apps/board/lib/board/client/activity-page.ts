import type { ThreadSummaryView } from "@vercel/board";
import type { BoardClient, Filters } from "./transport";
import { UnsupportedReadError } from "./transport";

interface Stream {
  path: string;
  before?: string | null;
  entries: ThreadSummaryView[];
}
export type ActivityCursor = string | Stream[] | null;
const size = 40;
const time = ({ message, last }: ThreadSummaryView) =>
  Date.parse((last ?? message).createdAt);

// Managed Board exposes per-channel cursors for unfiltered reads. Keep the
// unused part of each page so a busy channel cannot displace a quieter one.
const mergeChannels = async (
  streams: Stream[],
  read: BoardClient["threads"],
  filters: Filters,
  signal: AbortSignal
) => {
  const pending = streams.map((stream) => ({
    ...stream,
    entries: [...stream.entries],
  }));
  const fill = async (stream: Stream) => {
    while (!stream.entries.length && stream.before !== null) {
      // A sparse page can have a cursor without results.
      // oxlint-disable-next-line eslint/no-await-in-loop
      const page = await read(
        { ...filters, channel: stream.path, before: stream.before, limit: 10 },
        signal
      );
      if (page.older !== undefined && page.older === stream.before) {
        throw new Error("Repeated activity page.");
      }
      stream.before = page.older ?? null;
      stream.entries = [...page.threads];
    }
  };
  const queue = pending.values();
  const drain = async () => {
    for (const stream of queue) {
      // Bound concurrent reads even in large workspaces.
      // oxlint-disable-next-line eslint/no-await-in-loop
      await fill(stream);
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, pending.length) }, drain));
  const threads: ThreadSummaryView[] = [];
  while (threads.length < size) {
    let winner: Stream | undefined;
    let newest = -Infinity;
    for (const stream of pending) {
      const head = stream.entries.at(-1);
      if (head && time(head) > newest) {
        winner = stream;
        newest = time(head);
      }
    }
    const entry = winner?.entries.pop();
    if (!winner || !entry) {
      break;
    }
    threads.unshift(entry);
    if (threads.length < size) {
      // The next winner depends on the next entry in this stream.
      // oxlint-disable-next-line eslint/no-await-in-loop
      await fill(winner);
    }
  }
  const rest = pending.filter((s) => s.entries.length > 0 || s.before !== null);
  return { threads, older: rest.length ? rest : null };
};

export const activityPage = async (
  board: Pick<BoardClient, "threads">,
  channels: readonly string[],
  filters: Filters,
  prefix: string,
  cursor: ActivityCursor,
  signal: AbortSignal
) => {
  if (Array.isArray(cursor)) {
    return await mergeChannels(cursor, board.threads, filters, signal);
  }
  try {
    return await board.threads(
      {
        ...filters,
        channel: filters.channel ?? prefix,
        before: cursor ?? undefined,
        limit: size,
      },
      signal
    );
  } catch (error) {
    if (
      !(error instanceof UnsupportedReadError) ||
      filters.channel !== undefined ||
      cursor !== null ||
      filters.from !== undefined
    ) {
      throw error;
    }
    return await mergeChannels(
      channels.map((path) => ({ path, entries: [] })),
      board.threads,
      filters,
      signal
    );
  }
};
