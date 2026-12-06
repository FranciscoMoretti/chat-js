"use client";

import { getPresetCode } from "@/vendor/shadcn-create/lib/preset-code";
import { useTheme } from "next-themes";
import { Activity, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ComponentProps } from "react";
import { decodePreset, DEFAULT_PRESET_CONFIG } from "shadcn/preset";
import { toast } from "sonner";
import {
  composerPickerChoice,
  installationSelectionSchema,
} from "../../../../packages/registry/installation";
import type { ChatSuggestionsProps } from "../../../chat/chatjs/core/chat/contracts";
import { EveResponseGroupCards } from "../../../chat/chatjs/plugins/parallel-responses/eve-response-group-cards";
import { ChatSuggestions } from "../../../chat/components/chat-slots";
import { ChatMessageEditor } from "../../../chat/components/chat/chat-message-editor";
import { ChatNavigationContext } from "../../../chat/components/chat/chat-navigation";
import { ChatSidebar } from "../../../chat/components/chat/chat-sidebar";
import { EveChatError } from "../../../chat/components/eve/eve-chat-error";
import { EveChatHeader } from "../../../chat/components/eve/eve-chat-header";
import { KeyboardShortcuts } from "../../../chat/components/keyboard-shortcuts";
import type {
  SelectedModelValue,
  UiToolName,
} from "../../../chat/lib/ai/types";
import type { DraftAttachment } from "../../../chat/lib/eve/draft";
import { attachmentDigest, draftAttachment } from "../../../chat/lib/eve/draft";
import { GuestPreview } from "./guest-preview";
import {
  modelCounts,
  selectedModelIds,
} from "../../../chat/chatjs/plugins/parallel-responses/selected-model-ids";
import {
  PreviewComposer,
  previewPickers,
  previewTurnSelection,
} from "./preview-composer";
import { useTurnModels } from "../../../chat/components/eve/use-turn-models";
import { useDefaultModel } from "../../../chat/providers/default-model-provider";
import { PreviewRuntime } from "./preview-runtime";
import { previewTools } from "./preview-tools";

import { ChatHeaderView } from "../../../chat/components/chat-header-view";
import { ChatConversationScreen } from "../../../chat/components/chat/chat-conversation-screen";
import {
  ChatWorkspace,
  ChatWorkspaceProvider,
} from "../../../chat/components/chat/chat-workspace";
import { startingInstallation } from "../create-model";
import { usePreviewDesignSystem } from "./design-system-context";
import { IconLibraryContext } from "./icons";
import { previewModels, sampleConversation } from "./preview-data";
import { galleryPreviewScene } from "./preview-capabilities";
import { PreviewImageGallery } from "./preview-image-gallery";
import { PreviewPlugins, previewSession } from "./preview-plugins";
import * as native from "./ui/base";
import { DirectionProvider as RadixDirectionProvider } from "./ui/radix/direction";
import { TooltipProvider as RadixTooltipProvider } from "./ui/radix/tooltip";
import { UiDirection as SdkDirection } from "../../../chat/providers/ui-direction.ui-sdk";

import "../../app/create/preview/preview.css";
import { previewConversation } from "./scenarios";
import type { PreviewEdit, PreviewSubmission } from "./scenarios";
import { isUiBase } from "../../../../packages/registry/ui-bases";

const RadixPreviewDirection = ({
  direction,
  children,
}: ComponentProps<typeof SdkDirection>) => (
  <RadixDirectionProvider dir={direction}>
    <RadixTooltipProvider>{children}</RadixTooltipProvider>
  </RadixDirectionProvider>
);
const previewDirections = {
  base: native.DirectionProvider,
  radix: RadixPreviewDirection,
  "ui-sdk": SdkDirection,
};

const readPreset = (code: string) =>
  decodePreset(code) ?? DEFAULT_PRESET_CONFIG;

const conversationScene = (item: string, previous = "preview-02") =>
  item === galleryPreviewScene ? previous : item;

const previewGalleryPanel = (item: string, enabled: boolean) =>
  enabled
    ? { active: item === galleryPreviewScene, content: <PreviewImageGallery /> }
    : undefined;

export const ChatPreview = () => {
  const [params, setParams] = usePreviewDesignSystem();
  const code = getPresetCode(params);
  const preset = readPreset(code);
  const { resolvedTheme, setTheme } = useTheme();
  const mode = resolvedTheme === "dark" ? "dark" : "light";
  const [installation, setInstallation] = useState(startingInstallation);
  const [guest, setGuest] = useState(false);
  const [scenario, setScenario] = useState<"ready" | "mutation-error">("ready");
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<PreviewSubmission[]>([]);
  const [attachments, setAttachments] = useState<
    readonly Readonly<DraftAttachment>[]
  >([]);
  const [selectedTool, setSelectedTool] = useState<UiToolName | null>(null);
  const [status, setStatus] = useState<"ready" | "submitted">("ready");
  const [error, setError] = useState<string>();
  const defaultModel = useDefaultModel();
  const { modelSelection, setTurnSelection } = useTurnModels(selectedModelIds);
  const [edit, setEdit] = useState<{
    id: string;
    text: string;
    selection: SelectedModelValue;
  }>();
  const choice = composerPickerChoice(installation);
  const [edits, setEdits] = useState<Record<string, PreviewEdit>>({});
  const [selectedResponses, setSelectedResponses] = useState<
    Record<string, number>
  >({});
  const nextMessageId = useRef(0);
  const attachmentGeneration = useRef(0);
  const objectUrls = useRef<string[]>([]);
  useEffect(
    () => () => {
      for (const url of objectUrls.current) {
        URL.revokeObjectURL(url);
      }
    },
    []
  );
  const stopResponse = () => {
    setStatus("ready");
  };
  const simulateResponse = () => {
    setStatus("submitted");
  };
  useEffect(() => {
    const timer =
      status === "submitted"
        ? setTimeout(() => {
            setStatus("ready");
          }, 700)
        : undefined;
    return () => {
      clearTimeout(timer);
    };
  }, [status]);

  // Reset scene-local state before rendering it; the provider-owned fixture
  // store and query cache survive scene navigation in the same iframe.
  const [scene, setScene] = useState(conversationScene(params.item));
  const nextScene = conversationScene(params.item, scene);
  if (scene !== nextScene) {
    setScene(nextScene);
    setMessages([]);
    setTurnSelection(undefined);
    setSelectedResponses({});
    setDraft("");
    setAttachments([]);
    setEdit(undefined);
    setEdits({});
    setError(undefined);
    setStatus("ready");
  }

  const availableTools = previewTools(installation.tools ?? []);

  const galleryEnabled = installation.plugins.includes("image-gallery");
  const uploads = installation.plugins.includes("attachment-uploads");
  useLayoutEffect(
    () => () => {
      attachmentGeneration.current += 1;
    },
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- Invalidate reads whenever the preview context changes.
    [scene, uploads, guest]
  );
  const welcome = scene === "preview" && messages.length === 0;
  const conversationTitle =
    scene === "preview-tools" ? "Researching an app" : sampleConversation.title;
  const direction = params.rtl ? "rtl" : "ltr";

  useEffect(() => {
    const announceReady = () => {
      window.parent.postMessage(
        { type: "chatjs:create-preview-ready" },
        window.location.origin
      );
    };
    const receive = (event: MessageEvent<unknown>) => {
      if (
        event.origin !== window.location.origin ||
        event.source !== window.parent ||
        typeof event.data !== "object" ||
        !event.data
      ) {
        return;
      }
      const message = event.data;
      if (
        "type" in message &&
        message.type === "chatjs:create-request-preview-ready"
      ) {
        announceReady();
        return;
      }
      if (
        !("type" in message) ||
        message.type !== "chatjs:create-installation" ||
        !("installation" in message)
      ) {
        return;
      }
      const selection = installationSelectionSchema.safeParse(
        message.installation
      );
      if (!selection.success) {
        return;
      }
      setInstallation(selection.data);
      setGuest(
        "guest" in message &&
          message.guest === true &&
          selection.data.plugins.includes("guest-chat")
      );
      setScenario(
        "scenario" in message && message.scenario === "mutation-error"
          ? "mutation-error"
          : "ready"
      );
      if (
        "mode" in message &&
        (message.mode === "light" || message.mode === "dark")
      ) {
        setTheme(message.mode);
      }
    };
    window.addEventListener("message", receive);
    announceReady();
    return () => {
      window.removeEventListener("message", receive);
    };
  }, [setTheme]);

  const selectScene = (item: string) => {
    if (window.parent !== window) {
      window.parent.postMessage(
        { type: "chatjs:create-select-scene", item },
        window.location.origin
      );
      return;
    }
    void setParams({ item });
  };

  const conversation = previewConversation({
    item: scene,
    plugins: installation.plugins,
    tools: availableTools,
    gateway: installation.gateway,
    submissions: messages,
    selections: selectedResponses,
    edits,
  });

  const submit = (
    text: string,
    files: readonly Readonly<DraftAttachment>[],
    modelIds: readonly string[]
  ) => {
    if (!text && files.length === 0) {
      return;
    }
    if (scenario === "mutation-error") {
      setError(
        "Sample message failed. Your draft has been kept; try again in the ready scenario."
      );
      return;
    }
    setError(undefined);
    simulateResponse();
    const id = nextMessageId.current;
    nextMessageId.current += 1;
    setMessages((previous) => [
      ...previous,
      {
        id,
        parentReplyId: conversation.replyId,
        text,
        modelIds,
        attachments: uploads ? files : [],
      },
    ]);
    setDraft("");
    attachmentGeneration.current += 1;
    setAttachments([]);
  };

  const send = (modelIds: readonly string[]) => {
    submit(draft.trim(), uploads ? attachments : [], modelIds);
  };

  const transcriptMessages = conversation.messages.map((message) =>
    message.role === "assistant"
      ? { ...message, metadata: { ...message.metadata, turnId: message.id } }
      : message
  );
  const lastMessage = transcriptMessages.at(-1);
  const completionEvents: ChatSuggestionsProps["events"] =
    status === "ready" && lastMessage?.role === "assistant"
      ? [
          {
            type: "turn.settled",
            data: { turnId: lastMessage.id, outcome: "completed" },
            meta: {
              position: { line: 1, index: 0 },
              at: "2026-01-01T00:00:00.000Z",
            },
          },
        ]
      : [];

  const content = (
    <IconLibraryContext value={preset.iconLibrary}>
      <PreviewPlugins enabled={installation.plugins} scenario={scenario}>
        <PreviewRuntime
          tools={availableTools}
          aiTitles={installation.plugins.includes("ai-titles")}
          onDeleted={() => {
            selectScene("preview");
            setMessages([]);
            setTurnSelection(undefined);
            setSelectedResponses({});
          }}
        >
          {guest && (
            <GuestPreview
              Picker={previewPickers[choice]}
              direction={direction}
              gateway={installation.gateway}
              theme={resolvedTheme}
              onThemeChange={setTheme}
            />
          )}
          <Activity mode={guest ? "hidden" : "visible"}>
            <ChatNavigationContext
              value={{
                chatId: welcome ? null : sampleConversation.id,
                navigate: (href) => {
                  if (href === "/") {
                    selectScene("preview");
                    setMessages([]);
                    setTurnSelection(undefined);
                    setSelectedResponses({});
                    setDraft("");
                    attachmentGeneration.current += 1;
                    setAttachments([]);
                    setEdit(undefined);
                    setEdits({});
                    stopResponse();
                  } else if (href === "/gallery" && galleryEnabled) {
                    selectScene(galleryPreviewScene);
                  } else if (href === "/chat/preview-tools") {
                    selectScene("preview-tools");
                  } else if (
                    href.startsWith("/chat/") ||
                    href.startsWith("/project/")
                  ) {
                    selectScene("preview-02");
                  } else {
                    toast.info(
                      "This destination is not previewed yet. It is available in the generated app."
                    );
                  }
                },
              }}
            >
              <ChatWorkspaceProvider
                className="create-chat-preview bg-background text-foreground flex h-dvh min-h-0 w-full text-sm"
                data-testid="chat-preview"
                data-base={params.base}
                data-preset={code}
                data-style={preset.style}
                data-icons={preset.iconLibrary}
                data-mode={mode}
              >
                <KeyboardShortcuts />
                <ChatWorkspace
                  alternate={previewGalleryPanel(params.item, galleryEnabled)}
                  sidebar={
                    <ChatSidebar
                      direction={direction}
                      chatId={sampleConversation.id}
                      history={{ ownerId: "preview-user", history: undefined }}
                      ownerId="preview-user"
                      onChatSelect={() => {
                        selectScene("preview-02");
                      }}
                      account={{
                        user: previewSession.data.user,
                        isPending: false,
                        theme: resolvedTheme,
                        onThemeChange: setTheme,
                        onSignIn: () => {
                          toast.info(
                            "Authentication is available in the generated app."
                          );
                        },
                        onSignOut: () => {
                          toast.info(
                            "This is a sample account; no session was signed out."
                          );
                        },
                      }}
                      onProjectSelect={() => {
                        selectScene("preview-02");
                      }}
                    />
                  }
                >
                  <ChatConversationScreen
                    branchId={scene}
                    header={
                      welcome ? (
                        <ChatHeaderView breadcrumb={null} />
                      ) : (
                        <EveChatHeader
                          chatId={sampleConversation.id}
                          branchId={sampleConversation.id}
                          fallbackTitle={conversationTitle}
                          hasMessages
                        />
                      )
                    }
                    welcome={welcome}
                    status={status}
                    messageList={{
                      branchId: sampleConversation.id,
                      messages: transcriptMessages,
                      renderResponses: (message) => {
                        const modelIds = conversation.groups.get(message.id);
                        if (!modelIds) {
                          return null;
                        }
                        return (
                          <EveResponseGroupCards
                            candidates={modelIds.map((modelId, index) => ({
                              operationId: String(index),
                              modelName:
                                previewModels.find(
                                  (model) => model.id === modelId
                                )?.name ?? modelId,
                              state: "bound",
                              status: "ready",
                              disabled: status !== "ready",
                            }))}
                            selectedOperationId={String(
                              selectedResponses[message.id] ?? 0
                            )}
                            onSelect={(id) => {
                              setTurnSelection(modelIds[Number(id)]);
                              setSelectedResponses((previous) => ({
                                ...previous,
                                [message.id]: Number(id),
                              }));
                            }}
                          />
                        );
                      },
                      suggestions: (
                        <ChatSuggestions
                          sessionId="preview-session"
                          branchId={sampleConversation.id}
                          events={completionEvents}
                          lastMessage={lastMessage}
                          disabled={status !== "ready"}
                          onSelect={(suggestion) => {
                            const selection = previewTurnSelection(
                              choice,
                              modelSelection.value,
                              defaultModel
                            );
                            submit(suggestion, [], selectedModelIds(selection));
                          }}
                        />
                      ),
                      isReadonly: false,
                      disabled: status !== "ready",
                      respond: () => {
                        /* Completed fixtures do not request input. */
                      },
                      onEdit: (message) => {
                        const groupModels = conversation.groups.get(message.id);
                        const index = transcriptMessages.findIndex(
                          (entry) => entry.id === message.id
                        );
                        const replyModel =
                          transcriptMessages[index + 1]?.metadata?.modelId;
                        setEdit({
                          id: message.id,
                          selection: groupModels
                            ? modelCounts(groupModels)
                            : (replyModel ?? defaultModel),
                          text: message.parts
                            .filter((part) => part.type === "text")
                            .map((part) => part.text)
                            .join("\n"),
                        });
                      },
                      editor: edit
                        ? {
                            messageId: edit.id,
                            disabled: status !== "ready",
                            onCancel: () => {
                              setEdit(undefined);
                            },
                            content: (
                              <ChatMessageEditor
                                error={error}
                                composer={
                                  <PreviewComposer
                                    choice={choice}
                                    value={edit.selection}
                                    onChange={(selection) => {
                                      setEdit({ ...edit, selection });
                                    }}
                                    draft={edit.text}
                                    onDraftChange={(text) => {
                                      setEdit({ ...edit, text });
                                    }}
                                    disabled={false}
                                    onSubmit={(modelIds) => {
                                      if (scenario === "mutation-error") {
                                        setError(
                                          "Sample edit failed. Your draft has been kept."
                                        );
                                        return;
                                      }
                                      const id = nextMessageId.current;
                                      nextMessageId.current += 1;
                                      setSelectedResponses((previous) => ({
                                        ...previous,
                                        [edit.id]: 0,
                                      }));
                                      setEdits((previous) => ({
                                        ...previous,
                                        [edit.id]: {
                                          id,
                                          text: edit.text,
                                          modelIds,
                                        },
                                      }));
                                      setEdit(undefined);
                                      setError(undefined);
                                      simulateResponse();
                                    }}
                                  />
                                }
                              />
                            ),
                          }
                        : undefined,
                      onRegenerate: () => {
                        simulateResponse();
                      },
                    }}
                    notices={
                      error === undefined ? undefined : (
                        <EveChatError message={error} />
                      )
                    }
                    composer={
                      <PreviewComposer
                        choice={choice}
                        {...modelSelection}
                        draft={draft}
                        onDraftChange={setDraft}
                        onSubmit={send}
                        disabled={false}
                        status={status}
                        onStop={stopResponse}
                        autoFocus={!welcome && messages.length > 0}
                        capabilities={{
                          selectedTool,
                          onToolChange: setSelectedTool,
                          files: {
                            attachments: uploads ? attachments : [],
                            setAttachments,
                            uploadQueue: [],
                            enabled: uploads,
                            busy: false,
                            errors: [],
                            enqueue: async (files) => {
                              const generation = attachmentGeneration.current;
                              const digests = await Promise.all(
                                files.map(
                                  async (file) =>
                                    await attachmentDigest(
                                      await file.arrayBuffer()
                                    )
                                )
                              );
                              if (generation !== attachmentGeneration.current) {
                                return;
                              }
                              const added = files.map((file, index) => {
                                const url = URL.createObjectURL(file);
                                objectUrls.current.push(url);
                                return draftAttachment.parse({
                                  name: file.name,
                                  contentType: file.type,
                                  digest: digests[index],
                                  url,
                                });
                              });
                              setAttachments((current) => [
                                ...current,
                                ...added,
                              ]);
                            },
                          },
                        }}
                      />
                    }
                  />
                </ChatWorkspace>
              </ChatWorkspaceProvider>
            </ChatNavigationContext>
          </Activity>
        </PreviewRuntime>
      </PreviewPlugins>
    </IconLibraryContext>
  );
  if (!isUiBase(params.base)) {
    return (
      <p role="alert">
        Choose Base UI, Radix UI, or UI SDK in Create to continue.
      </p>
    );
  }
  const Direction = previewDirections[params.base];
  return (
    <Direction direction={direction}>
      <native.TooltipProvider>{content}</native.TooltipProvider>
    </Direction>
  );
};
