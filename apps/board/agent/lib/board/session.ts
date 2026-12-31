import { matchesAgentProfile } from "../../../lib/board/agent-identity";
import type { RestrictedScope } from "../../../lib/board/agent-identity";
import {
  destinationSchema,
  threadId,
} from "../../../chatjs/shared/board/thread-protocol";
import { z } from "zod";

interface Identity {
  attributes: Readonly<Record<string, string | readonly string[]>>;
  authenticator: string;
  principalId: string;
  principalType: string;
}

// The default Vercel OIDC strategy also admits development and service
// callers. Only a runtime in this project and deployment environment may wake Board.
export const boardRuntime = (identity: Identity) =>
  identity.authenticator === "oidc" && identity.principalType === "runtime";

interface Session {
  parent?: unknown;
  auth: { current: Identity | null; initiator: Identity | null };
}
interface Channel {
  metadata: Readonly<Record<string, unknown>>;
}

export type BoardScope =
  | { kind: "team"; thread: string }
  | RestrictedScope
  | { kind: "invalid" };

const invalid = { kind: "invalid" } as const;

// An approval has only session auth. Where EVE supplies channel metadata,
// the profile selected by the Board router must also match that channel.
const watcherScope = (auth: Identity, channel?: Channel): BoardScope => {
  const profile = auth.attributes.chatjsBoardProfile;
  const author = auth.attributes.profile;
  const agentId = z.uuid().safeParse(auth.attributes.chatjsAgentId).data;
  if (
    agentId === undefined ||
    typeof profile !== "string" ||
    typeof auth.attributes.principal !== "string" ||
    typeof author !== "string" ||
    !author.startsWith("m-") ||
    auth.principalId !== `${auth.attributes.principal}+${author}` ||
    !threadId.safeParse(auth.attributes.thread_id).success ||
    (channel && channel.metadata.boardThread !== auth.attributes.thread_id) ||
    (channel && channel.metadata.boardProfile !== profile)
  ) {
    return invalid;
  }
  if (!matchesAgentProfile({ profile, agentId, author })) {
    return invalid;
  }
  return { kind: "agent", profile, agentId, author };
};

const hasDestination = (data: Identity["attributes"]) =>
  data.boardAgentId !== undefined ||
  data.boardWorkspace !== undefined ||
  data.boardUser !== undefined ||
  data.boardMembership !== undefined;

const workspaceScope = (
  data: Identity["attributes"],
  thread: string
): BoardScope => {
  const parsed = destinationSchema.safeParse({
    workspace: data.boardWorkspace,
    ...(data.boardAgentId !== undefined && { agentId: data.boardAgentId }),
    userId: data.boardUser,
    membershipId: data.boardMembership,
  });
  return parsed.success &&
    data.boardParticipant === undefined &&
    typeof data.boardAddress === "string" &&
    /^[a-f0-9]{64}$/u.test(data.boardAddress)
    ? { kind: "workspace", thread, destination: parsed.data }
    : invalid;
};

// The extension receives the current caller only. Full EVE session callbacks
// also check the original delivery below. An unrelated channel has no scope.
export const boardCaller = (
  auth: Identity | null,
  channel?: Channel
): BoardScope | null => {
  if (!auth) {
    return null;
  }
  if (auth.authenticator === "board-watcher") {
    return watcherScope(auth, channel);
  }
  const data = auth.attributes;
  if (auth.authenticator !== "board" && !boardRuntime(auth)) {
    return null;
  }
  if (
    boardRuntime(auth) &&
    data.boardThread === undefined &&
    data.boardParticipant === undefined &&
    !hasDestination(data)
  ) {
    return null;
  }
  const thread = threadId.safeParse(data.boardThread).data;
  if (
    thread === undefined ||
    (auth.authenticator === "board" && auth.principalType !== "service")
  ) {
    return invalid;
  }
  if (hasDestination(data)) {
    return workspaceScope(data, thread);
  }
  if (data.boardParticipant !== undefined) {
    return typeof data.boardParticipant === "string" &&
      data.boardParticipant !== ""
      ? { kind: "participant", thread, actor: data.boardParticipant }
      : invalid;
  }
  return { kind: "team", thread };
};

const sameDelivery = (current: Identity, initiator: Identity) => {
  const first = initiator.attributes;
  const data = current.attributes;
  return (
    current.principalId === initiator.principalId &&
    current.authenticator === initiator.authenticator &&
    current.principalType === initiator.principalType &&
    (first.boardThread === undefined ||
      first.boardThread === data.boardThread) &&
    first.boardParticipant === data.boardParticipant &&
    first.boardWorkspace === data.boardWorkspace &&
    first.boardAddress === data.boardAddress &&
    first.boardAgentId === data.boardAgentId
  );
};

export const boardSession = (
  { auth: { current, initiator }, parent }: Session,
  channel?: Channel
): BoardScope | null => {
  const scope = boardCaller(current, channel);
  if (!scope) {
    return boardCaller(initiator) ? invalid : null;
  }
  if (scope.kind === "invalid" || !current || !initiator) {
    return invalid;
  }
  if (parent !== undefined && parent !== null) {
    // EVE workflow children inherit the caller, not the parent's Board grant.
    // Only a verified team delivery may delegate ordinary agent work.
    return scope.kind === "team" && sameDelivery(current, initiator)
      ? null
      : invalid;
  }
  if (scope.kind === "agent") {
    // Senders may change within a task. The assigned agent may not.
    return initiator.authenticator === "board-watcher" &&
      initiator.attributes.thread_id === current.attributes.thread_id &&
      initiator.attributes.chatjsAgentId === scope.agentId &&
      initiator.attributes.chatjsBoardProfile === scope.profile
      ? scope
      : invalid;
  }
  return sameDelivery(current, initiator) ? scope : invalid;
};

export const deliveryThread = (session: Session) => {
  const scope = boardSession(session);
  return scope && "thread" in scope ? scope.thread : undefined;
};

// Only the deployment's team threads can use repository and integration credentials.
export const authenticatedBoardThread = (session: Session) => {
  const scope = boardSession(session);
  return scope?.kind === "team" ? scope.thread : undefined;
};
