import type { ComponentProps } from "react";
import type { BoardChannelActions } from "@/components/board-slots";

export type ChannelProps = ComponentProps<typeof BoardChannelActions>;
const supportedImage = /^image\/(?:avif|gif|jpeg|png|webp)$/u;

// The summary already includes the last reply. Only read a full thread
// when other replies could contain files. Keep each page bounded.
export const channelImages = async (
  {
    channel,
    loadThreads,
    loadThread,
  }: Pick<ChannelProps, "channel" | "loadThreads" | "loadThread">,
  signal: AbortSignal,
  before?: string
) => {
  const page = await loadThreads({ channel, before, limit: 12 }, signal);
  if (before !== undefined && page.older === before) {
    throw new Error("Board returned a repeated thread page.");
  }
  const rows = await Promise.all(
    page.threads.toReversed().map(async ({ message, replies, last }) => {
      if (message.deleted || message.channel !== channel) {
        return [];
      }
      let entries = last ? [last, message] : [message];
      if (replies > 1 || (replies === 1 && !last)) {
        const thread = await loadThread(message.id, signal);
        if (
          thread.message.id !== message.id ||
          thread.message.channel !== channel ||
          thread.message.deleted
        ) {
          return [];
        }
        entries = [...thread.replies.toReversed(), thread.message];
      }
      return entries.flatMap((entry) => {
        if (
          entry.deleted ||
          entry.channel !== channel ||
          (entry.id !== message.id && entry.re !== message.id)
        ) {
          return [];
        }
        return entry.attachments
          .filter((file) => supportedImage.test(file.type))
          .map((file) => ({ file, root: message }));
      });
    })
  );
  return { images: rows.flat(), older: page.older };
};
