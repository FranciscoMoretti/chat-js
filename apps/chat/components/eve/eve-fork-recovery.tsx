"use client";

import type { JSX as ReactJSX } from "react";

import { creationRetryMessage } from "@/lib/conversations/create-conversation";
import type { ReadonlyEveMessageInput } from "@/lib/eve/readonly-message-types";
import { MessageFailure } from "./eve-chat-error";
import { EveInitialMessage } from "./eve-initial-message";
import { Button } from "@/components/ui/button";

const unconfirmed = {
  edit: "We couldn’t confirm your edit.",
  regenerate: "We couldn’t confirm the new reply.",
  compare: "We couldn’t confirm the comparison.",
  branch: "We couldn’t confirm this version.",
};

/** Only exceptional recovery needs extra chrome; successful forks stay in the transcript. */
export const EveForkRecovery = ({
  fork,
}: {
  readonly fork: {
    readonly retry: () => Promise<void>;
    readonly recovery?: { readonly label: string } & (
      | { readonly kind: "edit" | "regenerate" | "compare" }
      | { readonly kind: "branch"; readonly message: ReadonlyEveMessageInput }
    );
    readonly rejected: boolean;
    readonly busy: boolean;
    readonly error: string;
  };
}): ReactJSX.Element => {
  const handleRetry = fork.retry;
  const recoveryLabel = fork.rejected ? "Clear draft" : fork.recovery?.label;
  return (
    <>
      {fork.busy && <output className="sr-only">Creating response…</output>}
      {!fork.busy && (fork.error || fork.recovery) && (
        <section aria-label="Version recovery" className="space-y-2 text-sm">
          {!fork.recovery && fork.error && (
            <MessageFailure message={fork.error} />
          )}
          {fork.recovery && (
            <>
              {fork.recovery.kind === "branch" && (
                <EveInitialMessage message={fork.recovery.message} />
              )}
              <div className="flex items-center justify-end gap-2">
                <MessageFailure
                  message={
                    fork.error && fork.error !== creationRetryMessage()
                      ? fork.error
                      : unconfirmed[fork.recovery.kind]
                  }
                />
                <Button
                  variant="outline"
                  onClick={() => {
                    void handleRetry();
                  }}
                  size="sm"
                >
                  {recoveryLabel}
                </Button>
              </div>
            </>
          )}
        </section>
      )}
    </>
  );
};

export const EveFamilyFailure = ({
  family,
}: {
  readonly family: {
    readonly isError: boolean;
    readonly refetch: () => Promise<unknown>;
  };
}): ReactJSX.Element | null =>
  family.isError ? (
    <p className="text-sm" role="alert">
      Versions could not be loaded.{" "}
      <Button
        onClick={() => {
          void family.refetch();
        }}
        variant="ghost"
      >
        Retry
      </Button>
    </p>
  ) : null;
