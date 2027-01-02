"use client";
import type { Answer } from "eve/events";
import type { SessionPresentation } from "@/lib/eve/project-session";
import { useEveDeliveryReceipt } from "./use-eve-delivery-receipt";

import { MessageResponses } from "@/integrations/chat/slots";
import { submitTurn } from "@/chatjs/generated/installed-submit-turn";
import {
  TurnModelPicker,
  selectedModelIds,
  PendingResponseCards,
  editSelection,
} from "@/chatjs/generated/installed-turn-models";
import { useTurnModels } from "./use-turn-models";

import { withTaskCleanup } from "@/components/task-cleanup";

import { hasText } from "@/components/text-value";

import type { ConversationHeader } from "../chat/chat-conversation-screen";
import type { JSX as ReactJSX } from "react";
import React from "react";

import { AttachmentList } from "@/components/attachment-list";
import { Button } from "@/components/ui/button";
import {
  ChatLoadingShell,
  TranscriptSkeleton,
} from "@/components/chat-loading-shell";
import { MessageScrollerItem } from "@/components/ui/message-scroller";
import type { UiToolName } from "@/lib/ai/types";
import { isEveAdmissionBusy } from "@/lib/eve/admission-retry";
import { isEveCommandRejection } from "@/lib/eve/command-rejection";
import type { DraftAttachment } from "@/lib/eve/draft";
import { draftMessage, restoreDraft } from "@/lib/eve/draft";

import type { ActivePendingEveMessage } from "@/lib/eve/message-delivery";
import { EVE_MESSAGE_OPERATION_HEADER } from "@/lib/eve/message-delivery";
import {
  projectConversation,
  projectControls,
  resolveCancellation,
} from "@/lib/eve/project-conversation";
import type { CancellationTarget } from "@/lib/eve/conversation-intent";
import {
  activeResponseModel,
  responseModelReferences,
  selectableResponseModel,
} from "@/lib/eve/response-model";
import { sendCommand } from "@/lib/eve/send-command";

import { ChatConversationScreen } from "../chat/chat-conversation-screen";
import { ChatMessageEditor } from "../chat/chat-message-editor";
import { EveChatError } from "./eve-chat-error";
import { EveComposer } from "./eve-composer";
import { EveFamilyFailure, EveForkRecovery } from "./eve-fork-recovery";
import { ThinkingMessage } from "@/components/thinking-message";
import { EveInitialMessage } from "./eve-initial-message";
import { useLogicalChat } from "./eve-logical-context";
import { EveLogicalVersions } from "./eve-logical-navigation";
import { useEveAttachments } from "./use-eve-attachments";
import { useEveComposerDraft } from "./use-eve-composer-draft";
import { useEveFork } from "./use-eve-fork";
import { useEveMessageDelivery } from "./use-eve-message-delivery";
import { useLogicalCommands } from "./use-logical-commands";

const EveConversationError = ({
  error,
  reconnect,
  reconnectDisabled,
}: {
  readonly error: Extract<
    SessionPresentation["phase"],
    { kind: "ready" }
  >["error"];
  readonly reconnect: () => void;
  readonly reconnectDisabled: boolean;
}): ReactJSX.Element | null => {
  if (!error) {
    return null;
  }
  return (
    <EveChatError title={error.title} message={error.message}>
      {error.reconnect === true ? (
        <Button
          disabled={reconnectDisabled}
          onClick={reconnect}
          size="sm"
          type="button"
          variant="outline"
        >
          Reconnect
        </Button>
      ) : undefined}
    </EveChatError>
  );
};

const sameComposerDraft = (
  draft: {
    readonly text: string;
    readonly attachments: readonly Readonly<DraftAttachment>[];
  },
  sent: {
    readonly text: string;
    readonly attachments: readonly Readonly<DraftAttachment>[];
  }
): boolean =>
  draft.text.trim() === sent.text.trim() &&
  draft.attachments.length === sent.attachments.length &&
  draft.attachments.every(
    (file, index) => file.url === sent.attachments[index]?.url
  );

const useConversationInput = (
  ownerId: string,
  branchId: string,
  draftScopeId?: string
) => {
  const models = useTurnModels(selectedModelIds);
  const composerDraft = useEveComposerDraft(ownerId, draftScopeId ?? branchId);
  const files = useEveAttachments(composerDraft);
  const fork = useEveFork(ownerId, branchId, (message, selectedTool) => {
    const sent = restoreDraft(message);
    if (
      sameComposerDraft(composerDraft, sent) &&
      composerDraft.selectedTool === (selectedTool ?? null)
    ) {
      composerDraft.setText("");
      files.setAttachments([]);
      composerDraft.setSelectedTool(null);
    }
  });
  const comparison =
    fork.pending && "modelIds" in fork.pending ? fork.pending : undefined;

  return {
    comparison,
    composerDraft,
    files,
    fork,
    ...models,
  };
};

const composerModelIds = (
  selected: readonly string[],
  retained: readonly string[] | undefined,
  visibleModelId: string | undefined
): readonly string[] =>
  hasText(visibleModelId) ? [visibleModelId] : (retained ?? selected);

const retainedToolSelection = (
  comparison: { selectedTool?: UiToolName } | undefined,
  pending: { selectedTool?: UiToolName } | null,
  draft: UiToolName | null
) => {
  const retained = comparison ?? pending;
  if (retained) {
    return retained.selectedTool ?? null;
  }
  return draft;
};

const EveConversationEditor = ({
  fork,
  busy,
  commandPending,
  hasApproval,
  pendingMessage,
  onSubmit,
}: {
  readonly fork: ReturnType<typeof useConversationInput>["fork"];
  readonly busy: boolean;
  readonly commandPending: boolean;
  readonly hasApproval: boolean;
  readonly pendingMessage: ReturnType<typeof useEveMessageDelivery>["pending"];
  readonly onSubmit: () => void;
}): ReactJSX.Element => {
  const handleEditDraft = fork.setDraft;
  const handleEditToolChange = fork.setSelectedTool;
  return (
    <>
      {" "}
      <ChatMessageEditor
        composer={
          <EveComposer
            autoFocus
            status={fork.busy ? "submitted" : "ready"}
            disabled={
              busy ||
              commandPending ||
              hasApproval ||
              Boolean(pendingMessage) ||
              fork.locked
            }
            readOnly={Boolean(fork.pending)}
            draft={fork.draft}
            capabilities={{
              files: fork.files,
              selectedTool: fork.selectedTool,
              onToolChange: handleEditToolChange,
            }}
            modelIds={selectedModelIds(fork.modelSelection.value)}
            modelPicker={<TurnModelPicker {...fork.modelSelection} />}
            onDraftChange={handleEditDraft}
            onSubmit={onSubmit}
          />
        }
      />
      <EveForkRecovery fork={fork} />
    </>
  );
};

const EveDeliveryRecovery = ({
  pendingMessage,
  delivery,
  composerDraft,
  files,
  run,
  sendPendingMessage,
  reconnect,
  reconnectDisabled,
  setCommandFailure,
}: {
  readonly pendingMessage: NonNullable<
    ReturnType<typeof useEveMessageDelivery>["pending"]
  >;
  readonly delivery: ReturnType<typeof useEveMessageDelivery>;
  readonly composerDraft: ReturnType<
    typeof useConversationInput
  >["composerDraft"];
  readonly files: ReturnType<typeof useConversationInput>["files"];
  readonly run: (action: () => Promise<unknown>) => Promise<void>;
  readonly sendPendingMessage: (
    pending: ActivePendingEveMessage
  ) => Promise<void>;
  readonly reconnect: () => void;
  readonly reconnectDisabled: boolean;
  readonly setCommandFailure: (failure?: Error) => void;
}): ReactJSX.Element => {
  const { rejection } = pendingMessage;
  const rejected = hasText(rejection);
  const message = rejected
    ? rejection
    : "Reconnect to check before sending again.";
  return (
    <EveChatError
      title={rejected ? "Message not sent" : "We couldn’t confirm delivery"}
      message={
        rejected && pendingMessage.retryable === true
          ? "Chat is temporarily busy. Try sending again."
          : message
      }
    >
      <div className="text-foreground space-y-2">
        {hasText(pendingMessage.message) && (
          <p className="line-clamp-2 wrap-anywhere whitespace-pre-wrap">
            {pendingMessage.message}
          </p>
        )}
        <AttachmentList
          attachments={pendingMessage.attachments}
          variant="pill"
        />
        <div className="flex flex-wrap gap-2">
          {!rejected && (
            <Button
              disabled={reconnectDisabled}
              onClick={reconnect}
              size="sm"
              type="button"
              variant="outline"
            >
              Reconnect
            </Button>
          )}
          {pendingMessage.retryable === true &&
            hasText(pendingMessage.operationId) && (
              <Button
                onClick={() => {
                  void run(async () => {
                    const retried = delivery.retry(pendingMessage);
                    if (retried) {
                      await sendPendingMessage(retried);
                    }
                  });
                }}
                size="sm"
                type="button"
                variant="outline"
              >
                Retry message
              </Button>
            )}
          <Button
            onClick={() => {
              composerDraft.setText((current) => {
                if (current) {
                  return `${current}\n\n${pendingMessage.message}`;
                }
                return pendingMessage.message;
              });
              files.setAttachments((current) => [
                ...current,
                ...pendingMessage.attachments.filter(
                  (file) =>
                    !current.some((existing) => existing.url === file.url)
                ),
              ]);
              composerDraft.setSelectedTool(
                pendingMessage.selectedTool ?? null
              );
              delivery.release(pendingMessage);
              setCommandFailure();
            }}
            size="sm"
            type="button"
            variant="ghost"
          >
            Restore draft
          </Button>
        </div>
      </div>
    </EveChatError>
  );
};

const EveConversationComposer = ({
  input,
  pendingMessage,
  session,
  activeModelId,
  busy,
  commandPending,
  cancelPending,
  onStop,
  onSubmit,
}: {
  readonly input: ReturnType<typeof useConversationInput>;
  readonly pendingMessage: ReturnType<typeof useEveMessageDelivery>["pending"];
  readonly session: SessionPresentation;
  readonly activeModelId: string | undefined;
  readonly busy: boolean;
  readonly commandPending: boolean;
  readonly cancelPending: boolean;
  readonly onStop: () => void;
  readonly onSubmit: () => void;
}): ReactJSX.Element => {
  const { composerDraft, files, modelSelection, comparison, fork } = input;
  const statusForComposer = session.composerStatus;
  const steering = statusForComposer === "streaming";
  const visibleModelId = steering ? activeModelId : pendingMessage?.modelId;
  const handleSelectedToolChange = composerDraft.setSelectedTool;
  const handleDraftChange = composerDraft.setText;
  return (
    <EveComposer
      status={statusForComposer}
      allowDraftWhileBusy
      allowSendWhileStreaming
      disabled={
        !composerDraft.loaded ||
        session.inputDisabled ||
        (busy && !steering) ||
        commandPending ||
        cancelPending ||
        Boolean(pendingMessage) ||
        fork.locked
      }
      draft={composerDraft.text}
      capabilities={{
        files,
        onToolChange: handleSelectedToolChange,
        turnOptionsLocked: statusForComposer !== "ready",
        attachmentModelPending: steering && !hasText(activeModelId),
        selectedTool: retainedToolSelection(
          comparison,
          pendingMessage,
          composerDraft.selectedTool
        ),
      }}
      modelIds={composerModelIds(
        input.modelIds,
        comparison?.modelIds,
        visibleModelId
      )}
      modelPicker={
        <TurnModelPicker
          disabled={Boolean(pendingMessage)}
          {...modelSelection}
          retainedModelId={visibleModelId}
          retainedModelIds={comparison?.modelIds}
        />
      }
      onDraftChange={handleDraftChange}
      onStop={session.active ? onStop : undefined}
      onSubmit={onSubmit}
      readOnly={Boolean(comparison)}
      stopDisabled={cancelPending}
    />
  );
};

const PendingFork = ({
  operation,
}: {
  readonly operation: ReturnType<typeof useConversationInput>["comparison"];
}): React.JSX.Element | null => {
  if (!operation || operation.forkKind === "edit") {
    return null;
  }
  return (
    <MessageScrollerItem
      messageId={`comparison:${operation.operationId}`}
      scrollAnchor
    >
      <EveInitialMessage
        message={operation.message}
        responses={<PendingResponseCards operation={operation} />}
      />
    </MessageScrollerItem>
  );
};

// This controller coordinates streaming, optimistic delivery, recovery, and comparison state.

type ConversationProps = Readonly<{
  sessionId: string;
  branchId: string;
  ownerId: string;
  header: ConversationHeader;
  initialMessage?: Parameters<typeof restoreDraft>[0];
  draftScopeId?: string;
}>;
type Transcript = React.ComponentProps<
  typeof ChatConversationScreen
>["messageList"];

const useConversation = ({
  sessionId,
  branchId,
  ownerId,
  draftScopeId,
}: ConversationProps) => {
  const [, startEventAction] = React.useTransition();
  const input = useConversationInput(ownerId, branchId, draftScopeId);
  const { fork, composerDraft, files, modelIds } = input;
  const delivery = useEveMessageDelivery(sessionId);
  const { controller, snapshot } = useLogicalChat();
  const command = useLogicalCommands(controller.commands, branchId);
  const projected = projectConversation(
    snapshot,
    snapshot,
    {
      fork: fork.intent,
      editing: fork.editingMessageId,
      delivery: delivery.state,
    },
    snapshot.agents,
    command.failure
  );
  const refreshDeliveryReceipt = useEveDeliveryReceipt(
    sessionId,
    projected.kind === "ready" ? projected.pendingMessage : null,
    delivery.accept
  );
  if (projected.kind === "loading") {
    return { view: projected, actions: null } as const;
  }
  const { agent, messages, placement, pendingMessage } = projected;
  const controls = projectControls(projected, command, {
    locked: fork.locked,
    familyReady: Boolean(fork.family.data) && !hasText(snapshot.error),
  });
  const commandPending = command.pending;
  const cancelPending = command.cancelling;
  const setCommandFailure = (error?: Error): void => {
    controller.commands.update(branchId, { failure: error });
  };
  const { text: draft, setText: setDraft } = composerDraft;
  const session = projected.presentation;
  const lastMessage = messages.at(-1);
  const responseModels = responseModelReferences(agent.events);
  const activeModelId = activeResponseModel(agent.view, responseModels);
  const modelForMessage = (
    message: Readonly<Pick<(typeof messages)[number], "metadata">>
  ): string | undefined =>
    selectableResponseModel(responseModels, message.metadata);
  const steering = Boolean(projected.stop);
  const respond = async (response: Answer): Promise<void> => {
    if (controls.transcript.inputDisabled) {
      return;
    }
    setCommandFailure(undefined);
    try {
      await agent.respond([response]);
    } catch (error) {
      setCommandFailure(
        error instanceof Error
          ? error
          : new Error("Could not submit your response.")
      );
    }
  };
  const run = async (action: () => Promise<unknown>): Promise<void> => {
    if (!controller.commands.claim(branchId)) {
      return;
    }
    setCommandFailure(undefined);

    await withTaskCleanup(
      async () => {
        try {
          await action();
        } catch (error) {
          setCommandFailure(
            error instanceof Error
              ? error
              : new Error("Request failed. Reconnect to check its status.")
          );
        }
      },
      () => {
        controller.commands.update(branchId, { pending: false });
      }
    );
  };
  const send = async (
    action: () => Promise<void>,
    operationId?: string
  ): Promise<void> => {
    const { cancellation } = controller.commands.get(branchId);
    await sendCommand(
      action,
      agent.resume,
      cancellation > 0,
      () => controller.getSnapshot().agents.get(branchId)?.error,
      () => !hasText(operationId) || delivery.hasAcknowledged(operationId)
    );
    if (controller.commands.get(branchId).cancellation === cancellation) {
      controller.commands.update(branchId, { cancellation: 0 });
    }
  };
  const reconnect = (): void => {
    void run(async () => {
      await agent.resume();
      if (hasText(pendingMessage?.operationId)) {
        await refreshDeliveryReceipt(pendingMessage.operationId);
      }
    });
  };
  const sendPendingMessage = async (
    pending: ActivePendingEveMessage
  ): Promise<void> => {
    try {
      await send(async () => {
        await agent.send(draftMessage(pending.message, pending.attachments), {
          turnPolicy: pending.turnPolicy,
          headers: {
            [EVE_MESSAGE_OPERATION_HEADER]: pending.operationId,
            ...(hasText(pending.modelId)
              ? { "x-chatjs-selected-model": pending.modelId }
              : {}),
            ...(pending.selectedTool !== undefined &&
            pending.selectedTool !== null
              ? { "x-chatjs-selected-tool": pending.selectedTool }
              : {}),
          },
        });
      }, pending.operationId);
      await refreshDeliveryReceipt(pending.operationId);
      delivery.unconfirmed(pending);
    } catch (error) {
      if (isEveCommandRejection(error)) {
        delivery.reject(pending, error.message, isEveAdmissionBusy(error));
      } else {
        delivery.unconfirmed(pending);
      }
      throw error;
    }
  };
  const submitDraft = async (
    message: string,
    attachments: readonly Readonly<DraftAttachment>[],
    clearComposer: boolean,
    steer = false
  ): Promise<void> => {
    const selectedTool = composerDraft.selectedTool ?? undefined;
    const sendToSession = async (
      modelId: string,
      turnPolicy?: ActivePendingEveMessage["turnPolicy"]
    ): Promise<void> => {
      controller.selectBranch(branchId);
      const pending = delivery.begin({
        attachments,
        message: message.trim(),
        modelId,
        selectedTool,
        turnPolicy,
      });
      if (clearComposer) {
        setDraft("");
        files.setAttachments([]);
        composerDraft.setSelectedTool(null);
      }
      await sendPendingMessage(pending);
    };
    if (steer) {
      await sendToSession(activeModelId ?? modelIds[0], "steer");
      return;
    }
    await submitTurn(modelIds, {
      sendToSession,
      forkFromHere: async (ids) => {
        await fork.fromHere(
          draftMessage(message, attachments),
          ids,
          selectedTool,
          clearComposer
        );
      },
    });
  };
  const cancelExecution = async (target: CancellationTarget): Promise<void> => {
    const executionId = target.branch;
    const execution = resolveCancellation(controller.getSnapshot(), target);
    if (!execution || controller.commands.get(executionId).cancelling) {
      return;
    }
    controller.commands.update(executionId, {
      cancellation: controller.commands.get(executionId).cancellation + 1,
      cancelling: true,
    });
    await withTaskCleanup(
      async () => {
        try {
          await execution.cancel();
        } catch {
          controller.commands.update(executionId, {
            failure: new Error(
              "Cancellation failed. Reconnect to check the response."
            ),
          });
        }
      },
      () => {
        controller.commands.update(executionId, { cancelling: false });
      }
    );
  };
  const cancel = async (): Promise<void> => {
    if (projected.stop) {
      await cancelExecution(projected.stop);
    }
  };

  const transcript = {
    messageKey: (message) =>
      controller.logicalId(branchId, message.id) ??
      `${sessionId}:${message.id}`,
    onEdit: (message, response) => {
      const logicalId = controller.logicalId(branchId, message.id);
      const selection = hasText(logicalId)
        ? editSelection(snapshot, logicalId)
        : undefined;
      const completion = fork.begin(message, undefined, {
        events: agent.events,
        modelSelection: selection,
        response:
          response && hasText(modelForMessage(response)) ? response : undefined,
      });
      startEventAction(async () => {
        await completion;
      });
    },
    onRegenerate: (message, response) => {
      void fork.begin(message, {
        events: agent.events,
        response,
      });
    },
    suggestions: {
      sessionId,
      branchId,
      events: agent.events,
      lastMessage,
      onSelect: (suggestion) => {
        void run(async () => {
          await submitDraft(suggestion, [], false);
        });
      },
    },

    respond: (response) => {
      startEventAction(async () => {
        await respond(response);
      });
    },
  } satisfies Partial<Transcript>;
  return {
    view: {
      kind: "ready",
      session,
      placement,
      messages,
      controls,
      pendingMessage,
      input,
      activeModelId,
      commandPending,
      cancelPending,

      controller,
      snapshot,
      delivery,
      messageList: {
        ...controls.transcript,
        branchId,
        isReadonly: false,
        messages,
        view: agent.view,
        modelForMessage,
      },
    },
    actions: {
      transcript,
      run,
      reconnect,
      setCommandFailure,
      sendPendingMessage,
      stop: () => {
        startEventAction(cancel);
      },
      submit: () => {
        void run(async () => {
          await submitDraft(draft, files.attachments, true, steering);
        });
      },
    },
  } as const;
};
const initialContent = (
  message: ConversationProps["initialMessage"],
  loading: boolean
) => {
  if (message !== undefined && message !== "") {
    return (
      <MessageScrollerItem
        messageId="initial-message"
        scrollAnchor
        className="[content-visibility:visible]"
      >
        <EveInitialMessage message={message} />
      </MessageScrollerItem>
    );
  }
  return loading ? <TranscriptSkeleton /> : null;
};

const EveConversation = (props: ConversationProps): ReactJSX.Element => {
  const { header, branchId, ownerId, initialMessage } = props;
  const { view, actions } = useConversation(props);
  if (!actions) {
    return <ChatLoadingShell />;
  }
  const {
    session,
    placement,
    messages,
    controls,
    pendingMessage,
    input,
    activeModelId,
    commandPending,
    cancelPending,

    controller,
    snapshot,
    delivery,
  } = view;
  const { fork, files, composerDraft, comparison } = input;
  const { run, reconnect, setCommandFailure, sendPendingMessage } = actions;
  const { hasApproval } = session;
  const {
    navigationDisabled,
    editingMessageId,
    displayedError,
    busy,
    statusLabel,
  } = controls;
  const handleModelChange = input.setTurnSelection;
  const { stop: handleStop, submit: handleSubmit } = actions;

  return (
    <ChatConversationScreen
      branchId={branchId}
      header={header}
      messageList={{
        ...view.messageList,
        recovery:
          placement.kind === "response"
            ? {
                messageId: placement.message,
                content: <EveForkRecovery fork={fork} />,
              }
            : undefined,
        editor: hasText(editingMessageId)
          ? {
              content: (
                <EveConversationEditor
                  fork={fork}
                  busy={busy}
                  commandPending={commandPending}
                  hasApproval={hasApproval}
                  pendingMessage={pendingMessage}
                  onSubmit={() => {
                    void fork.submit();
                  }}
                />
              ),
              disabled: fork.busy || Boolean(fork.pending),
              messageId: editingMessageId,
              onCancel: fork.cancelEdit,
            }
          : undefined,
        renderVersions: (message): React.JSX.Element => (
          <EveLogicalVersions
            branchId={branchId}
            messageId={message.id}
            disabled={navigationDisabled}
          />
        ),
        renderResponses: (message): React.JSX.Element => (
          <MessageResponses
            controller={controller}
            snapshot={snapshot}
            ownerId={ownerId}
            logicalMessageId={controller.logicalId(branchId, message.id)}
            onModelChange={handleModelChange}
            branchId={branchId}
            messageId={message.id}
            disabled={navigationDisabled}
          />
        ),
        ...actions.transcript,
      }}
      status={
        session.busy ||
        (session.phase.kind === "loading" && initialMessage !== undefined)
          ? "streaming"
          : "ready"
      }
      leading={
        placement.kind !== "provisional" &&
        messages.length === 0 &&
        initialContent(initialMessage, session.phase.kind === "loading")
      }
      trailing={
        <>
          {placement.kind === "provisional" && (
            <>
              <MessageScrollerItem
                messageId={placement.edit.id}
                scrollAnchor
                className="[content-visibility:visible]"
              >
                <EveInitialMessage message={placement.edit.message} />
              </MessageScrollerItem>
              <MessageScrollerItem
                messageId="thinking"
                className="[content-visibility:visible]"
              >
                <ThinkingMessage />
              </MessageScrollerItem>
            </>
          )}
          {placement.kind === "comparison" ? (
            <>
              <PendingFork operation={comparison} />
              <EveForkRecovery fork={fork} />
            </>
          ) : undefined}
        </>
      }
      notices={
        <>
          <EveFamilyFailure family={fork.family} />
          {placement.kind === "notice" && <EveForkRecovery fork={fork} />}
          <p aria-live="polite" className="sr-only">
            {statusLabel}
          </p>
          {hasText(snapshot.error) && (
            <EveChatError
              title="Couldn’t load all messages"
              message="Refresh the page to try again."
            />
          )}
          <EveConversationError
            error={displayedError}
            reconnect={reconnect}
            reconnectDisabled={busy || cancelPending}
          />
          {hasText(composerDraft.error) && (
            <EveChatError
              title="Draft unavailable"
              message={composerDraft.error}
            />
          )}
          {pendingMessage && !commandPending && (
            <EveDeliveryRecovery
              pendingMessage={pendingMessage}
              delivery={delivery}
              composerDraft={composerDraft}
              files={files}
              run={run}
              sendPendingMessage={sendPendingMessage}
              reconnect={reconnect}
              reconnectDisabled={busy || cancelPending}
              setCommandFailure={setCommandFailure}
            />
          )}
        </>
      }
      composer={
        <EveConversationComposer
          input={input}
          pendingMessage={pendingMessage}
          session={session}
          activeModelId={activeModelId}
          busy={busy}
          commandPending={commandPending}
          cancelPending={cancelPending}
          onStop={handleStop}
          onSubmit={handleSubmit}
        />
      }
    />
  );
};

export { EveConversation };
