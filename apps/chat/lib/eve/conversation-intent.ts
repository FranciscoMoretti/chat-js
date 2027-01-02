import type { PendingEveMessage } from "./message-delivery";
import { z } from "zod";
import type { SelectedCreation } from "../conversations/creation-contract";
import type { ReadonlyNativeSurface } from "../readonly-native-surface";

const identity = z.string().min(1);
export const chatId = identity.brand<"ChatId">();
export const branchId = identity.brand<"BranchId">();
export const sessionId = identity.brand<"SessionId">();
export const nodeId = identity.brand<"LogicalNodeId">();
export const messageId = identity.brand<"MessageId">();
export const turnId = identity.brand<"TurnId">();
export const operationId = z.uuid().brand<"OperationId">();

export type ChatId = z.output<typeof chatId>;
export type NodeId = z.output<typeof nodeId>;
export type BranchId = z.output<typeof branchId>;
export type MessageId = z.output<typeof messageId>;
type OperationId = z.output<typeof operationId>;
export type SessionId = z.output<typeof sessionId>;
export type CancellationTarget = Readonly<{
  branch: BranchId;
  session: SessionId;
  turn: z.output<typeof turnId>;
}>;
export type ForkTarget =
  | Readonly<{ kind: "edit"; branch: BranchId; message: MessageId }>
  | Readonly<{ kind: "regenerate"; branch: BranchId; message: MessageId }>
  | Readonly<{ kind: "compare"; branch: BranchId }>
  | Readonly<{ kind: "legacy"; branch: BranchId }>;
export type IntentTarget =
  | ForkTarget
  | Readonly<{ kind: "create"; draft: OperationId }>
  | SendTarget;
export type Failure =
  | Readonly<{ kind: "rejected"; notice: string }>
  | Readonly<{ kind: "unconfirmed"; notice: string }>;
export type Attempt<T extends IntentTarget, Request> = Readonly<{
  id: OperationId;
  target: T;
  request: Request;
}>;
export type IntentState<T extends IntentTarget, Request> =
  | Readonly<{ kind: "draft" }>
  | Readonly<{ kind: "submitting"; attempt: Attempt<T, Request> }>
  | Readonly<{ kind: "bound"; id: OperationId }>
  | Readonly<{
      kind: "failed";
      attempt: Attempt<T, Request>;
      failure: Failure;
    }>;
type IntentEvent<T extends IntentTarget, Request> =
  | Readonly<{ kind: "submit"; attempt: Attempt<T, Request> }>
  | Readonly<{
      kind: "restore";
      attempt: Attempt<T, Request>;
      failure: Failure;
    }>
  | Readonly<{ kind: "retry" | "bind" | "discard"; id: OperationId }>
  | Readonly<{ kind: "fail"; id: OperationId; failure: Failure }>;

export const unreachable = (value: never): never => {
  throw new Error(`Unexpected conversation transition ${String(value)}`);
};

// A retry cannot supply replacement content or change the operation identity.
export const reduceIntent = <T extends IntentTarget, Request>(
  state: IntentState<T, Request>,
  event: IntentEvent<T, Request>
): IntentState<T, Request> => {
  switch (event.kind) {
    case "restore": {
      return state.kind === "draft"
        ? { kind: "failed", attempt: event.attempt, failure: event.failure }
        : state;
    }
    case "submit": {
      return state.kind === "draft" ||
        (state.kind === "bound" && state.id !== event.attempt.id)
        ? { kind: "submitting", attempt: event.attempt }
        : state;
    }
    case "retry": {
      return state.kind === "failed" &&
        state.failure.kind === "unconfirmed" &&
        state.attempt.id === event.id
        ? { kind: "submitting", attempt: state.attempt }
        : state;
    }
    case "discard": {
      return state.kind === "failed" && state.attempt.id === event.id
        ? { kind: "draft" }
        : state;
    }
    case "bind": {
      return "attempt" in state && state.attempt.id === event.id
        ? { kind: "bound", id: event.id }
        : state;
    }
    case "fail": {
      return state.kind === "submitting" && state.attempt.id === event.id
        ? { kind: "failed", attempt: state.attempt, failure: event.failure }
        : state;
    }
    default: {
      return unreachable(event);
    }
  }
};

export type CreationRequest = ReadonlyNativeSurface<SelectedCreation>;
export type EditPreview = Readonly<{
  id: OperationId;
  target: Extract<ForkTarget, { kind: "edit" }>;
  message: CreationRequest["message"];
}>;
export type ForkState = IntentState<ForkTarget, CreationRequest>;
export const previewEdit = (state: ForkState): EditPreview | undefined => {
  if (state.kind !== "submitting" || state.attempt.target.kind !== "edit") {
    return undefined;
  }
  return {
    id: state.attempt.id,
    target: state.attempt.target,
    message: state.attempt.request.message,
  };
};
export type CreateState = IntentState<
  Readonly<{ kind: "create"; draft: OperationId }>,
  CreationRequest
>;
export const createAttempt = (request: CreationRequest) => {
  if (request.fork || request.forkKind) {
    throw new Error("Wrong draft scope.");
  }
  const id = operationId.parse(request.operationId);
  return { id, request, target: { kind: "create" as const, draft: id } };
};
export const forkAttempt = (
  request: CreationRequest,
  source: string,
  restoring = false
): Attempt<ForkTarget, CreationRequest> => {
  if (!request.fork || request.fork.branchId !== source) {
    throw new Error("Wrong branch scope.");
  }
  const branch = branchId.parse(source);
  const id = operationId.parse(request.operationId);
  const kind = request.forkKind;
  if (kind === "edit" || kind === "regenerate") {
    // Old saved requests without anchors can only be recovered as standalone drafts.
    if (restoring && request.fork.beforeMessageId === undefined) {
      return { id, request, target: { kind: "legacy", branch } };
    }
    return {
      id,
      request,
      target: {
        kind,
        branch,
        message: messageId.parse(request.fork.beforeMessageId),
      },
    };
  }
  return { id, request, target: { kind: "compare", branch } };
};

export type SendTarget = Readonly<{ kind: "send"; session: SessionId }>;

export type DeliveryState =
  | IntentState<SendTarget, PendingEveMessage>
  | Readonly<{
      kind: "legacy";
      session: SessionId;
      request: PendingEveMessage;
    }>;

export const pendingDelivery = (
  state: DeliveryState,
  session: SessionId
): PendingEveMessage | null => {
  if (state.kind === "legacy") {
    return state.session === session ? state.request : null;
  }
  return "attempt" in state && state.attempt.target.session === session
    ? state.attempt.request
    : null;
};
