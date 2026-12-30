"use client";

import { endSessionOnUnload } from "@/chatjs/shared/chat/session-client";
import { hasText, nonEmptyText } from "@/components/text-value";

import { useEveAgent } from "eve/react";
import React, { useEffect, useRef, useState } from "react";
import type { ComponentType, JSX as ReactJSX, ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { z } from "zod";

import { ChatTranscript } from "@/chatjs/shared/chat/chat-transcript";
import type { ChatTranscriptProps } from "@/chatjs/shared/chat/chat-transcript";
import { ChatHeaderView } from "@/components/chat-header-view";
import { ChatConversation } from "@/components/chat/chat-conversation";
import { ChatWelcomeView } from "@/components/chat/chat-welcome-view";
import { Button } from "@/components/ui/button";
import { GUEST_POLICY } from "../guest-policy";

import type { TurnModelPickerProps } from "@/chatjs/core/chat/turn-model-picker";
import { EveComposer } from "@/components/eve/eve-composer";

const GuestFailure = ({
  message,
}: {
  readonly message: string;
}): ReactJSX.Element => (
  <p role="alert" className="mb-3 flex items-center gap-2 text-sm">
    <CircleAlert
      className="text-destructive size-4 shrink-0"
      aria-hidden="true"
    />
    {message}
  </p>
);

const keepGuestModel = (): void => {
  // Guest sessions always use the model in their binding.
};

const bindingSchema = z.object({
  baseUrl: z.literal("/api/eve-guest").optional(),
  credential: z.string(),
  expiresAt: z.number(),
  sessionId: z.string(),
});
type Binding = Readonly<z.infer<typeof bindingSchema>> & {
  readonly firstMessage: string;
  readonly modelId: string;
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
// While the catalog loads, keep the built-in display name and preserve custom IDs.
const guestModelLabel = (id: string) =>
  id.split("/").at(-1) === "gpt-5-nano" ? "GPT-5 nano" : id;

const GuestConversationView = ({
  messages,
  modelId,
  Picker,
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
  readonly messages: ChatTranscriptProps["messages"];
  readonly modelId: string;
  readonly Picker: ComponentType<TurnModelPickerProps>;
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
    <ChatTranscript
      messages={messages}
      modelId={modelId}
      showLastActions={!busy}
    >
      {busy && (
        <output className="text-muted-foreground text-sm">Responding…</output>
      )}
    </ChatTranscript>
    <div className="mx-auto w-full max-w-3xl p-4">
      {hasText(failure) && <GuestFailure message={failure} />}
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
            fallbackModelName={guestModelLabel(modelId)}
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
  Picker,
  binding,
  initialDraft,
}: {
  readonly binding: Binding;
  readonly Picker: ComponentType<TurnModelPickerProps>;
  readonly initialDraft: string;
}): ReactJSX.Element => {
  const agent = useEveAgent({
    baseUrl: binding.baseUrl,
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
    } catch {
      setCommandError("Check the chat before sending again.");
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
      void endSessionOnUnload(binding);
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
    (agent.error ||
    (latestTurn?.type === "turn.settled" && latestTurn.data.error)
      ? "Reply interrupted. Please try again."
      : undefined);
  return (
    <GuestConversationView
      Picker={Picker}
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
  Picker,
  busy,
  error,
  draft,
  onDraftChange,
  onSend,
}: {
  readonly modelId: string;
  readonly Picker: ComponentType<TurnModelPickerProps>;
  readonly busy: boolean;
  readonly error?: string;
  readonly draft: string;
  readonly onDraftChange: (draft: string) => void;
  readonly onSend: () => void;
}): ReactJSX.Element => (
  <ChatWelcomeView>
    {hasText(error) && <GuestFailure message={error} />}
    <EveComposer
      autoFocus
      modelPicker={
        <Picker
          disabled
          value={modelId}
          onChange={keepGuestModel}
          fallbackModelName={guestModelLabel(modelId)}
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
const GuestChatScreen = ({
  Picker,
}: {
  readonly Picker: ComponentType<TurnModelPickerProps>;
}): ReactJSX.Element => {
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
        void endSessionOnUnload(created);
        return;
      }
      setBinding(created);
    } catch {
      if (generation.current !== currentGeneration) {
        return;
      }
      setCommandError("Could not start chat. Please try again.");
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
        void endSessionOnUnload(binding);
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
          Picker={Picker}
          binding={binding}
          initialDraft={draft}
          key={binding.sessionId}
        />
      ) : (
        <GuestWelcomeView
          Picker={Picker}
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
