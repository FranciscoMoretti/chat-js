import type { QueryClient } from "@tanstack/react-query";
import type { MessageView, ThreadView } from "@vercel/board";
import { compareMessages } from "./channel-page";

const newest = (current: MessageView, incoming: MessageView) =>
  current.version >= incoming.version ? current : incoming;

// A reply may be delivered by both the HTTP response and the live feed.
const mergeThread = (thread: ThreadView, message: MessageView): ThreadView => {
  if (thread.message.id === message.id) {
    return { ...thread, message: newest(thread.message, message) };
  }
  if (thread.message.id !== message.re) {
    return thread;
  }
  const replies = [...thread.replies];
  const index = replies.findIndex((item) => item.id === message.id);
  if (index === -1) {
    replies.push(message);
    replies.sort(compareMessages);
  } else {
    replies[index] = newest(replies[index], message);
  }
  return { ...thread, replies };
};

// A cached thread may predate the channel page. Only Board knows the full
// reply count, latest activity and pagination boundaries for that page.
export const reconcileMessage = (cache: QueryClient, message: MessageView) => {
  const key = ["board", "thread", message.re ?? message.id];
  const known = cache.getQueryData<ThreadView>(key);
  if (!known || cache.getQueryState(key)?.fetchStatus !== "idle") {
    return false;
  }
  cache.setQueryData(key, mergeThread(known, message));
  return true;
};
