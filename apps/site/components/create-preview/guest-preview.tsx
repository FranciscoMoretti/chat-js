"use client";

import type { ComponentType } from "react";
import type { TurnModelPickerProps } from "../../../chat/chatjs/core/chat/turn-model-picker";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ChatModelsContext } from "../../../chat/components/chat/model-catalog";
import { guestPreviewCatalog } from "./preview-runtime";
import { SessionContext } from "../../../chat/providers/session-context";
import { Plugins } from "../../../chat/chatjs/core/ui/slots";
import { NavigationContext } from "../../../chat/components/navigation-context";
import { ChatApplication } from "../../../chat/components/chat/chat-application";
import {
  GuestChatLayout,
  GuestConversationView,
  GuestWelcomeView,
} from "../../../chat/chatjs/plugins/guest-chat/auth/signed-out";
import { GATEWAY_MODEL_DEFAULTS } from "../../../../packages/registry/src/gateways/defaults";
import type { ReadonlyEveMessage } from "../../../chat/lib/eve/readonly-message-types";

const guestSession = { data: null, isPending: false };
const guestHistory = { ownerId: undefined, history: undefined };
const noPlugins: readonly never[] = [];

const signIn = () => {
  toast.info("Sign-in is available in the installed app.");
};

export const GuestPreview = ({
  direction,
  Picker,
  gateway,
  theme,
  onThemeChange,
}: {
  readonly Picker: ComponentType<TurnModelPickerProps>;
  readonly direction: "ltr" | "rtl";
  readonly gateway: string | undefined;
  readonly theme: string | undefined;
  readonly onThemeChange: (theme: string) => void;
}) => {
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<readonly ReadonlyEveMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const timer = useRef<number | null>(null);
  // External gateway code never runs in Create. Use the preview fixture for those URLs.
  const defaults =
    Object.entries(GATEWAY_MODEL_DEFAULTS).find(
      ([id]) => id === gateway
    )?.[1] ?? GATEWAY_MODEL_DEFAULTS.vercel;
  const modelId = defaults.roles.guest ?? defaults.roles.light;

  const stop = () => {
    window.clearTimeout(timer.current ?? 0);
    timer.current = null;
    setBusy(false);
  };

  useEffect(() => {
    const reset = () => {
      window.clearTimeout(timer.current ?? 0);
      timer.current = null;
      setBusy(false);
      setMessages([]);
      setDraft("");
    };
    window.addEventListener("chatjs:new-chat", reset);
    return () => {
      window.removeEventListener("chatjs:new-chat", reset);
      window.clearTimeout(timer.current ?? 0);
    };
  }, []);

  const send = (text: string) => {
    if (!text || timer.current !== null) {
      return;
    }
    setDraft("");
    setMessages((previous) => [
      ...previous,
      {
        id: `guest-${previous.length}`,
        role: "user",
        parts: [{ type: "text", state: "done", text }],
      },
    ]);
    setBusy(true);
    timer.current = window.setTimeout(() => {
      setMessages((previous) => [
        ...previous,
        {
          id: `guest-${previous.length}`,
          role: "assistant",
          parts: [
            {
              type: "text",
              state: "done",
              text: "This is a sample guest reply. In your app, visitors can chat before signing in.",
            },
          ],
        },
      ]);
      stop();
    }, 700);
  };

  const content = (
    <SessionContext value={guestSession}>
      <Plugins plugins={noPlugins}>
        <NavigationContext
          value={{
            activeId: null,
            navigate: (href) => {
              if (href === "/login") {
                signIn();
              }
            },
          }}
        >
          <ChatApplication
            frame={{
              defaultOpen: false,
              "data-testid": "guest-preview",
              className:
                "create-chat-preview bg-background text-foreground flex h-dvh min-h-0 w-full text-sm",
            }}
            sidebar={{
              direction,
              history: guestHistory,
              account: {
                user: undefined,
                isPending: false,
                theme,
                onThemeChange,
                onSignIn: signIn,
                onSignOut: signIn,
              },
            }}
          >
            <GuestChatLayout>
              {messages.length === 0 ? (
                <GuestWelcomeView
                  Picker={Picker}
                  modelId={modelId}
                  busy={busy}
                  draft={draft}
                  onDraftChange={setDraft}
                  onSend={() => {
                    send(draft.trim());
                  }}
                />
              ) : (
                <GuestConversationView
                  Picker={Picker}
                  modelId={modelId}
                  messages={messages}
                  busy={busy}
                  expired={false}
                  draft={draft}
                  onDraftChange={setDraft}
                  onSend={send}
                  onStop={stop}
                />
              )}
            </GuestChatLayout>
          </ChatApplication>
        </NavigationContext>
      </Plugins>
    </SessionContext>
  );

  return (
    <ChatModelsContext value={guestPreviewCatalog(modelId)}>
      {content}
    </ChatModelsContext>
  );
};
