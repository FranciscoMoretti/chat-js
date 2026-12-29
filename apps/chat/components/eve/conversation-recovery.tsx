"use client";
import { projectCreationScope } from "@/lib/conversations/project-creation";

import { withTaskCleanup } from "@/components/task-cleanup";

import { hasText } from "@/components/text-value";

import { useRouter } from "next/navigation";
import type { JSX as ReactJSX } from "react";
import React, { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createClientSnapshot } from "@/components/client-snapshot";

import { Button } from "@/components/ui/button";
import { creationRetryMessage } from "@/lib/conversations/create-conversation";
import { CreationRejectedError } from "@/lib/conversations/creation-contract";
import { MessageFailure } from "./eve-chat-error";
import { Spinner } from "@/components/ui/spinner";
import { EveInitialMessage } from "./eve-initial-message";
import {
  hasPendingCreation,
  moveRejectedContextCreation,
  readCreationFollowUp,
  readCreationRequest,
  saveCreationFollowUp,
} from "@/lib/conversations/pending-create";
import type { CreationScope } from "@/lib/conversations/pending-create";
import { resolveCreationRequest } from "@/lib/conversations/resolve-creation-request";
import { NewChatContext, useEveRuntime } from "./eve-logical-context";

const recoveryStatus = (
  loaded: boolean,
  pending: boolean,
  rejected: boolean,
  canClear: boolean,
  label: string
): string => {
  if (rejected) {
    return canClear
      ? "Clear the saved message to edit it and try again."
      : `This ${label} is unavailable. You can still send your message in a new chat.`;
  }
  if (!loaded) {
    return "Looking for your message…";
  }
  return pending
    ? creationRetryMessage()
    : "Open the tab where you sent your message, or check again in a moment.";
};

const recoveryNotice = (
  busy: boolean,
  notice: string,
  status: string,
  pending: boolean,
  rejected: boolean
): ReactJSX.Element | null => {
  if (busy) {
    return null;
  }
  if (notice || (pending && !rejected)) {
    return <MessageFailure message={notice || status} />;
  }
  return <output>{status}</output>;
};

const matchesSavedRequest = (
  saved: ReturnType<typeof readCreationRequest>,
  operationId: string | undefined,
  scope: Readonly<CreationScope> | undefined
): boolean => {
  if (!saved) {
    return false;
  }
  if (hasText(operationId)) {
    return saved.operationId === operationId;
  }
  return (
    scope?.context !== undefined &&
    projectCreationScope(saved)?.key === scope.context.key
  );
};

const emptyRecoveryMessage = (
  {
    loaded,
    pending,
    rejected,
    failure,
  }: {
    readonly loaded: boolean;
    readonly pending: ReturnType<typeof readCreationRequest>;
    readonly rejected: boolean;
    readonly failure: string;
  },
  message: string | undefined,
  initialFailure: string
): string | undefined =>
  loaded && !pending && !rejected && !failure && !initialFailure
    ? message
    : undefined;

export const ConversationRecovery = ({
  ownerId,
  operationId,
  firstMessage,
  missingRequestMessage,
  scope: sourceScope,
  initiallyRejected = false,
  initialFailure = "",
  onClearRejected,
}: {
  readonly ownerId: string;
  readonly operationId?: string;
  readonly missingRequestMessage?: string;
  readonly firstMessage: string;
  readonly scope?: Readonly<CreationScope>;
  readonly initiallyRejected?: boolean;
  readonly initialFailure?: string;
  readonly onClearRejected?: () => void;
}): ReactJSX.Element => {
  const navigation = React.useContext(NewChatContext);
  const context = sourceScope?.context;
  const contextLabel = context?.label ?? "context";
  const [, startEventAction] = React.useTransition();
  const router = useRouter();
  const openRuntime = useEveRuntime();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const store = useMemo(
    () =>
      createClientSnapshot<{
        scope?: Readonly<CreationScope>;
        pending: ReturnType<typeof readCreationRequest>;
        rejected: boolean;
        loaded: boolean;
        failure: string;
      }>(
        {
          pending: undefined,
          rejected: initiallyRejected,
          loaded: false,
          failure: "",
        },
        (current) => {
          try {
            // A server-created chat may be opened after New Chat detached
            // its local request. Prefer the exact operation over the home slot.
            const scope =
              !sourceScope &&
              hasText(operationId) &&
              hasPendingCreation(sessionStorage, ownerId, {
                draftId: operationId,
              })
                ? { draftId: operationId }
                : sourceScope;
            const saved = readCreationRequest(sessionStorage, ownerId, scope);
            return {
              ...current,
              loaded: true,
              scope,
              pending: matchesSavedRequest(saved, operationId, scope)
                ? saved
                : undefined,
            };
          } catch {
            return {
              ...current,
              loaded: true,
              failure: "We couldn’t load your saved message.",
            };
          }
        }
      ),
    [ownerId, operationId, sourceScope, initiallyRejected]
  );
  const recovery = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );
  const { pending, rejected, loaded, failure, scope } = recovery;
  const { setRejected, setFailure } = useMemo(
    () => ({
      setRejected: (value: boolean): void => {
        store.set("rejected", value);
      },
      setFailure: (value: string): void => {
        store.set("failure", value);
      },
    }),
    [store]
  );

  const retry = async (): Promise<void> => {
    if (!pending || lock.current) {
      return;
    }
    lock.current = true;
    setBusy(true);
    setFailure("");

    await withTaskCleanup(
      async () => {
        try {
          const followUpDraft = readCreationFollowUp(
            sessionStorage,
            ownerId,
            scope
          );
          const binding = await resolveCreationRequest(
            sessionStorage,
            ownerId,
            pending,
            scope
          );
          if (!navigation.isCurrent()) {
            return;
          }
          if (hasText(followUpDraft)) {
            await openRuntime({
              ...binding,
              operation: pending,
              ownerId,
              getFollowUpDraft: () => followUpDraft,
            });
            if (!navigation.isCurrent()) {
              return;
            }
            saveCreationFollowUp(sessionStorage, ownerId, "", scope);
          } else {
            globalThis.location.assign(`/chat/${binding.id}`);
          }
        } catch (error) {
          if (
            error instanceof CreationRejectedError &&
            error.code === "project_not_found" &&
            context !== undefined
          ) {
            setRejected(true);
            return;
          }
          setFailure(creationRetryMessage(error));
        }
      },
      () => {
        lock.current = false;
        setBusy(false);
      }
    );
  };
  const continueWithoutContext = (): void => {
    if (!(rejected && pending && context !== undefined)) {
      return;
    }
    try {
      moveRejectedContextCreation(
        sessionStorage,
        ownerId,
        context,
        pending.operationId
      );
      globalThis.location.assign("/");
    } catch {
      setFailure(
        "We couldn’t move your message. Check your draft in New Chat."
      );
    }
  };

  const emptyMessage = emptyRecoveryMessage(
    recovery,
    missingRequestMessage,
    initialFailure
  );
  if (hasText(emptyMessage)) {
    return <p className="text-muted-foreground text-sm">{emptyMessage}</p>;
  }

  const notice =
    failure || (rejected && !onClearRejected ? "" : initialFailure);
  const status = recoveryStatus(
    loaded,
    pending !== undefined,
    rejected,
    onClearRejected !== undefined,
    contextLabel
  );
  return (
    <section
      aria-label="Conversation recovery"
      className="mx-auto w-full max-w-3xl space-y-4 p-4"
    >
      <EveInitialMessage message={pending ? pending.message : firstMessage} />
      <div className="text-muted-foreground flex flex-wrap items-center justify-end gap-2 text-sm">
        {recoveryNotice(busy, notice, status, pending !== undefined, rejected)}
        {rejected && onClearRejected && (
          <Button onClick={onClearRejected}>Clear saved message</Button>
        )}
        {rejected && !onClearRejected && context !== undefined ? (
          <Button onClick={continueWithoutContext}>
            Continue without {contextLabel}
          </Button>
        ) : null}
        {!rejected && pending ? (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => {
              const completion = retry();
              startEventAction(async () => {
                await completion;
              });
            }}
          >
            {busy ? (
              <>
                <Spinner aria-hidden="true" />
                Trying again…
              </>
            ) : (
              "Try again"
            )}
          </Button>
        ) : null}
        {!pending && (
          <Button
            disabled={!loaded}
            onClick={() => {
              router.refresh();
            }}
            variant="outline"
          >
            Check again
          </Button>
        )}
      </div>
    </section>
  );
};
