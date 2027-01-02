"use client";

import { withTaskCleanup } from "@/components/task-cleanup";

import { hasText } from "@/components/text-value";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useContext,
  useMemo,
  useTransition,
  useSyncExternalStore,
} from "react";
import type { SetStateAction } from "react";
import { createClientSnapshot } from "@/components/client-snapshot";

import type { SelectedModelValue } from "@/chatjs/core/chat/turn-model-picker";
import type { UiToolName } from "@/lib/ai/types";
import {
  branchId as parseBranch,
  messageId as parseMessage,
  forkAttempt,
  previewEdit,
  reduceIntent,
  operationId,
} from "@/lib/eve/conversation-intent";
import { CreationRejectedError } from "@/lib/conversations/creation-contract";
import type { DraftAttachment } from "@/lib/eve/draft";
import { draftMessage, restoreDraft } from "@/lib/eve/draft";
import { creationRetryMessage } from "@/lib/conversations/create-conversation";
import type {
  MessageId,
  BranchId,
  ForkTarget,
  ForkState,
  CreationRequest as Operation,
} from "@/lib/eve/conversation-intent";
import { finishCurrentCreation } from "@/lib/conversations/creation-storage";
import { eveMessageTool } from "@/lib/eve/message-tool-selection";
import {
  prepareCreation,
  prepareSelectedCreation,
  readCreationRequest,
} from "@/lib/conversations/pending-create";
import type {
  ReadonlyEveMessage,
  ReadonlyEveMessageInput,
  ReadonlyEveMessagePart,
} from "@/lib/eve/readonly-message-types";
import { resolveCreationRequest } from "@/lib/conversations/resolve-creation-request";
import { responseModel } from "@/lib/eve/response-model";
import { useDefaultModel } from "@/components/chat/model-preference";
import {
  operationModelSelection,
  selectedModelIds,
} from "@/chatjs/generated/installed-turn-models";
import { useTRPC } from "@/trpc/react";

import { EveLogicalContext, useEveRuntime } from "./eve-logical-context";
import { useEveAttachments } from "./use-eve-attachments";

interface EditContext {
  readonly events?: Parameters<typeof responseModel>[0];
  readonly modelSelection?: SelectedModelValue;
  readonly response?: ReadonlyEveMessage;
}

export const useEveFork = (
  ownerId: string,
  branchId: string,
  clearSubmittedDraft?: (
    message: ReadonlyEveMessageInput,
    selectedTool: UiToolName | undefined
  ) => void
) => {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const restoreAttachments = useMutation(
    trpc.eve.restoreAttachments.mutationOptions()
  );
  const family = useQuery(trpc.eve.branches.queryOptions({ id: branchId }));
  const openRuntime = useEveRuntime();
  const [isNavigating, startTransition] = useTransition();
  const selectedModel = useDefaultModel();
  const logical = useContext(EveLogicalContext);

  const store = useMemo(
    () =>
      createClientSnapshot<{
        draft: string;
        attachments: readonly Readonly<DraftAttachment>[];
        editRestoreFailed: boolean;
        busy: boolean;
        selectedTool: UiToolName | null;
        modelSelectionValue: SelectedModelValue | undefined;
        intent: ForkState;
        editingMessageId: MessageId | undefined;
        restoreFailed: boolean;
        loaded: boolean;
        failure: string;
      }>(
        {
          draft: "",
          attachments: [],
          editRestoreFailed: false,
          busy: false,
          selectedTool: null,
          modelSelectionValue: undefined,
          intent: { kind: "draft" },
          editingMessageId: undefined,
          restoreFailed: false,
          loaded: false,
          failure: "",
        },
        (current) => {
          const failed = {
            ...current,
            loaded: true,
            restoreFailed: true,
            failure:
              "We couldn’t load your edit. Refresh the page to try again.",
          };
          try {
            const operation: Operation | undefined = readCreationRequest(
              sessionStorage,
              ownerId,
              { branchId }
            );
            if (!operation) {
              return { ...current, loaded: true };
            }
            if (!operation.fork) {
              return failed;
            }
            const attempt = forkAttempt(operation, branchId, true);
            const restored = restoreDraft(operation.message);

            return {
              ...current,
              loaded: true,
              intent: reduceIntent(current.intent, {
                kind: "restore",
                attempt,
                failure: {
                  kind: "unconfirmed",
                  notice: creationRetryMessage(),
                },
              }),
              modelSelectionValue: operationModelSelection(operation),
              selectedTool: operation.selectedTool ?? null,
              editingMessageId:
                attempt.target.kind === "edit"
                  ? attempt.target.message
                  : undefined,
              draft: restored.text,
              attachments: restored.attachments,
            };
          } catch {
            return failed;
          }
        }
      ),
    [branchId, ownerId]
  );
  const {
    draft,
    attachments,
    busy,
    editRestoreFailed,
    selectedTool,
    modelSelectionValue,
    intent,
    editingMessageId,
    restoreFailed,
    loaded,
    failure,
  } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );
  const setAttachments = (
    value: SetStateAction<readonly Readonly<DraftAttachment>[]>
  ): void => {
    store.update((current) => ({
      ...current,
      attachments:
        typeof value === "function" ? value(current.attachments) : value,
    }));
  };
  const files = useEveAttachments({ attachments, setAttachments });
  const setEditRestoreFailed = (value: boolean): void => {
    store.set("editRestoreFailed", value);
  };
  const {
    setDraft,
    setSelectedTool,
    setModelSelectionValue,

    setEditingMessageId,
    setFailure,
  } = useMemo(
    () => ({
      setDraft: (value: SetStateAction<string>): void => {
        store.update((current) => ({
          ...current,
          draft: typeof value === "function" ? value(current.draft) : value,
        }));
      },
      setSelectedTool: (value: SetStateAction<UiToolName | null>): void => {
        store.update((current) => ({
          ...current,
          selectedTool:
            typeof value === "function" ? value(current.selectedTool) : value,
        }));
      },
      setModelSelectionValue: (value: SelectedModelValue | undefined): void => {
        store.set("modelSelectionValue", value);
      },
      setEditingMessageId: (value: MessageId | undefined): void => {
        store.set("editingMessageId", value);
      },
      setFailure: (value: string): void => {
        store.set("failure", value);
      },
    }),
    [store]
  );

  const pending = "attempt" in intent ? intent.attempt.request : undefined;
  const rejected =
    intent.kind === "failed" && intent.failure.kind === "rejected";
  const dispatch = (
    event: Parameters<typeof reduceIntent<ForkTarget, Operation>>[1]
  ): void => {
    store.update((current) => ({
      ...current,
      intent: reduceIntent(current.intent, event),
    }));
  };
  const execute = async (
    operation: Operation,
    stillSelected: () => boolean
  ): Promise<void> => {
    const id = operationId.parse(operation.operationId);
    if (store.getSnapshot().intent.kind === "failed") {
      dispatch({ kind: "retry", id });
    } else {
      dispatch({ kind: "submit", attempt: forkAttempt(operation, branchId) });
    }
    const active = store.getSnapshot().intent;
    if (active.kind !== "submitting" || active.attempt.id !== id) {
      return;
    }
    const binding = await resolveCreationRequest(
      sessionStorage,
      ownerId,
      active.attempt.request,
      { branchId }
    );
    // Keep the preview in place through the handoff. A confirmed operation
    // must never become retryable if refreshing the family fails.
    await withTaskCleanup(
      async () => {
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: trpc.eve.branches.pathKey(),
            refetchType: stillSelected() ? "none" : "active",
          }),
          queryClient.invalidateQueries({ queryKey: trpc.eve.list.pathKey() }),
        ]);
        if (stillSelected()) {
          await openRuntime({
            ...binding,
            operation,
            ownerId,
            stillSelected,
            edit: previewEdit(active),
          });
        }
      },
      () => {
        dispatch({ kind: "bind", id });
        startTransition(() => {
          setEditingMessageId(undefined);

          setDraft("");
          setSelectedTool(null);
          setModelSelectionValue(undefined);
          setEditRestoreFailed(false);
          setAttachments([]);
        });
      }
    );
  };
  const clearRejectedRequest = (): void => {
    const state = store.getSnapshot().intent;
    if (state.kind !== "failed" || state.failure.kind !== "rejected") {
      return;
    }
    finishCurrentCreation(sessionStorage, ownerId, state.attempt.id, {
      branchId,
    });
    dispatch({ kind: "discard", id: state.attempt.id });
  };
  const run = async (
    action: (guard: () => boolean) => Promise<void>
  ): Promise<void> => {
    if (store.getSnapshot().busy) {
      return;
    }
    store.set("busy", true);
    setFailure("");
    await withTaskCleanup(
      async () => {
        try {
          const path = globalThis.location.pathname;
          const current = logical?.controller.navigationGuard();
          await action(
            () => globalThis.location.pathname === path && (current?.() ?? true)
          );
        } catch (error) {
          const current = store.getSnapshot().intent;
          if (current.kind === "submitting") {
            dispatch({
              kind: "fail",
              id: current.attempt.id,
              failure:
                error instanceof CreationRejectedError
                  ? { kind: "rejected", notice: error.message }
                  : {
                      kind: "unconfirmed",
                      notice: creationRetryMessage(error),
                    },
            });
          }
          if (error instanceof CreationRejectedError) {
            try {
              clearRejectedRequest();
            } catch {
              setFailure("We couldn’t clear this draft. Try again.");
              return;
            }
          }
          if ("attempt" in store.getSnapshot().intent) {
            return;
          }
          setFailure(
            error instanceof Error
              ? error.message
              : "Unable to create a version."
          );
        }
      },
      () => {
        store.set("busy", false);
      }
    );
  };
  const begin = async (
    message: ReadonlyEveMessage,
    regeneration?: {
      readonly response: ReadonlyEveMessage;
      readonly events: Parameters<typeof responseModel>[0];
    },
    editContext?: EditContext
  ): Promise<void> => {
    await run(async (guard) => {
      const boundary = message.id;
      if (
        pending ||
        hasText(editingMessageId) ||
        !family.data ||
        !hasText(boundary)
      ) {
        return;
      }
      const responseSelection = editContext?.response
        ? responseModel(editContext.events ?? [], editContext.response.metadata)
        : undefined;
      const editingSelection =
        editContext?.modelSelection ?? responseSelection ?? selectedModel;
      const modelId = regeneration
        ? responseModel(regeneration.events, regeneration.response.metadata)
        : undefined;
      const fork = {
        branchId,
        beforeMessageId: boundary,
      };
      const text = message.parts
        .filter((part: ReadonlyEveMessagePart) => part.type === "text")
        .map((part) => part.text)
        .join("\n");
      const originalTool = eveMessageTool(message);
      setSelectedTool(originalTool);
      setModelSelectionValue(editingSelection);
      setDraft(text);

      if (!regeneration) {
        setEditRestoreFailed(false);
        setEditingMessageId(parseMessage.parse(boundary));
        files.setAttachments([]);
      }
      // Re-upload the exact native bytes; never silently drop a file on an edit.
      let restoredFiles: DraftAttachment[];
      try {
        restoredFiles = message.parts.some(
          (part: ReadonlyEveMessagePart) => part.type === "file"
        )
          ? await restoreAttachments.mutateAsync({
              branchId,
              messageId: message.id,
            })
          : [];
      } catch (error) {
        if (!regeneration) {
          setEditRestoreFailed(true);
        }
        throw error;
      }
      files.setAttachments(restoredFiles);
      if (regeneration) {
        if (!hasText(modelId) || typeof modelId !== "string") {
          throw new Error(
            "The response model is unavailable. Reload before regenerating."
          );
        }
        const operation = prepareCreation(
          sessionStorage,
          ownerId,
          draftMessage(text, restoredFiles),
          modelId,
          { branchId, fork, forkKind: "regenerate" },
          originalTool ?? undefined
        );

        await execute(operation, guard);
      }
    });
  };
  const submitFork = async (
    guard: () => boolean,
    message: ReadonlyEveMessageInput,
    modelIds: readonly string[],
    scope:
      | Readonly<{
          fork: Readonly<{ branchId: BranchId; beforeMessageId: MessageId }>;
          forkKind: "edit";
        }>
      | Readonly<{ fork: Readonly<{ branchId: BranchId }>; forkKind?: never }>,
    tool: UiToolName | undefined,
    clearComposer = false
  ): Promise<void> => {
    const operation = prepareSelectedCreation(
      sessionStorage,
      ownerId,
      message,
      modelIds,
      { branchId, ...scope },
      tool
    );
    if (clearComposer) {
      clearSubmittedDraft?.(operation.message, operation.selectedTool);
    }

    await execute(operation, guard);
  };
  return {
    begin,
    busy,
    cancelEdit: () => {
      if (busy || pending || isNavigating) {
        return;
      }
      setEditingMessageId(undefined);
      setEditRestoreFailed(false);

      setFailure("");
    },
    fromHere: async (
      message: ReadonlyEveMessageInput,
      modelIds: readonly string[],
      requestedTool?: UiToolName,
      clearComposer = true
    ) => {
      await run(async (guard) => {
        if (!loaded || restoreFailed || pending || hasText(editingMessageId)) {
          return;
        }
        await submitFork(
          guard,
          message,
          modelIds,
          { fork: { branchId: parseBranch.parse(branchId) } },
          requestedTool,
          clearComposer
        );
      });
    },
    draft,
    editingMessageId,
    error: failure || (intent.kind === "failed" ? intent.failure.notice : ""),
    family,
    files,
    locked:
      !loaded ||
      restoreFailed ||
      editRestoreFailed ||
      busy ||
      isNavigating ||
      Boolean(pending),
    modelSelection: {
      onChange: (value: SelectedModelValue) => {
        if (busy || pending || isNavigating) {
          return;
        }
        setModelSelectionValue(value);
      },
      value: modelSelectionValue ?? selectedModel,
    },
    pending,
    intent,
    recovery: pending
      ? {
          ...("attempt" in intent && intent.attempt.target.kind !== "legacy"
            ? { kind: intent.attempt.target.kind }
            : { kind: "branch" as const, message: pending.message }),
          label: "modelIds" in pending ? "Retry replies" : "Retry version",
        }
      : undefined,
    rejected,
    retry: async () => {
      await run(async (guard) => {
        if (pending && rejected) {
          try {
            clearRejectedRequest();
          } catch {
            setFailure("We couldn’t clear this draft. Try again.");
          }
        } else if (pending) {
          await execute(pending, guard);
        }
      });
    },
    selectedTool,
    setDraft,
    setSelectedTool,
    submit: async () => {
      await run(async (guard) => {
        if (
          !loaded ||
          restoreFailed ||
          editRestoreFailed ||
          isNavigating ||
          pending ||
          editingMessageId === undefined
        ) {
          return;
        }
        const modelIds = selectedModelIds(modelSelectionValue ?? selectedModel);
        const message = draftMessage(draft, files.attachments);
        await submitFork(
          guard,
          message,
          modelIds,
          {
            fork: {
              branchId: parseBranch.parse(branchId),
              beforeMessageId: editingMessageId,
            },
            forkKind: "edit",
          },
          selectedTool ?? undefined
        );
      });
    },
  };
};
