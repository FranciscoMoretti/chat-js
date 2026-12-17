import { z } from "zod";

const threadId = z.string().regex(/^[1-9]\d*$/u);

export const wakeContext = z.object({
  board: z.object({ thread: threadId, directMention: z.boolean().optional() }),
});

type Identity = {
  attributes: Readonly<Record<string, string | readonly string[]>>;
  authenticator: string;
  principalId: string;
  principalType: string;
};

// The default Vercel OIDC strategy also admits development and service
// callers. Only a runtime in this project and deployment environment may wake Board.
export const boardRuntime = (identity: Identity) =>
  identity.authenticator === "oidc" && identity.principalType === "runtime";

export function authenticatedBoardThread(session: {
  parent?: unknown;
  auth: { current: Identity | null; initiator: Identity | null };
}): string | undefined {
  const { current, initiator } = session.auth;
  if (
    session.parent ||
    !current ||
    !initiator ||
    current.principalId !== initiator.principalId ||
    current.authenticator !== initiator.authenticator ||
    current.principalType !== initiator.principalType
  ) {
    return;
  }
  const local =
    current.authenticator === "factory-board" &&
    current.principalType === "service";
  const thread = threadId.safeParse(current.attributes.boardThread).data;
  if (
    (local || boardRuntime(current)) &&
    thread &&
    (initiator.attributes.boardThread === undefined ||
      initiator.attributes.boardThread === thread)
  ) {
    return thread;
  }
}
