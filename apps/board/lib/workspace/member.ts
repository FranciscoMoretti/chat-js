import type { MessageView } from "@vercel/board";

import type { Workspace } from "./policy";
import { safeProfileName } from "./mentions";
import { parseDirectAgentProfile } from "./direct";

export interface BoardMember {
  actor: string;
  handle: string;
  name: string;
  kind: "agent" | "person";
  available?: boolean;
  direct?: string;
}

export const canAssign = (
  member: BoardMember,
  capabilities: Workspace["capabilities"]
) =>
  member.available !== false &&
  (member.kind === "person" || capabilities.watcher);

const displayName = (
  members: readonly BoardMember[],
  actor: string,
  labels: Workspace["authorLabels"]
) => {
  const separator = actor.lastIndexOf("+");
  const profile = actor.slice(separator + 1);
  const direct = parseDirectAgentProfile(profile);
  const matches = members.filter((member) =>
    direct
      ? member.actor.startsWith(`${actor.slice(0, separator)}+agent-`) &&
        member.actor.endsWith(direct.agentKey)
      : member.actor === actor
  );
  return (
    (matches.length === 1 ? matches[0]?.name : undefined) ??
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
