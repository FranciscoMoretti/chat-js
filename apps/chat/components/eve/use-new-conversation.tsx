"use client";
import {
  createAttempt,
  reduceIntent,
  operationId as parseOperation,
} from "@/lib/eve/conversation-intent";
import type { CreateState } from "@/lib/eve/conversation-intent";
import { pendingChatPath } from "@/lib/conversations/creation-storage";
import { projectCreationScope } from "@/lib/conversations/project-creation";
import type { CreationScope } from "@/lib/conversations/pending-create";

import { withTaskCleanup } from "@/components/task-cleanup";

import { hasText } from "@/components/text-value";

import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createClientSnapshot } from "@/components/client-snapshot";
import type { ComponentProps, SetStateAction } from "react";
import type { ComposerSubmission } from "@/components/composer/submission";
import {
  TurnModelPicker,
  PendingResponseCards,
  selectedModelIds,
} from "@/chatjs/generated/installed-turn-models";
import { useTurnModels } from "./use-turn-models";

import { ThinkingMessage } from "@/components/thinking-message";
import type { UiToolName } from "@/lib/ai/types";
import { creationRetryMessage } from "@/lib/conversations/create-conversation";
import { CreationRejectedError } from "@/lib/conversations/creation-contract";
import { draftMessage, restoreDraft } from "@/lib/eve/draft";
import {
  finishCreation,
  prepareSelectedCreation,
  readCreationFollowUp,
  readCreationRequest,
  saveCreationFollowUp,
} from "@/lib/conversations/pending-create";
import { resolveCreationRequest } from "@/lib/conversations/resolve-creation-request";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";

import type { EveComposer } from "./eve-composer";
import { ConversationRecovery } from "./conversation-recovery";
import { EveInitialMessage } from "./eve-initial-message";
import { NewChatContext, useEveRuntime } from "./eve-logical-context";
import { useEveAttachments } from "./use-eve-attachments";

const retainedModels = (
  operation:
    | ReadonlyNativeSurface<ReturnType<typeof prepareSelectedCreation>>
    | undefined,
  selected: readonly string[]
) => {
  if (operation && "modelIds" in operation) {
    return { group: operation, modelIds: operation.modelIds };
  }
  const modelId = operation?.modelId;
  return { modelId, modelIds: hasText(modelId) ? [modelId] : selected };
};

export const useNewConversation = ({
  ownerId,
  resume,
  creationInput,
  onPendingChange,
}: {
  readonly ownerId: string;
  readonly resume?: Readonly<{ operationId: string; firstMessage: string }>;
  readonly creationInput?: Readonly<{ projectId?: string }>;
  readonly onPendingChange?: (pending: boolean) => void;
}) => {
  const openRuntime = useEveRuntime();
  const navigation = React.useContext(NewChatContext);
  const project = useMemo(
    () => projectCreationScope(creationInput),
    [creationInput]
  );
  const restoreScope = useMemo((): CreationScope | undefined => {
    if (project) {
      return { context: project };
    }
    return resume ? { operationId: resume.operationId } : undefined;
  }, [project, resume]);
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  const scope = useMemo(
    (): CreationScope => restoreScope ?? { operationId },
    [restoreScope, operationId]
  );
  const { modelIds, modelSelection } = useTurnModels(selectedModelIds);
  const files = useEveAttachments();
  const { setAttachments } = files;
  const [cleanupRejected, setCleanupRejected] = useState(false);
  const [contextRejected, setContextRejected] = useState(false);
  const store = useMemo(
    () =>
      createClientSnapshot<{
        draft: string;
        followUpDraft: string;
        recoveredFollowUp: boolean;
        selectedTool: UiToolName | null;
        intent: CreateState;
        failure: string;
      }>(
        {
          draft: "",
          followUpDraft: "",
          recoveredFollowUp: false,
          selectedTool: null,
          intent: { kind: "draft" },
          failure: "",
        },
        (current) => {
          if (!restoreScope) {
            return current;
          }
          try {
            const pending = readCreationRequest(
              sessionStorage,
              ownerId,
              restoreScope
            );
            const savedFollowUp = readCreationFollowUp(
              sessionStorage,
              ownerId,
              restoreScope
            );
            if (!pending) {
              return {
                ...current,
                draft: savedFollowUp,
                recoveredFollowUp: hasText(savedFollowUp),
              };
            }
            const restored = restoreDraft(pending.message);
            setAttachments(restored.attachments);
            return {
              ...current,
              draft: restored.text,
              followUpDraft: savedFollowUp,
              selectedTool: pending.selectedTool ?? null,
              intent: reduceIntent(current.intent, {
                kind: "restore",
                attempt: createAttempt(pending),
                failure: {
                  kind: "unconfirmed",
                  notice: creationRetryMessage(),
                },
              }),
            };
          } catch {
            return {
              ...current,
              failure: "The saved draft could not be restored.",
            };
          }
        }
      ),
    [ownerId, restoreScope, setAttachments]
  );
  const {
    draft,
    followUpDraft,
    recoveredFollowUp,
    selectedTool,
    intent,
    failure,
  } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );
  const {
    setSelectedTool,

    setFailure,
  } = useMemo(
    () => ({
      setSelectedTool: (value: SetStateAction<UiToolName | null>): void => {
        store.update((current) => ({
          ...current,
          selectedTool:
            typeof value === "function" ? value(current.selectedTool) : value,
        }));
      },
      setFailure: (value: string): void => {
        store.set("failure", value);
      },
    }),
    [store]
  );
  const retainedOperation =
    "attempt" in intent ? intent.attempt.request : undefined;
  const retained = retainedOperation !== undefined;
  const models = retainedModels(retainedOperation, modelIds);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    onPendingChange?.(busy || retained);
  }, [busy, retained, onPendingChange]);
  const clearRequest = (): void => {
    finishCreation(sessionStorage, ownerId, scope);
    store.set("intent", { kind: "draft" });
    if (!project) {
      setOperationId(crypto.randomUUID());
      if (globalThis.location.pathname === pendingChatPath(operationId)) {
        globalThis.history.replaceState(null, "", "/");
      }
    }
  };
  const submit = async (): Promise<void> => {
    if (lock.current || retained || resume) {
      return;
    }
    lock.current = true;
    setBusy(true);
    setFailure("");
    let navigating = false;

    await withTaskCleanup(
      async () => {
        try {
          const operation = prepareSelectedCreation(
            sessionStorage,
            ownerId,
            draftMessage(draft, files.attachments),
            modelIds,
            scope,
            selectedTool ?? undefined,
            creationInput
          );
          store.update((current) => ({
            ...current,
            draft: restoreDraft(operation.message).text,
            selectedTool: operation.selectedTool ?? null,
            intent: reduceIntent(current.intent, {
              kind: "submit",
              attempt: createAttempt(operation),
            }),
          }));
          if (!project) {
            // As in EVE, keep the mounted composer through dispatch. This URL
            // has its own page, so never snapshot the home route tree into it.
            History.prototype.replaceState.call(
              globalThis.history,
              { operationId: operation.operationId },
              "",
              pendingChatPath(operation.operationId)
            );
          }
          const sourcePath = globalThis.location.pathname;
          if (recoveredFollowUp) {
            saveCreationFollowUp(sessionStorage, ownerId, "", scope);
            store.set("recoveredFollowUp", false);
          }
          const binding = await resolveCreationRequest(
            sessionStorage,
            ownerId,
            operation,
            scope
          );
          store.update((current) => ({
            ...current,
            intent: reduceIntent(current.intent, {
              kind: "bind",
              id: parseOperation.parse(operation.operationId),
            }),
          }));
          if (
            !navigation.isCurrent() ||
            globalThis.location.pathname !== sourcePath
          ) {
            return;
          }
          await openRuntime({
            ...binding,
            operation,
            ownerId,
            getFollowUpDraft: () => store.getSnapshot().followUpDraft,
          });
          if (!navigation.isCurrent()) {
            return;
          }
          navigating = true;
          saveCreationFollowUp(sessionStorage, ownerId, "", scope);
        } catch (error) {
          if (!navigation.isCurrent()) {
            return;
          }
          store.update((current) =>
            current.intent.kind === "submitting"
              ? {
                  ...current,
                  intent: reduceIntent(current.intent, {
                    kind: "fail",
                    id: current.intent.attempt.id,
                    failure:
                      error instanceof CreationRejectedError
                        ? { kind: "rejected", notice: error.message }
                        : {
                            kind: "unconfirmed",
                            notice: creationRetryMessage(error),
                          },
                  }),
                }
              : current
          );
          if (
            error instanceof CreationRejectedError &&
            error.code === "project_not_found" &&
            scope?.context !== undefined
          ) {
            setContextRejected(true);
          } else if (error instanceof CreationRejectedError) {
            try {
              clearRequest();
            } catch {
              setCleanupRejected(true);
              setFailure(
                "We couldn’t clear your message. Keep this tab open and try again."
              );
              return;
            }
          }
          if ("attempt" in store.getSnapshot().intent) {
            setFailure(creationRetryMessage(error));
            return;
          }
          setFailure(
            error instanceof Error ? error.message : "Please try again."
          );
        }
      },
      () => {
        lock.current = false;
        if (!navigating) {
          setBusy(false);
        }
      }
    );
  };
  const clearRejected = (): void => {
    try {
      clearRequest();
      setCleanupRejected(false);
      setFailure("");
    } catch {
      setFailure(
        "We couldn’t clear your message. Keep this tab open and try again."
      );
    }
  };
  const activeOperationId = (resume ?? retainedOperation)?.operationId;
  const recovery =
    hasText(activeOperationId) && !busy ? (
      <ConversationRecovery
        firstMessage={resume?.firstMessage ?? draft}
        initiallyRejected={contextRejected || cleanupRejected}
        initialFailure={failure}
        onClearRejected={cleanupRejected ? clearRejected : undefined}
        operationId={activeOperationId}
        ownerId={ownerId}
        scope={scope}
      />
    ) : undefined;
  const composer = {
    autoFocus: true,
    status: busy ? "submitted" : "ready",
    disabled: busy,
    allowDraftWhileBusy: true,
    draft: busy || retained ? followUpDraft : draft,
    capabilities: {
      files: busy || retained ? { ...files, attachments: [] } : files,
      selectedTool,
      onToolChange: setSelectedTool,
    },
    modelIds: models.modelIds,
    modelPicker: (
      <TurnModelPicker
        {...modelSelection}
        retainedModelId={models.modelId}
        retainedModelIds={models.group?.modelIds}
      />
    ),
    onDraftChange: (value: string) => {
      store.set(busy ? "followUpDraft" : "draft", value);
      if (busy || recoveredFollowUp) {
        try {
          saveCreationFollowUp(sessionStorage, ownerId, value, scope);
        } catch {
          setFailure(
            "Your follow-up draft could not be saved. Keep this tab open."
          );
        }
      }
    },
    readOnly: retained && !busy,
  } satisfies Omit<ComponentProps<typeof EveComposer>, "onSubmit">;
  return {
    activeOperationId,
    retained,
    contextual: scope.context !== undefined,
    composer,
    submission: {
      submit,
      pending: busy,
      error: failure,
      recovery,
      preview:
        busy &&
        (models.group ? (
          <EveInitialMessage
            message={models.group.message}
            responses={<PendingResponseCards operation={models.group} />}
          />
        ) : (
          <>
            <EveInitialMessage
              message={draftMessage(draft, files.attachments)}
            />
            <ThinkingMessage />
          </>
        )),
    } satisfies ComposerSubmission,
  };
};
