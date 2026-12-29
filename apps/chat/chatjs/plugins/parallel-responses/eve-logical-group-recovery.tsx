"use client";

import { withTaskCleanup } from "@/components/task-cleanup";

import { hasText } from "@/components/text-value";

import { useQueryClient } from "@tanstack/react-query";
import type { JSX as ReactJSX } from "react";
import React, { useEffect, useRef, useState } from "react";

import { CircleAlert, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  advanceWaitingResponseGroup,
  canAutomaticallyProgressResponseGroup,
  stopAutomaticResponseGroupProgress,
  readResponseGroupDraft,
  requestResponseGroup,
  retainResponseGroupDraft,
} from "./create-response-group";
import { useTRPC } from "@/trpc/react";

const replyUnavailable = "Couldn’t load the reply.";

export const EveLogicalGroupRecovery = ({
  groupId,
  ownerId,
  autoOnly = false,
  rejection,
}: {
  readonly autoOnly?: boolean;
  readonly rejection?: string;
  readonly groupId: string;
  readonly ownerId: string;
}): ReactJSX.Element | null => {
  const [, startEventAction] = React.useTransition();
  const queryClient = useQueryClient();
  const trpc = useTRPC();
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [waiting, setWaiting] = useState(false);
  const [failure, setFailure] = useState<string>();
  const recover = async (): Promise<void> => {
    if (inFlight.current) {
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setFailure(undefined);
    await withTaskCleanup(
      async () => {
        try {
          const saved = readResponseGroupDraft(
            sessionStorage,
            ownerId,
            groupId
          );
          if (!saved) {
            setFailure(
              "Try again in the tab where you started this comparison."
            );
            return;
          }
          stopAutomaticResponseGroupProgress(sessionStorage, ownerId, groupId);
          const result = await requestResponseGroup(saved);
          retainResponseGroupDraft(sessionStorage, ownerId, saved, result);
          setWaiting(
            canAutomaticallyProgressResponseGroup(
              sessionStorage,
              ownerId,
              groupId
            )
          );
          await queryClient.invalidateQueries({
            queryKey: trpc.eve.branches.pathKey(),
          });
        } catch {
          setFailure(replyUnavailable);
        }
      },
      () => {
        inFlight.current = false;
        setBusy(false);
      }
    );
  };
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const progress = async (): Promise<void> => {
      setWaiting(
        canAutomaticallyProgressResponseGroup(sessionStorage, ownerId, groupId)
      );
      if (
        !inFlight.current &&
        canAutomaticallyProgressResponseGroup(sessionStorage, ownerId, groupId)
      ) {
        inFlight.current = true;
        await withTaskCleanup(
          async () => {
            try {
              const result = await advanceWaitingResponseGroup(
                sessionStorage,
                ownerId,
                groupId
              );
              if (!disposed) {
                setWaiting(
                  canAutomaticallyProgressResponseGroup(
                    sessionStorage,
                    ownerId,
                    groupId
                  )
                );
                if (result) {
                  await queryClient.invalidateQueries({
                    queryKey: trpc.eve.branches.pathKey(),
                  });
                }
              }
            } catch {
              if (!disposed) {
                setWaiting(false);
                setFailure(replyUnavailable);
              }
            }
          },
          () => {
            inFlight.current = false;
          }
        );
      }
      if (!disposed) {
        timer = setTimeout(() => {
          void progress();
        }, 5000);
      }
    };
    timer = setTimeout(() => {
      void progress();
    }, 0);
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [groupId, ownerId, queryClient, trpc]);
  if (autoOnly && !waiting && !hasText(failure) && !busy) {
    return null;
  }
  const notice = failure ?? rejection ?? replyUnavailable;
  return (
    <section
      aria-label="Comparison recovery"
      className="flex flex-wrap items-center gap-2"
    >
      {waiting || busy ? (
        <output className="inline-flex items-center gap-2 text-sm">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          {waiting ? "Waiting for the workspace…" : "Trying again…"}
        </output>
      ) : (
        <span role="alert" className="inline-flex items-center gap-2 text-sm">
          <CircleAlert className="text-destructive size-4" aria-hidden="true" />
          <span className={notice === replyUnavailable ? "sr-only" : undefined}>
            {notice}
          </span>
        </span>
      )}
      {(!autoOnly || hasText(failure) || busy) && (
        <Button
          disabled={busy || waiting}

          onClick={() => {
            const completion = recover();
            startEventAction(async () => {
              await completion;
            });
          }}
        >
          Retry response
        </Button>
      )}
      {(!autoOnly || hasText(failure) || busy) && (
        <Button
          disabled={busy}
          variant="ghost"

          onClick={() => {
            void queryClient.invalidateQueries({
              queryKey: trpc.eve.branches.pathKey(),
            });
          }}
        >
          Check again
        </Button>
      )}
    </section>
  );
};
