import { matchesLabel } from "./labels";
import type { MessageView, ThreadSummaryView } from "@vercel/board";
import type { BoardMember } from "../../workspace/member";
import { authorName } from "../../workspace/member";
import { bindMemberHandles, readableMentions } from "../../workspace/mentions";
import type { BoardClient, Filters } from "./transport";

export const searchText = (text: string | undefined, members: BoardMember[]) =>
  text?.includes("@") === true ? bindMemberHandles(text, members) : text;

// The search slot consumes display text. Keep the SDK cache and actor IDs intact.
export const searchReaders = (board: BoardClient, members: BoardMember[]) => {
  const display = (message: MessageView) => {
    const name = authorName(message, members, board.authorLabels);
    return {
      ...message,
      text: readableMentions(message.text, members),
      author: message.author ? { ...message.author, name } : null,
      by: message.author ? message.by : { ...message.by, profile: name },
    };
  };
  const loadThreads: BoardClient["threads"] = async (filters, signal) => {
    const page = await board.threads(
      { ...filters, text: searchText(filters.text, members) },
      signal
    );
    return {
      ...page,
      threads: page.threads.map((summary) => ({
        ...summary,
        message: display(summary.message),
        last: summary.last && display(summary.last),
      })),
    };
  };
  // A thread search may only return the root and newest reply. Resolve older
  // matches on demand. Never infer a reply target from a root-only result.
  const findReply = async (
    { message, replies, last }: ThreadSummaryView,
    filters: Filters,
    signal: AbortSignal
  ) => {
    const matches = (post: MessageView) =>
      !post.deleted &&
      (filters.text === undefined ||
        readableMentions(post.text, members)
          .toLowerCase()
          .includes(filters.text.toLowerCase())) &&
      (filters.from === undefined || post.by.actor === filters.from) &&
      (filters.label === undefined ||
        matchesLabel(filters.label, post.labels, message.labels));
    if (!replies || matches(message)) {
      return null;
    }
    if (last && matches(last)) {
      return display(last);
    }
    const detail = await board.thread(message.id, signal);
    const reply = detail.replies.findLast(matches);
    return reply ? display(reply) : null;
  };
  return { loadThreads, findReply };
};

export type BoardSearchReaders = ReturnType<typeof searchReaders>;
