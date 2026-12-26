import { z } from "zod";

const threadId = z.string().regex(/^(?:[1-9]\d*|msg_[a-zA-Z0-9_-]+)$/u);

const destination = z.object({
  workspace: z.uuid(),
  userId: z.string().min(1),
  membershipId: z.string().min(1),
});
export const wakeContext = z.object({
  board: z.object({
    thread: threadId,
    destination: destination.optional(),
    directMention: z.boolean().optional(),
  }),
});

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

export const deliveryThread = (session: {
  parent?: unknown;
  auth: { current: Identity | null; initiator: Identity | null };
}): string | undefined => {
  const { current, initiator } = session.auth;
  if (
    (session.parent !== undefined && session.parent !== null) ||
    !current ||
    !initiator ||
    current.principalId !== initiator.principalId ||
    current.authenticator !== initiator.authenticator ||
    current.principalType !== initiator.principalType
  ) {
    return undefined;
  }
  const local =
    current.authenticator === "board" && current.principalType === "service";
  const thread = threadId.safeParse(current.attributes.boardThread).data;
  if (
    (local || boardRuntime(current)) &&
    thread !== undefined &&
    (initiator.attributes.boardThread === undefined ||
      initiator.attributes.boardThread === thread)
  ) {
    return thread;
  }
  return undefined;
};

type BoardSession = Parameters<typeof deliveryThread>[0];
export const privateDestination = (session: BoardSession) => {
  const data = session.auth.current?.attributes;
  if (data?.boardWorkspace === undefined) {
    if (session.auth.initiator?.attributes.boardWorkspace !== undefined) {
      throw new Error("Missing workspace identity.");
    }
    return null;
  }
  if (deliveryThread(session) === undefined) {
    throw new Error("Invalid Board delivery.");
  }
  const first = session.auth.initiator?.attributes;
  if (
    first?.boardWorkspace !== undefined &&
    (first.boardWorkspace !== data.boardWorkspace ||
      first.boardUser !== data.boardUser ||
      first.boardMembership !== data.boardMembership)
  ) {
    throw new Error("Workspace identity changed.");
  }
  return destination.parse({
    workspace: data.boardWorkspace,
    userId: data.boardUser,
    membershipId: data.boardMembership,
  });
};

// Only the original, explicitly configured deployment Board can exercise
// repository, sandbox, integration and unrestricted Board tooling.
export const authenticatedBoardThread = (session: BoardSession) =>
  session.auth.current?.attributes.boardWorkspace === undefined &&
  session.auth.initiator?.attributes.boardWorkspace === undefined
    ? deliveryThread(session)
    : undefined;
