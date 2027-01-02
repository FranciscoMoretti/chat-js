import { SessionNotActiveError } from "eve/client";
import {
  activeTurn,
  failure,
  openInteractions,
  session,
  turn,
  turns,
} from "eve/events";
import type { SessionView } from "eve/events";

import { isEveCommandRejection } from "./command-rejection";
import type { NativeChatAgent } from "./logical-chat";

const isInactive = (error: Error | undefined): boolean =>
  SessionNotActiveError.is(error) && error.code === "session_not_active";

const conversationError = (
  view: SessionView,
  commandError: Error | undefined,
  agentError: Error | undefined
): { title: string; message: string; reconnect?: true } | undefined => {
  if (isInactive(commandError) || isInactive(agentError)) {
    return {
      title: "Conversation ended",
      message: "Start a new chat to continue.",
    };
  }
  if (isEveCommandRejection(commandError)) {
    return { title: "Request rejected", message: commandError.message };
  }
  const currentError = commandError ?? agentError;
  const latestTurn = turns(view).at(-1);
  const replyFailure =
    latestTurn?.status === "running"
      ? undefined
      : failure(view, latestTurn?.turnId);
  // Eve projects a failed reply into agent.error using its code and message.
  if (
    replyFailure &&
    (!currentError ||
      (currentError.name === replyFailure.code &&
        currentError.message === replyFailure.message))
  ) {
    return {
      title: "Reply interrupted",
      message: "Try sending your message again.",
    };
  }
  if (currentError) {
    return {
      title: "Connection interrupted",
      message: "You may be missing the latest reply.",
      reconnect: true,
    };
  }
  return undefined;
};

type NativeSession = Pick<NativeChatAgent, "view" | "status" | "error">;
type Availability =
  | Readonly<{ kind: "loading" }>
  | Readonly<{ kind: "refreshing" }>
  | Readonly<{
      kind: "unavailable";
      error: NonNullable<ReturnType<typeof conversationError>>;
    }>
  | Readonly<{ kind: "ready"; error: ReturnType<typeof conversationError> }>;

const ended = (agent: NativeSession, commandError?: Error): boolean =>
  session(agent.view).status === "ended" ||
  isInactive(agent.error) ||
  isInactive(commandError);

export const cancellableTurn = (agent: NativeSession, commandError?: Error) =>
  agent.status === "resuming" || ended(agent, commandError)
    ? undefined
    : activeTurn(agent.view);

const availability = (
  agent: NativeSession,
  hasMessages: boolean,
  commandError?: Error
): Availability => {
  if (agent.status === "resuming") {
    return hasMessages ? { kind: "refreshing" } : { kind: "loading" };
  }
  const error = conversationError(agent.view, commandError, agent.error);
  if (
    !hasMessages &&
    agent.status === "idle" &&
    agent.error &&
    error?.reconnect
  ) {
    return {
      kind: "unavailable",
      error: {
        ...error,
        title: "Couldn’t load this chat",
        message: "Reconnect to load your messages.",
      },
    };
  }
  return { kind: "ready", error };
};

export const projectSession = (
  agent: NativeSession,
  hasMessages: boolean,
  commandError?: Error
) => {
  const phase = availability(agent, hasMessages, commandError);
  const active = cancellableTurn(agent, commandError);
  const hasApproval =
    !ended(agent, commandError) &&
    openInteractions(agent.view).some(
      ({ turnId }) => turn(agent.view, turnId)?.outcome !== "cancelled"
    );
  const busy = agent.status === "busy";
  const inputDisabled = phase.kind !== "ready" || ended(agent, commandError);
  let statusLabel = "Ready";
  if (busy) {
    statusLabel = "Responding…";
  }
  if (hasApproval) {
    statusLabel = "Waiting for your input";
  }
  if (phase.kind === "loading") {
    statusLabel = "Loading conversation";
  }
  if (phase.kind === "refreshing") {
    statusLabel = "Refreshing conversation";
  }
  if (phase.kind === "unavailable") {
    statusLabel = "Conversation unavailable";
  }
  let composerStatus: "ready" | "streaming" | "submitted" = "ready";
  if (busy) {
    composerStatus = "submitted";
  }
  if (active) {
    composerStatus = "streaming";
  }
  return {
    composerStatus,
    phase,
    active,
    hasApproval,
    inputDisabled,
    busy,
    statusLabel,
  };
};
export type SessionPresentation = ReturnType<typeof projectSession>;
