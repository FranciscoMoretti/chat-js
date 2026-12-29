"use client";

import React from "react";
import type { JSX as ReactJSX } from "react";

import { creationRetryMessage } from "@/lib/conversations/create-conversation";
import type { ReadonlyEveMessageInput } from "@/lib/eve/readonly-message-types";
import { MessageFailure } from "./eve-chat-error";
import { EveInitialMessage } from "./eve-initial-message";
import { Button } from "@/components/ui/button";

/** Only exceptional recovery needs extra chrome; successful forks stay in the transcript. */
export const EveForkRecovery = ({
  fork,
  showError = true,
}: {
  readonly fork: {
    readonly retry: () => Promise<void>;
    readonly recovery?: {
      readonly message: ReadonlyEveMessageInput;
      readonly label: string;
    };
    readonly rejected: boolean;
    readonly busy: boolean;
    readonly error: string;
    readonly family: {
      readonly isError: boolean;
      readonly refetch: () => Promise<unknown>;
    };
  };
  readonly showError?: boolean;
}): ReactJSX.Element => {
  const [, startEventAction] = React.useTransition();
  const handleRetry = fork.retry;
  const recoveryLabel = fork.rejected ? "Clear draft" : fork.recovery?.label;
  return (
    <>
      {fork.family.isError && (
        <p className="text-sm" role="alert">
          Versions could not be loaded.{" "}
          <Button
            onClick={() => {
              void fork.family.refetch();
            }}
            variant="ghost"
          >
            Retry
          </Button>
        </p>
      )}
      {fork.busy && <output className="sr-only">Creating response…</output>}
      {!fork.busy && ((showError && fork.error) || fork.recovery) && (
        <section aria-label="Version recovery" className="space-y-2 text-sm">
          {!fork.recovery && showError && fork.error && (
            <MessageFailure message={fork.error} />
          )}
          {fork.recovery && (
            <>
              <EveInitialMessage message={fork.recovery.message} />
              <div className="flex items-center justify-end gap-2">
                <MessageFailure
                  message={fork.error || creationRetryMessage()}
                />
                <Button
                  variant="outline"

                  onClick={() => {
                    const completion = handleRetry();
                    startEventAction(async () => {
                      await completion;
                    });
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
