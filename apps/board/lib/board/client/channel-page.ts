import type {
  MessageView,
  ThreadsPage,
  ThreadSummaryView,
} from "@vercel/board";

export const channelPageSize = 40;

export interface ChannelCursor {
  before: string | null;
  pending: ThreadSummaryView[];
  unreadThrough: number;
}

// The pinned SQLite and Postgres backends expose the append index as a
// decimal message ID. Their clocks can disagree with append order. Managed
// Board pages by activity time and uses opaque msg_ IDs.
const logIndex = ({ id }: MessageView) =>
  /^\d{1,15}$/u.test(id) ? Number(id) : undefined;
const position = (message: MessageView) =>
  logIndex(message) ?? Date.parse(message.createdAt);

export const compareMessages = (a: MessageView, b: MessageView) =>
  position(a) - position(b) || a.id.localeCompare(b.id, "en");

const unreadBound = (activity: MessageView) => {
  const index = logIndex(activity);
  // Log positions are unique. Managed pages can split a timestamp tie.
  return index === undefined ? Date.parse(activity.createdAt) : index - 1;
};

// Board pages by last activity. A root on an unread page cannot be newer
// than the oldest activity we've read. Keep displaced roots for later pages.
export const channelPage = async (
  read: (before?: string) => Promise<ThreadsPage>,
  cursor: ChannelCursor | null
) => {
  let before = cursor?.before;
  let unreadThrough = cursor?.unreadThrough ?? Infinity;
  const pending = new Map(
    cursor?.pending.map((thread) => [thread.message.id, thread])
  );
  while (before !== null) {
    const cutoff = unreadThrough;
    const ready = [...pending.values()].filter(
      ({ message }) => position(message) > cutoff
    );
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
      unreadThrough = unreadBound(first.last ?? first.message);
    }
    for (const thread of page.threads) {
      pending.set(thread.message.id, thread);
    }
  }

  const ordered = [...pending.values()].toSorted((a, b) =>
    compareMessages(a.message, b.message)
  );
  const threads = ordered.splice(-channelPageSize);
  return {
    threads,
    older:
      before === null && ordered.length === 0
        ? null
        : { before, pending: ordered, unreadThrough },
  };
};
