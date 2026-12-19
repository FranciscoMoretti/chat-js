import type { MessageView } from "@vercel/board";

export interface BoardMember {
  actor: string;
  handle: string;
  name: string;
  kind: "agent" | "person";
}

export const authorName = (
  message: MessageView,
  members: readonly BoardMember[]
) =>
  members.find(({ actor }) => actor === message.by.actor)?.name ??
  message.author?.name ??
  message.author?.handle ??
  message.by.profile ??
  "Board";
