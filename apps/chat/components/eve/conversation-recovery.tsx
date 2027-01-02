"use client";
import { createAttempt, reduceIntent } from "@/lib/eve/conversation-intent";
import type {
  CreateState,
  CreationRequest,
} from "@/lib/eve/conversation-intent";
import { creationPath } from "@/lib/conversations/creation-storage";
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
    readonly pending: CreationRequest | undefined;
    readonly rejected: boolean;
    readonly failure: string;
  },
  message: string | undefined,
  initialFailure: string
): string | undefined =>
  loaded && !pending && !rejected && !failure && !initialFailure
    ? message
    : undefined;

const recoveryState = (intent: CreateState, initiallyRejected: boolean) => ({
  pending: "attempt" in intent ? intent.attempt.request : undefined,
  rejected:
    initiallyRejected ||
    (intent.kind === "failed" && intent.failure.kind === "rejected"),
});

export const ConversationRecovery = ({
  ownerId,
  operationId,
  firstMessage,
  missingRequestMessage,
  scope,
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
  const context = scope?.context;
  const contextLabel = context?.label ?? "context";
  const router = useRouter();
  const openRuntime = useEveRuntime();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const store = useMemo(
    () =>
      createClientSnapshot<{
        intent: CreateState;
        loaded: boolean;
        failure: string;
      }>(
        {
          intent: { kind: "draft" },
          loaded: false,
          failure: "",
        },
        (current) => {
          try {
            if (!scope) {
              return { ...current, loaded: true };
            }
            const saved = readCreationRequest(sessionStorage, ownerId, scope);
            return {
              ...current,
              loaded: true,
              intent:
                saved && matchesSavedRequest(saved, operationId, scope)
                  ? reduceIntent(current.intent, {
                      kind: "restore",
                      attempt: createAttempt(saved),
                      failure: initiallyRejected
                        ? { kind: "rejected", notice: initialFailure }
                        : { kind: "unconfirmed", notice: initialFailure },
                    })
                  : current.intent,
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
    [ownerId, operationId, scope, initiallyRejected, initialFailure]
  );
  const recovery = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );
  const { intent, loaded, failure } = recovery;
  const { pending, rejected } = recoveryState(intent, initiallyRejected);
  const setFailure = (value: string): void => {
    store.set("failure", value);
  };
  const retry = async (): Promise<void> => {
    if (!pending || !scope || lock.current || intent.kind !== "failed") {
      return;
    }
    const { id } = intent.attempt;
    const next = reduceIntent(store.getSnapshot().intent, {
      kind: "retry",
      id,
    });
    if (next.kind !== "submitting") {
      return;
    }
    store.set("intent", next);
    lock.current = true;
    setBusy(true);
    setFailure("");

    await withTaskCleanup(
      async () => {
        try {
          const sourcePath = globalThis.location.pathname;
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
          store.set("intent", reduceIntent(next, { kind: "bind", id }));
          if (
            !navigation.isCurrent() ||
            sourcePath !== globalThis.location.pathname
          ) {
            return;
          }
          if (
            hasText(followUpDraft) ||
            sourcePath === creationPath(ownerId, pending.operationId)
          ) {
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
            globalThis.location.replace(`/chat/${binding.id}`);
          }
        } catch (error) {
          const declined =
            error instanceof CreationRejectedError &&
            error.code === "project_not_found" &&
            context !== undefined;
          store.update((current) => ({
            ...current,
            intent: reduceIntent(current.intent, {
              kind: "fail",
              id,
              failure: declined
                ? { kind: "rejected", notice: error.message }
                : { kind: "unconfirmed", notice: creationRetryMessage(error) },
            }),
          }));
          if (declined) {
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
      const next = moveRejectedContextCreation(
        sessionStorage,
        ownerId,
        context,
        pending.operationId
      );
      globalThis.location.assign(creationPath(ownerId, next.operationId));
    } catch {
      setFailure(
        "We couldn’t move your message. Check your draft in New Chat."
      );
    }
  };

  const emptyMessage = emptyRecoveryMessage(
    { pending, rejected, loaded, failure },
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
              void retry();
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
