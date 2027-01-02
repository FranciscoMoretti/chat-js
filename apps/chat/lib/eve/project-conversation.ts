import { projectSession, cancellableTurn } from "./project-session";
import { isNonEmptyString } from "@/lib/is-non-empty-string";
import { aliasKey } from "./logical-chat";
import type { LogicalChatSnapshot, NativeChatAgent } from "./logical-chat";
import type { ReadonlyEveMessage } from "./readonly-message-types";
import type { PendingEveMessage } from "./message-delivery";
import {
  pendingDelivery,
  previewEdit,
  sessionId,
  messageId,
  turnId,
  unreachable,
} from "./conversation-intent";
import type {
  ChatId,
  EditPreview,
  DeliveryState,
  ForkState,
  CancellationTarget,
  MessageId,
} from "./conversation-intent";

const selectedConversationMessages = (
  messages: readonly ReadonlyEveMessage[],
  snapshot: Readonly<
    Pick<LogicalChatSnapshot, "cursorId" | "nodes" | "aliases">
  >,
  branchId: string
): readonly ReadonlyEveMessage[] => {
  const selectedPath = new Set<string>();
  let selectedNode = isNonEmptyString(snapshot.cursorId)
    ? snapshot.nodes.get(snapshot.cursorId)
    : undefined;
  while (selectedNode) {
    selectedPath.add(selectedNode.id);
    selectedNode = isNonEmptyString(selectedNode.parentId)
      ? snapshot.nodes.get(selectedNode.parentId)
      : undefined;
  }
  return messages
    .filter((message) => {
      if (
        message.metadata?.optimistic &&
        message.metadata.status === "failed"
      ) {
        return false;
      }
      const logicalId = snapshot.aliases.get(aliasKey(branchId, message.id));
      return (
        !isNonEmptyString(snapshot.cursorId) ||
        (isNonEmptyString(logicalId) && selectedPath.has(logicalId))
      );
    })
    .map((message) => {
      const id = snapshot.aliases.get(aliasKey(branchId, message.id));
      const canonical =
        typeof id === "string" && id !== ""
          ? snapshot.nodes.get(id)?.message
          : undefined;
      if (canonical) {
        return { ...message, parts: canonical.parts };
      }
      return message;
    });
};

type Placement =
  | Readonly<{ kind: "provisional"; edit: EditPreview }>
  | Readonly<{ kind: "editor" | "response"; message: MessageId }>
  | Readonly<{ kind: "notice" | "comparison" | "hidden" }>;
type Unresolved = Readonly<{
  fork: ForkState;
  editing: MessageId | undefined;
  delivery: DeliveryState;
}>;
type Graph = Pick<
  LogicalChatSnapshot,
  "nodes" | "aliases" | "branches" | "chatId"
>;
type Selection = Pick<
  LogicalChatSnapshot,
  "branchId" | "cursorId" | "pendingEdit"
>;

const placeFork = (
  messages: readonly ReadonlyEveMessage[],
  branch: string,
  { fork, editing }: Unresolved
): Placement => {
  const target = "attempt" in fork ? fork.attempt.target : undefined;
  if (target && target.branch !== branch) {
    return { kind: "hidden" };
  }
  if (!target) {
    return isNonEmptyString(editing) &&
      messages.some((m) => m.role === "user" && m.id === editing)
      ? { kind: "editor", message: editing }
      : { kind: "notice" };
  }
  switch (target.kind) {
    case "edit": {
      return messages.some((m) => m.role === "user" && m.id === target.message)
        ? { kind: "editor", message: target.message }
        : { kind: "notice" };
    }
    case "regenerate": {
      const index = messages.findIndex(
        (m) => m.role === "user" && m.id === target.message
      );
      if (index === -1) {
        return { kind: "notice" };
      }
      const response = messages[index + 1];
      return {
        kind: "response",
        message:
          response?.role === "assistant"
            ? messageId.parse(response.id)
            : target.message,
      };
    }
    case "compare": {
      return { kind: "comparison" };
    }
    case "legacy": {
      return { kind: "notice" };
    }
    default: {
      return unreachable(target);
    }
  }
};

export type ConversationView =
  | Readonly<{ kind: "loading" }>
  | Readonly<{
      kind: "ready";
      chat: ChatId;
      agent: NativeChatAgent;
      messages: readonly ReadonlyEveMessage[];
      placement: Placement;
      pendingMessage: PendingEveMessage | null;
      presentation: ReturnType<typeof projectSession>;
      stop: CancellationTarget | null;
    }>;
export const projectConversation = (
  graph: Graph,
  selection: Selection,
  unresolved: Unresolved,
  nativeAgentViews: ReadonlyMap<string, NativeChatAgent>,
  commandError?: Error
): ConversationView => {
  const branch = selection.branchId;
  const agent = nativeAgentViews.get(branch);
  const native = graph.branches.find((b) => b.id === branch)?.sessionId;
  if (!agent || !isNonEmptyString(native)) {
    return { kind: "loading" };
  }
  const session = sessionId.parse(native);
  const messages = selectedConversationMessages(
    agent.messages,
    {
      nodes: graph.nodes,
      aliases: graph.aliases,
      cursorId: selection.cursorId,
    },
    branch
  );
  const edit = selection.pendingEdit ?? previewEdit(unresolved.fork);
  const index =
    edit && edit.target.branch === branch
      ? messages.findIndex(
          (m) => m.id === edit.target.message && m.role === "user"
        )
      : -1;
  if (edit && index >= 0) {
    return {
      kind: "ready",
      chat: graph.chatId,
      agent,
      messages: messages.slice(0, index),
      placement: { kind: "provisional", edit },
      pendingMessage: null,
      presentation: projectSession(agent, true),
      stop: null,
    };
  }
  const { delivery } = unresolved;
  const pendingMessage = pendingDelivery(delivery, session);
  const presentation = projectSession(agent, messages.length > 0, commandError);
  const { active } = presentation;
  return {
    kind: "ready",
    chat: graph.chatId,
    agent,
    messages,
    placement: placeFork(messages, branch, unresolved),
    pendingMessage,
    presentation,
    stop: active
      ? { branch, session, turn: turnId.parse(active.turnId) }
      : null,
  };
};

export const resolveCancellation = (
  snapshot: LogicalChatSnapshot,
  target: CancellationTarget
): NativeChatAgent | undefined => {
  const agent = snapshot.agents.get(target.branch);
  if (
    !agent ||
    snapshot.branchId !== target.branch ||
    !snapshot.branches.some(
      (b) => b.id === target.branch && b.sessionId === target.session
    ) ||
    cancellableTurn(agent)?.turnId !== target.turn
  ) {
    return undefined;
  }
  return agent;
};

const commandNotice = (
  phase: ReturnType<typeof projectSession>["phase"],
  pending: boolean
) => (!pending && "error" in phase ? phase.error : undefined);

const navigationLocked = (
  placement: Placement,
  locked: boolean,
  pending: PendingEveMessage | null
): boolean =>
  placement.kind === "provisional" ||
  placement.kind === "editor" ||
  locked ||
  pending !== null;

/** Combine local command locks with EVE's presentation without mutating either. */
export const projectControls = (
  view: Extract<ConversationView, { kind: "ready" }>,
  command: Readonly<{ pending: boolean; cancelling: boolean }>,
  fork: Readonly<{ locked: boolean; familyReady: boolean }>
) => {
  const { presentation: session, placement, pendingMessage } = view;
  const { phase } = session;
  const provisional = placement.kind === "provisional";
  const editingMessageId =
    placement.kind === "editor" ? placement.message : undefined;
  const loading = phase.kind === "loading";
  const refreshing = phase.kind === "refreshing";
  const busy = provisional || session.busy || loading || refreshing;
  const inputDisabled =
    provisional || session.inputDisabled || command.cancelling;
  const navigationDisabled = navigationLocked(
    placement,
    fork.locked,
    pendingMessage
  );
  const showSuggestions = !(
    session.busy ||
    (inputDisabled && !refreshing) ||
    command.pending ||
    fork.locked ||
    !fork.familyReady ||
    session.hasApproval ||
    pendingMessage
  );
  const displayedError = commandNotice(
    phase,
    Boolean(pendingMessage) || command.pending
  );
  return {
    editingMessageId,
    busy,
    navigationDisabled,
    displayedError,
    statusLabel: command.cancelling ? "Stopping…" : session.statusLabel,
    transcript: {
      inputDisabled,
      showSuggestions,
      actionsDisabled: !showSuggestions || refreshing,
      disabled: session.busy || loading || command.pending,
    },
  };
};
