import { z } from "zod";

export const wakeContext = z.object({
  board: z.object({
    thread: z.string().min(1),
    directMention: z.boolean().optional(),
  }),
});

type Auth =
  | { attributes: Readonly<Record<string, string | readonly string[]>> }
  | null
  | undefined;

/** The thread a session works on, or null for one the board didn't start. */
export const threadOf = (session: {
  auth: { current: Auth; initiator: Auth };
}): string | null => {
  for (const auth of [session.auth.current, session.auth.initiator]) {
    const thread = auth?.attributes.boardThread;
    if (typeof thread === "string" && thread) {
      return thread;
    }
  }
  return null;
};

interface Identity {
  attributes: Readonly<Record<string, string | readonly string[]>>;
  authenticator: string;
  principalId: string;
  principalType: string;
}

export const authenticatedBoardThread = (session: {
  parent?: unknown;
  auth: { current: Identity | null; initiator: Identity | null };
}): string | undefined => {
  const { current, initiator } = session.auth;
  if (
    Boolean(session.parent) ||
    !current ||
    !initiator ||
    current.principalId !== initiator.principalId ||
    current.authenticator !== initiator.authenticator ||
    current.principalType !== initiator.principalType
  ) {
    return undefined;
  }
  const local =
    current.authenticator === "factory-board" &&
    current.principalType === "service";
  const hosted =
    current.authenticator === "oidc" && current.principalType === "runtime";
  const thread = current.attributes.boardThread;
  if (
    (local || hosted) &&
    typeof thread === "string" &&
    thread &&
    (initiator.attributes.boardThread === undefined ||
      initiator.attributes.boardThread === thread)
  ) {
    return thread;
  }
  return undefined;
};
