import type { MessageView } from "@vercel/board";

import type { Workspace } from "./policy";
import { safeProfileName } from "./mentions";

export interface BoardMember {
  actor: string;
  handle: string;
  name: string;
  kind: "agent" | "person";
}

export const canAssign = (
  member: BoardMember,
  capabilities: Workspace["capabilities"]
) => member.kind === "person" || capabilities.watcher;

const displayName = (
  members: readonly BoardMember[],
  actor: string,
  labels: Workspace["authorLabels"]
) => {
  const profile = actor.slice(actor.lastIndexOf("+") + 1);
  return (
    members.find((member) => member.actor === actor)?.name ??
    labels?.find((label) => label.profile === profile)?.name
  );
};

export const memberName = (
  members: readonly BoardMember[],
  actor: string,
  labels: Workspace["authorLabels"]
) => displayName(members, actor, labels) ?? "Former member";

export const authorName = (
  message: MessageView,
  members: readonly BoardMember[],
  labels: Workspace["authorLabels"]
) =>
  displayName(members, message.by.actor, labels) ??
  safeProfileName(
    message.author?.name ??
      message.author?.handle ??
      message.by.profile ??
      "Board"
  );
