import type { ThreadsPage, ThreadSummaryView } from "@vercel/board";

export const channelPageSize = 40;

export interface ChannelCursor {
  before: string | null;
  pending: ThreadSummaryView[];
  oldestActivity: number;
}

const postedAt = ({ message }: ThreadSummaryView) =>
  Date.parse(message.createdAt);

// Only break exact timestamp ties. Numeric collation preserves local log
// positions and gives opaque IDs a stable order across edits and replies.
const tieOrder = new Intl.Collator("en", { numeric: true });

// Board pages by last activity. A root on an unread page cannot be newer
// than the oldest activity we've read. Keep displaced roots for later pages.
export const channelPage = async (
  read: (before?: string) => Promise<ThreadsPage>,
  cursor: ChannelCursor | null
) => {
  let before = cursor?.before;
  let oldestActivity = cursor?.oldestActivity ?? Infinity;
  const pending = new Map(
    cursor?.pending.map((thread) => [thread.message.id, thread])
  );
  while (before !== null) {
    const cutoff = oldestActivity;
    const ready = [...pending.values()].filter((thread) => {
      const time = postedAt(thread);
      // A reply can pull a tied root ahead of others still on the next page.
      return time > cutoff || (time === cutoff && thread.last === null);
    });
    if (before !== undefined && ready.length >= channelPageSize) {
      break;
    }

    // The next page depends on this response's opaque activity cursor.
    // oxlint-disable-next-line eslint/no-await-in-loop
    const page = await read(before);
    if (page.older !== undefined && page.older === before) {
      throw new Error("Board returned a repeated thread page.");
    }
    before = page.older ?? null;
    const first = page.threads.at(0);
    if (first !== undefined) {
      oldestActivity = Date.parse((first.last ?? first.message).createdAt);
    }
    for (const thread of page.threads) {
      pending.set(thread.message.id, thread);
    }
  }

  const ordered = [...pending.values()].toSorted(
    (a, b) =>
      postedAt(a) - postedAt(b) || tieOrder.compare(a.message.id, b.message.id)
  );
  const threads = ordered.splice(-channelPageSize);
  return {
    threads,
    older:
      before === null && ordered.length === 0
        ? null
        : { before, pending: ordered, oldestActivity },
  };
};
