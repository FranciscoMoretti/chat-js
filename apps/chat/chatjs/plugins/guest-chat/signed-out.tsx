"use client";

import { workerApi } from "@/lib/eve/worker-endpoint";
import { hasText, nonEmptyText } from "@/components/text-value";

import { useEveAgent } from "eve/react";
import React, { useEffect, useRef, useState } from "react";
import type { ComponentType, JSX as ReactJSX, ReactNode } from "react";
import { z } from "zod";

import {
  MessageScroller,
  MessageScrollerProvider,
  MessageScrollerViewport,
  MessageScrollerContent,
  MessageScrollerButton,
} from "@/components/ui/message-scroller";
import { ChatHeaderView } from "@/components/chat-header-view";
import { ChatConversation } from "@/components/chat/chat-conversation";
import { ChatWelcomeView } from "@/components/chat/chat-welcome-view";
import { Button } from "@/components/ui/button";
import type { ReadonlyEveMessage } from "@/lib/eve/readonly-message-types";
import { GUEST_POLICY } from "./guest-policy";

import { TurnModelPicker } from "@/integrations/chat/model-picker";
import type { TurnModelPickerProps } from "@/chatjs/core/chat/turn-model-picker";
import { EveComposer } from "@/components/eve/eve-composer";
import { ChatMessageList } from "@/components/chat/chat-message-list";

const keepGuestModel = (): void => {
  // Guest sessions always use the model in their binding.
};

const bindingSchema = z.object({
  credential: z.string(),
  expiresAt: z.number(),
  sessionId: z.string(),
});
type Binding = Readonly<z.infer<typeof bindingSchema>> & {
  readonly firstMessage: string;
  readonly modelId: string;
};

const retireGuest = async (
  binding: Readonly<Pick<Binding, "sessionId" | "credential">>
): Promise<void> => {
  try {
    await fetch(`${workerApi}/session/${binding.sessionId}/end`, {
      body: "{}",
      headers: {
        authorization: `Bearer ${binding.credential}`,
        "content-type": "application/json",
      },
      keepalive: true,
      method: "POST",
    });
  } catch {
    // Unload delivery is best effort. Scheduled cleanup handles abandoned sessions.
  }
};

const createGuestSession = async (modelId: string) => {
  const response = await fetch("/api/eve-guest", {
    body: JSON.stringify({ modelId }),
    headers: { "content-type": "application/json" },
    method: "POST",
  });
  if (!response.ok) {
    throw new Error("Could not start chat. Please try again.");
  }
  return bindingSchema.parse(await response.json());
};

const restoreFailedDraft = (sent: string, followUp: string): string =>
  followUp ? `${sent}\n\n${followUp}` : sent;

/** Shared guest presentation, also exercised with deterministic visual fixtures. */
const GuestConversationView = ({
  messages,
  modelId,
  Picker = TurnModelPicker,
  busy,
  sending = false,
  allowSendWhileStreaming,
  failure,
  expired,
  draft,
  onDraftChange,
  onSend,
  onStop,
}: {
  readonly messages: readonly ReadonlyEveMessage[];
  readonly modelId: string;
  readonly Picker?: ComponentType<TurnModelPickerProps>;
  readonly busy: boolean;
  readonly sending?: boolean;
  readonly allowSendWhileStreaming?: boolean;
  readonly failure?: string;
  readonly expired: boolean;
  readonly draft: string;
  readonly onDraftChange: (draft: string) => void;
  readonly onSend: (text: string) => void;
  readonly onStop: () => void;
}): ReactJSX.Element => (
  <>
    <MessageScrollerProvider autoScroll>
      <MessageScroller className="min-h-0 flex-1">
        <MessageScrollerViewport>
          <MessageScrollerContent className="mx-auto w-full max-w-3xl p-4">
            <ChatMessageList
              messages={messages}
              isReadonly={false}
              disabled={busy}
              respond={() => {
                // Guest sessions do not expose tool input requests.
              }}
              modelForMessage={() => modelId}
            />
            {busy && (
              <output className="text-muted-foreground text-sm">
                Responding…
              </output>
            )}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton />
      </MessageScroller>
    </MessageScrollerProvider>
    <div className="mx-auto w-full max-w-3xl p-4">
      {hasText(failure) && (
        <p role="alert" className="text-destructive mb-3 text-sm">
          {failure}
        </p>
      )}
      {expired && (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-2xl border px-3 py-2">
          <output className="text-muted-foreground text-sm">
            This chat has expired.
          </output>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              globalThis.dispatchEvent(new Event("chatjs:new-chat"));
            }}
          >
            New chat
          </Button>
        </div>
      )}
      <EveComposer
        autoFocus

        modelPicker={
          <Picker
            disabled
            value={modelId}
            onChange={keepGuestModel}
            fallbackModelName={GUEST_POLICY.modelName}
          />
        }
        status={(busy && "streaming") || (sending && "submitted") || "ready"}
        disabled={sending || expired}
        readOnly={expired}
        allowDraftWhileBusy
        allowSendWhileStreaming={allowSendWhileStreaming}
        draft={draft}
        onDraftChange={onDraftChange}
        onSubmit={() => {
          onSend(draft.trim());
        }}
        onStop={
          busy && !expired
            ? (): void => {
                onStop();
              }
            : undefined
        }
      />
    </div>
  </>
);

const GuestConversation = ({
  binding,
  initialDraft,
}: {
  readonly binding: Binding;
  readonly initialDraft: string;
}): ReactJSX.Element => {
  const agent = useEveAgent({
    auth: { bearer: binding.credential },
    initialSession: { sessionId: binding.sessionId, streamIndex: 0 },
  });
  const [draft, setDraft] = useState(initialDraft);
  const [commandError, setCommandError] = useState("");
  const [expired, setExpired] = useState(false);
  const [sending, setSending] = useState(true);
  const started = useRef(false);
  const pending = useRef(false);
  const busy = agent.status === "busy" || agent.status === "resuming";
  const send = async (text: string, clearDraft: boolean): Promise<void> => {
    if (pending.current) {
      return;
    }
    if (Date.now() >= binding.expiresAt) {
      setExpired(true);
      setSending(false);
      return;
    }
    pending.current = true;
    setSending(true);
    setCommandError("");
    if (clearDraft) {
      setDraft("");
    }
    try {
      await agent.send(
        text,
        agent.status === "busy" ? { turnPolicy: "steer" } : undefined
      );
    } catch (error) {
      setCommandError(
        error instanceof Error ? error.message : "Message could not be sent."
      );
      setDraft((current) => restoreFailedDraft(text, current));
    }
    pending.current = false;
    setSending(false);
  };
  useEffect(() => {
    // EVE attaches its observer on the next task. Defer the initial send too,
    // so React Strict Mode's probe cleanup cannot abort the first message.
    const timer = setTimeout(() => {
      if (!started.current) {
        started.current = true;
        void send(binding.firstMessage, false);
      }
    }, 0);
    return (): void => {
      clearTimeout(timer);
    };
  });
  useEffect(() => {
    const timer = setTimeout(
      () => {
        setExpired(true);
      },
      Math.max(0, binding.expiresAt - Date.now())
    );
    return (): void => {
      clearTimeout(timer);
    };
  }, [binding.expiresAt]);
  useEffect(() => {
    const retire = (): void => {
      void retireGuest(binding);
    };
    window.addEventListener("pagehide", retire);
    return (): void => {
      window.removeEventListener("pagehide", retire);
    };
  }, [binding]);
  const stop = async (): Promise<void> => {
    try {
      await agent.cancel();
    } catch {
      setCommandError("Could not stop the response.");
    }
  };
  const latestTurn = agent.events.findLast(
    (event) => event.type === "turn.started" || event.type === "turn.settled"
  );
  const failure =
    nonEmptyText(commandError) ??
    nonEmptyText(agent.error?.message) ??
    (latestTurn?.type === "turn.settled"
      ? latestTurn.data.error?.message
      : undefined);
  return (
    <GuestConversationView
      messages={agent.messages}
      modelId={binding.modelId}
      busy={busy}
      sending={sending}
      allowSendWhileStreaming={agent.status === "busy"}
      failure={failure}
      expired={expired}
      draft={draft}
      onDraftChange={setDraft}
      onSend={(text) => {
        void send(text, true);
      }}
      onStop={() => {
        void stop();
      }}
    />
  );
};

const GuestChatLayout = ({
  children,
}: {
  readonly children: ReactNode;
}): ReactJSX.Element => (
  <ChatConversation className="bg-background @container h-dvh max-h-dvh w-full min-w-0">
    <ChatHeaderView breadcrumb={null} className="h-(--header-height)" />
    {children}
  </ChatConversation>
);

const GuestWelcomeView = ({
  modelId,
  Picker = TurnModelPicker,
  busy,
  error,
  draft,
  onDraftChange,
  onSend,
}: {
  readonly modelId: string;
  readonly Picker?: ComponentType<TurnModelPickerProps>;
  readonly busy: boolean;
  readonly error?: string;
  readonly draft: string;
  readonly onDraftChange: (draft: string) => void;
  readonly onSend: () => void;
}): ReactJSX.Element => (
  <ChatWelcomeView>
    {hasText(error) && (
      <p role="alert" className="text-destructive mb-3 text-sm">
        {error}
      </p>
    )}
    <EveComposer
      autoFocus
      modelPicker={
        <Picker
          disabled
          value={modelId}
          onChange={keepGuestModel}
          fallbackModelName={GUEST_POLICY.modelName}
        />
      }
      status={busy ? "submitted" : "ready"}
      disabled={busy || !modelId}
      allowDraftWhileBusy
      draft={draft}
      onDraftChange={onDraftChange}
      onSubmit={onSend}
    />
  </ChatWelcomeView>
);

/** No URL, cookie, storage, or persisted application identity owns this chat. */
const GuestChatScreen = (): ReactJSX.Element => {
  const [binding, setBinding] = useState<Binding>();
  const [draft, setDraft] = useState("");
  const { modelId } = GUEST_POLICY;
  const [busy, setBusy] = useState(false);
  const [commandError, setCommandError] = useState("");
  const pending = useRef(false);
  const generation = useRef(0);
  const submit = async (): Promise<void> => {
    const firstMessage = draft.trim();
    if (pending.current || !firstMessage) {
      return;
    }
    const currentGeneration = generation.current;
    pending.current = true;
    setBusy(true);
    setCommandError("");
    setDraft("");
    try {
      const created = {
        ...(await createGuestSession(modelId)),
        firstMessage,
        modelId,
      };
      if (generation.current !== currentGeneration) {
        void retireGuest(created);
        return;
      }
      setBinding(created);
    } catch (error) {
      if (generation.current !== currentGeneration) {
        return;
      }
      setCommandError(
        error instanceof Error ? error.message : "Could not start chat."
      );
      setDraft((current) => restoreFailedDraft(draft, current));
    }
    if (generation.current === currentGeneration) {
      pending.current = false;
      setBusy(false);
    }
  };
  useEffect(() => {
    const reset = (): void => {
      generation.current += 1;
      pending.current = false;
      setBusy(false);
      if (binding) {
        void retireGuest(binding);
      }
      setBinding(undefined);
      setDraft("");
      setCommandError("");
    };
    const restore = (
      event: Readonly<Pick<PageTransitionEvent, "persisted">>
    ): void => {
      if (event.persisted) {
        reset();
      }
    };
    globalThis.addEventListener("chatjs:new-chat", reset);
    window.addEventListener("pageshow", restore);
    return (): void => {
      globalThis.removeEventListener("chatjs:new-chat", reset);
      window.removeEventListener("pageshow", restore);
    };
  }, [binding]);
  return (
    <GuestChatLayout>
      {binding ? (
        <GuestConversation
          binding={binding}
          initialDraft={draft}
          key={binding.sessionId}
        />
      ) : (
        <GuestWelcomeView
          modelId={modelId}
          busy={busy}
          error={commandError}
          draft={draft}
          onDraftChange={setDraft}
          onSend={() => {
            void submit();
          }}
        />
      )}
    </GuestChatLayout>
  );
};

export { GuestChatLayout, GuestWelcomeView, GuestConversationView };

export default GuestChatScreen;
