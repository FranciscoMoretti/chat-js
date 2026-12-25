import type { HookContext } from "eve/hooks";

interface SessionIdentity {
  readonly auth: {
    readonly initiator: {
      readonly authenticator?: string;
      readonly attributes?: Readonly<
        Record<string, string | readonly string[]>
      >;
    } | null;
  };
}

/** Only channel-verified, persisted initiator identity selects the session class. */
export const isAccountSession = (session: SessionIdentity): boolean =>
  session.auth.initiator?.authenticator === "chatjs-gateway";

/** A guest cannot acquire account capabilities through reconnect or current auth. */
export const requireAccountSession = (session: SessionIdentity): void => {
  if (!isAccountSession(session)) {
    throw new Error("This operation requires an account session.");
  }
};

export type AccountSession = Readonly<
  Pick<HookContext["session"], "parent" | "id" | "auth">
>;

export const rootAccountOwner = (session: AccountSession) => {
  const { current, initiator } = session.auth;
  const ownerId = initiator?.principalId;
  if (
    ownerId === undefined ||
    ownerId === "" ||
    !isAccountSession(session) ||
    initiator?.principalType !== "user" ||
    (current &&
      (current.principalType !== "user" ||
        current.authenticator !== "chatjs-gateway" ||
        current.principalId !== ownerId)) ||
    session.id === "" ||
    session.parent
  ) {
    return null;
  }
  return ownerId;
};

// Publishing requires the original account to be present at both ends of the call.
export const currentAccountOwner = (session: AccountSession) =>
  session.auth.current ? rootAccountOwner(session) : null;
