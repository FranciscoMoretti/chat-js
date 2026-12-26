import { queryOptions, skipToken } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import type { Me, MessageView } from "@vercel/board";
import type { BoardClient, MessageInput } from "./transport";
import { reconcileMessage } from "./reconcile";
import { readableMentions } from "../../workspace/mentions";

export interface Pending {
  channel: string;
  thread?: string;
  input: MessageInput;
  error?: string;
  echoed?: boolean;
  sent?: boolean;
}
export const outboxKey = (channel: string, thread?: string) => [
  "outbox",
  channel,
  thread,
];
// Failed drafts belong to this workspace's QueryClient, including while the
// user is looking at another thread. Only delivery or Discard removes them.
export const pendingPosts = (channel: string, thread?: string) =>
  queryOptions<Pending[]>({
    queryKey: outboxKey(channel, thread),
    queryFn: skipToken,
    staleTime: Infinity,
    gcTime: Infinity,
  });

export const discard = (cache: QueryClient, post: Pending) => {
  cache.setQueryData<Pending[]>(outboxKey(post.channel, post.thread), (rows) =>
    rows?.filter((row) => row.input.id !== post.input.id)
  );
};

// The SDK feed omits the client post ID. A matching reply can hide duplicate
// text while we wait, but only its own HTTP response can settle a send.
export const markEcho = (cache: QueryClient, message: MessageView) => {
  if (
    message.re === null ||
    message.by.actor !== cache.getQueryData<Me>(["board", "me"])?.actor ||
    message.attachments.length ||
    message.task ||
    message.schedule
  ) {
    return;
  }
  const rows = cache.getQueryData<Pending[]>(
    outboxKey(message.channel, message.re)
  );
  if (rows === undefined || rows.length === 0) {
    return;
  }
  const members =
    cache.getQueryData<Awaited<ReturnType<BoardClient["members"]>>>([
      "board",
      "members",
    ]) ?? [];
  const text = readableMentions(message.text, members);
  const landed = rows.find(
    (row) =>
      row.error === undefined &&
      readableMentions(row.input.text, members) === text
  );
  if (landed && landed.echoed !== true) {
    cache.setQueryData(
      outboxKey(message.channel, message.re),
      rows.map((row) => (row === landed ? { ...row, echoed: true } : row))
    );
  }
};

export const sendText = async (
  cache: QueryClient,
  board: BoardClient,
  post: Pending
) => {
  const { channel, thread, input } = post;
  const target = outboxKey(channel, thread);
  let sent = post.sent === true;
  cache.setQueryData<Pending[]>(target, (rows = []) => [
    ...rows.filter((row) => row.input.id !== input.id),
    { channel, thread, input, sent },
  ]);
  try {
    let merged = false;
    if (!sent) {
      const { message } = await board.post(
        thread === undefined ? { channel } : { re: thread },
        input
      );
      sent = true;
      merged = reconcileMessage(cache, message);
    }
    if (thread === undefined || !merged) {
      // A root and its ordering come from the server, including filtered pages.
      const key =
        thread === undefined
          ? ["board", "channel", channel]
          : ["board", "thread", thread];
      await cache.invalidateQueries({ queryKey: key }, { throwOnError: true });
    }
    discard(cache, post);
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : "Message could not be sent.";
    cache.setQueryData<Pending[]>(target, (rows) =>
      rows?.map((row) =>
        row.input.id === input.id
          ? { channel, thread, input, error: detail, ...(sent && { sent }) }
          : row
      )
    );
  }
};
