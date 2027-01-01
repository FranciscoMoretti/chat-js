"use client";
import { useMemo, useSyncExternalStore } from "react";
import { eveMessageDelivery } from "@/lib/eve/message-delivery";
import type {
  PendingEveMessage,
  DeliveryReceipt,
  ActivePendingEveMessage,
} from "@/lib/eve/message-delivery";
import {
  reduceIntent,
  pendingDelivery,
  operationId,
  sessionId,
} from "@/lib/eve/conversation-intent";
import type { SendTarget, DeliveryState } from "@/lib/eve/conversation-intent";

const draft: DeliveryState = { kind: "draft" };
const createDeliveryStore = (session: string) => {
  const target: SendTarget = {
    kind: "send",
    session: sessionId.parse(session),
  };
  let state: DeliveryState = draft;
  let loaded = false;
  const listeners = new Set<() => void>();
  const publish = (next: DeliveryState): void => {
    state = next;
    for (const listener of listeners) {
      listener();
    }
  };
  const restore = (): void => {
    if (loaded) {
      return;
    }
    loaded = true;
    const request = eveMessageDelivery.read(sessionStorage, session);
    if (!request) {
      return;
    }
    if (request.operationId === undefined) {
      publish({ kind: "legacy", session: target.session, request });
      return;
    }
    const id = operationId.parse(request.operationId);
    publish(
      reduceIntent(draft, {
        kind: "restore",
        attempt: { id, target, request },
        failure:
          request.rejection !== undefined && request.retryable !== true
            ? { kind: "rejected", notice: request.rejection }
            : { kind: "unconfirmed", notice: request.rejection ?? "" },
      })
    );
  };
  return {
    getSnapshot: () => state,
    getServerSnapshot: () => draft,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      restore();
      return () => {
        listeners.delete(listener);
      };
    },
    accept: (receipt: DeliveryReceipt): void => {
      restore();
      if (!("attempt" in state) || receipt.operationId !== state.attempt.id) {
        return;
      }
      if (
        eveMessageDelivery.acknowledge(
          sessionStorage,
          session,
          state.attempt.request,
          receipt
        )
      ) {
        publish(reduceIntent(state, { kind: "bind", id: state.attempt.id }));
      }
    },
    hasAcknowledged: (id: string): boolean =>
      state.kind === "bound" && state.id === id,
    begin: (
      input: Parameters<typeof eveMessageDelivery.begin>[2]
    ): ActivePendingEveMessage => {
      restore();
      if (state.kind !== "draft" && state.kind !== "bound") {
        throw new Error("Resolve the earlier message first.");
      }
      const request = eveMessageDelivery.begin(sessionStorage, session, input);
      publish(
        reduceIntent(state, {
          kind: "submit",
          attempt: {
            id: operationId.parse(request.operationId),
            target,
            request,
          },
        })
      );
      return request;
    },
    unconfirmed: (request: ActivePendingEveMessage): void => {
      if (
        state.kind === "submitting" &&
        state.attempt.id === request.operationId
      ) {
        publish(
          reduceIntent(state, {
            kind: "fail",
            id: state.attempt.id,
            failure: {
              kind: "unconfirmed",
              notice: "We couldn’t confirm delivery.",
            },
          })
        );
      }
    },
    reject: (
      request: PendingEveMessage,
      message: string,
      retryable = false
    ): void => {
      if (
        state.kind !== "submitting" ||
        state.attempt.id !== request.operationId
      ) {
        return;
      }
      const current = eveMessageDelivery.read(sessionStorage, session);
      if (current?.operationId !== state.attempt.id) {
        return;
      }
      const rejected = eveMessageDelivery.reject(
        sessionStorage,
        session,
        state.attempt.request,
        message,
        retryable
      );
      publish(
        reduceIntent(
          { ...state, attempt: { ...state.attempt, request: rejected } },
          {
            kind: "fail",
            id: state.attempt.id,
            failure: retryable
              ? { kind: "unconfirmed", notice: message }
              : { kind: "rejected", notice: message },
          }
        )
      );
    },
    release: (
      request: Readonly<Pick<PendingEveMessage, "operationId">>
    ): void => {
      if (
        state.kind === "legacy"
          ? request.operationId !== undefined
          : !("attempt" in state) || state.attempt.id !== request.operationId
      ) {
        return;
      }
      eveMessageDelivery.clear(sessionStorage, session, request.operationId);
      publish(draft);
    },
    retry: (
      request: PendingEveMessage
    ): ActivePendingEveMessage | undefined => {
      if (state.kind !== "failed" || state.attempt.id !== request.operationId) {
        return undefined;
      }
      const next = reduceIntent(state, { kind: "retry", id: state.attempt.id });
      if (next.kind !== "submitting") {
        return undefined;
      }
      const retried = eveMessageDelivery.retry(
        sessionStorage,
        session,
        state.attempt.request
      );
      if (retried) {
        publish({ ...next, attempt: { ...next.attempt, request: retried } });
      }
      return retried;
    },
  };
};
export const useEveMessageDelivery = (session: string) => {
  const store = useMemo(() => createDeliveryStore(session), [session]);
  const state = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );
  const pending = pendingDelivery(state, sessionId.parse(session));
  return { ...store, pending, state };
};
