"use client";

import type { Answer } from "eve/events";

import { hasText } from "@/components/text-value";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { conversationOf } from "eve/client";
import type {
  EveMessage,
  EveMessagePart,
  SessionStreamEvent,
} from "eve/client";
import { useEveAgent } from "eve/react";
import { usePathname } from "next/navigation";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { JSX as ReactJSX } from "react";

import { MessageFailure } from "./eve-chat-error";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { LogicalChat } from "@/lib/eve/logical-chat";
import { eveMessageTitle } from "@/lib/eve/message-input";
import { projectEveMessageDisplay } from "@/lib/eve/message-display";
import { pendingChatPath } from "@/lib/conversations/creation-storage";
import {
  hasPendingCreation,
  readCreationFollowUp,
  saveCreationFollowUp,
} from "@/lib/conversations/pending-create";
import { followEveConversation } from "@/lib/eve/follow-conversation";
import { pendingEveMetadataMutations } from "@/lib/eve/optimistic-metadata";
import type { ReadonlyReactNode } from "@/lib/readonly-react-node";
import { useTRPC } from "@/trpc/react";

import { EveChatHeader } from "./eve-chat-header";
import { EveConversation } from "./eve-conversation";
import { EveInitialMessage } from "./eve-initial-message";
import {
  EveLogicalContext,
  EveRuntimeContext,
  NewChatContext,
  useEveRuntime,
} from "./eve-logical-context";
import type { OpenRequest } from "./eve-logical-context";
import { handoffEveComposerDraft } from "./use-eve-composer-draft";

type Runtime = Omit<OpenRequest, "getFollowUpDraft"> & {
  chatId: string;
  controller: LogicalChat;
};

const partInteraction = (part: EveMessagePart) => {
  if (part.type === "tool") {
    return part.interaction;
  }
  return part.type === "interaction" ? part : undefined;
};

const withLiveAnswers = (
  confirmed: readonly EveMessage[],
  live: readonly EveMessage[]
): readonly EveMessage[] => {
  const answers = new Map<string, Answer>();
  for (const message of live) {
    for (const part of message.parts) {
      const interaction = partInteraction(part);
      if (interaction?.status === "open" && interaction.answer !== undefined) {
        answers.set(interaction.interactionId, interaction.answer);
      }
    }
  }
  if (answers.size === 0) {
    return confirmed;
  }
  return confirmed.map((message) => ({
    ...message,
    parts: message.parts.map((part) => {
      const interaction = partInteraction(part);
      if (interaction?.status !== "open" || interaction.answer !== undefined) {
        return part;
      }
      const answer = answers.get(interaction.interactionId);
      if (answer === undefined) {
        return part;
      }
      return part.type === "tool"
        ? { ...part, interaction: { ...interaction, answer } }
        : { ...interaction, type: "interaction", answer };
    }),
  }));
};

const NativeObserver = ({
  controller,
  branchId,
  sessionId,
  selected,
}: {
  readonly controller: LogicalChat;
  readonly branchId: string;
  readonly sessionId: string;
  readonly selected: boolean;
}): null => {
  const queryClient = useQueryClient();
  const trpc = useTRPC();
  const display = useQuery(trpc.eve.messageDisplay.queryOptions({ sessionId }));
  const agent = useEveAgent({
    baseUrl: "/api",
    followWhile: followEveConversation,
    initialSession: { sessionId, streamIndex: 0 },
    onEvent: (event: SessionStreamEvent) => {
      if (event.type === "turn.settled") {
        void queryClient.invalidateQueries({
          predicate: (query) => query.meta?.refreshOnTurnEnd === true,
        });
      }
      if (
        event.type === "turn.settled" &&
        event.data.outcome === "completed" &&
        pendingEveMetadataMutations(queryClient) === 0
      ) {
        void queryClient.invalidateQueries({
          queryKey: trpc.eve.get.pathKey(),
        });
        void queryClient.invalidateQueries({
          queryKey: trpc.eve.list.pathKey(),
        });
        void queryClient.invalidateQueries({
          queryKey: trpc.eve.messageDisplay.queryKey({ sessionId }),
        });
      }
    },
    resume: true,
  });
  const { resume, status } = agent;
  useEffect(() => {
    const refreshSelected = async (): Promise<void> => {
      if (
        !selected ||
        status !== "idle" ||
        document.visibilityState !== "visible"
      ) {
        return;
      }
      try {
        await resume();
      } catch {
        // The native agent exposes the error in its snapshot for the UI.
      }
    };
    const refresh = (): void => {
      void refreshSelected();
    };
    // Refresh only the visible selected branch; do not retain idle streams.
    const interval = globalThis.setInterval(refresh, 10_000);
    globalThis.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      globalThis.clearInterval(interval);
      globalThis.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [selected, status, resume]);
  // The native hook returns a fresh wrapper on render. Project only when its
  // contents change, otherwise observe() publishes a new snapshot indefinitely.
  const displayedData = useMemo(() => {
    // The hook retains local submission IDs after delivery. Branch boundaries
    // must use the same durable IDs as the server's event projection.
    const confirmed = conversationOf(agent.events).messages;
    const pending = agent.messages.filter(
      (message) => message.metadata?.optimistic
    );
    return projectEveMessageDisplay(
      // Attach the native hook's immediate answers to confirmed parts by interaction ID.
      { messages: [...withLiveAnswers(confirmed, agent.messages), ...pending] },
      agent.events,
      display.data ?? []
    );
  }, [agent.messages, agent.events, display.data]);
  useEffect(() => {
    controller.observe(branchId, {
      ...agent,
      messages: displayedData.messages,
    });
  }, [agent, displayedData, controller, branchId]);
  return null;
};

const RuntimeSlot = ({
  runtime,
  active,
}: {
  readonly runtime: Runtime;
  readonly active: boolean;
}): ReactJSX.Element => {
  const trpc = useTRPC();
  const identity = useQuery(trpc.eve.get.queryOptions({ id: runtime.chatId }));
  const family = useQuery(
    trpc.eve.branches.queryOptions({ id: runtime.chatId })
  );
  const snapshot = useSyncExternalStore(
    runtime.controller.subscribe,
    runtime.controller.getSnapshot,
    runtime.controller.getSnapshot
  );
  useEffect(() => {
    if (family.data) {
      runtime.controller.setBranches(
        family.data.branches,
        family.data.promptGroups
      );
    }
  }, [family.data, runtime.controller]);
  useEffect(() => {
    runtime.controller.setVisible(active);
  }, [active, runtime.controller]);
  const context = useMemo(
    () => ({
      controller: runtime.controller,
      ownerId: runtime.ownerId,
      snapshot,
    }),
    [runtime.controller, runtime.ownerId, snapshot]
  );
  const selected = snapshot.branches.find(
    (branch: { readonly id: string }) => branch.id === snapshot.branchId
  );
  const agent = snapshot.agents.get(snapshot.branchId);
  const header = {
    chatId: runtime.chatId,
    branchId: snapshot.branchId,
    fallbackTitle:
      identity.data?.title ??
      runtime.title ??
      (runtime.operation ? eveMessageTitle(runtime.operation.message) : "Chat"),
    hasMessages: snapshot.nodes.size > 0,
  };
  return (
    <>
      {snapshot.branches.map(
        (branch: { readonly sessionId: string | null; readonly id: string }) =>
          hasText(branch.sessionId) && (
            <NativeObserver
              key={branch.sessionId}
              controller={runtime.controller}
              branchId={branch.id}
              sessionId={branch.sessionId}
              selected={active && branch.id === snapshot.branchId}
            />
          )
      )}
      {active && (
        <EveLogicalContext.Provider value={context}>
          {agent && hasText(selected?.sessionId) ? (
            <EveConversation
              branchId={selected.id}
              sessionId={selected.sessionId}
              ownerId={runtime.ownerId}
              draftScopeId={runtime.chatId}
              initialMessage={
                selected.id === runtime.id
                  ? runtime.operation?.message
                  : undefined
              }
              header={header}
            />
          ) : (
            <section className="flex h-full min-h-0 flex-col">
              <EveChatHeader {...header} />
              {runtime.operation && snapshot.branchId === runtime.id && (
                <EveInitialMessage message={runtime.operation.message} />
              )}
              {family.error ? (
                <ChatLoadFailure />
              ) : (
                <div className="flex flex-1 items-center justify-center">
                  <Spinner aria-label="Loading conversation" />
                </div>
              )}
            </section>
          )}
        </EveLogicalContext.Provider>
      )}
    </>
  );
};

const showChat = (
  chatId: string,
  source: string,
  navigate: boolean,
  operationId?: string
): void => {
  const target = `/chat/${chatId}`;
  if (source === target) {
    return;
  }
  const replace =
    hasText(operationId) && source === pendingChatPath(operationId);
  globalThis.history[navigate && !replace ? "pushState" : "replaceState"](
    null,
    "",
    target
  );
};

const isExactBranchRoute = (
  request: OpenRequest,
  navigate: boolean,
  path: string
): boolean =>
  !navigate && request.id !== request.chatId && path === `/chat/${request.id}`;

const canOpen = (
  guard: (() => boolean) | undefined,
  existing: Runtime | undefined,
  family: {
    readonly branches: Parameters<LogicalChat["setBranches"]>[0];
    readonly promptGroups: Parameters<LogicalChat["setBranches"]>[1];
  }
): boolean => {
  if (!guard || guard()) {
    return true;
  }
  existing?.controller.setBranches(family.branches, family.promptGroups);
  return false;
};

/** Mounted in the layout: routes select a view; sessions belong to logical chats. */
const EveRuntimeProvider = ({
  children,
  ownerId,
}: {
  readonly children: ReadonlyReactNode;
  readonly ownerId?: string;
}): ReactJSX.Element => {
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const trpc = useTRPC();
  const [runtimes, setRuntimes] = useState<Runtime[]>([]);
  const registry = useRef(new Map<string, Runtime>());
  const navigation = useRef(0);
  const [revision, setRevision] = useState(0);
  const home = useMemo(
    () => ({ revision, isCurrent: () => navigation.current === revision }),
    [revision, navigation]
  );
  useEffect(() => {
    const startFresh = (): void => {
      // Invalidate navigation, not the server operation. Its result may
      // still be discovered through history or the sidebar.
      navigation.current += 1;
      setRevision(navigation.current);
    };
    globalThis.addEventListener("chatjs:new-chat", startFresh);
    return () => {
      globalThis.removeEventListener("chatjs:new-chat", startFresh);
    };
  }, [navigation]);
  const open = useCallback(
    async (
      { getFollowUpDraft, stillSelected, ...request }: OpenRequest,
      navigate = true
    ) => {
      const startedAt = navigation.current;
      const source = globalThis.location.pathname;
      const exactBranchRoute = isExactBranchRoute(request, navigate, source);
      // Query resolves the requested chat identity before looking up its owning runtime.
      const identity = await queryClient.query(
        trpc.eve.get.queryOptions({ id: request.id })
      );

      // Query with staleTime 0 reloads the branch family before selecting or creating a runtime.
      const family = await queryClient.query({
        ...trpc.eve.branches.queryOptions({ id: identity.chatId }),
        staleTime: 0,
      });
      if (
        startedAt !== navigation.current ||
        source !== globalThis.location.pathname
      ) {
        return;
      }
      const existing = registry.current.get(identity.chatId);
      if (!canOpen(stillSelected, existing, family)) {
        return;
      }
      // Keep unresolved requests visible on their source after a reload, even
      // when the server already created a newer branch before the response was lost.
      const pendingSource =
        navigate || exactBranchRoute
          ? undefined
          : family.branches
              .toSorted(
                (left, right) =>
                  Number(right.id === request.id) -
                  Number(left.id === request.id)
              )
              .find((branch) =>
                hasPendingCreation(sessionStorage, request.ownerId, {
                  branchId: branch.id,
                })
              );
      const controller =
        existing?.controller ??
        new LogicalChat(
          identity.chatId,
          pendingSource?.id ?? request.id,
          !navigate && !exactBranchRoute && !pendingSource
        );
      controller.setBranches(family.branches, family.promptGroups);
      if (existing && (navigate || exactBranchRoute)) {
        controller.selectBranch(request.id);
      }
      const runtime = {
        ...existing,
        ...request,
        chatId: identity.chatId,
        controller,
        title: identity.title,
      };
      const followUpDraft = getFollowUpDraft?.();
      if (hasText(followUpDraft)) {
        handoffEveComposerDraft(
          request.ownerId,
          identity.chatId,
          followUpDraft
        );
      }
      registry.current.set(identity.chatId, runtime);
      setRuntimes([...registry.current.values()]);
      showChat(
        identity.chatId,
        source,
        navigate,
        request.operation?.operationId
      );
    },
    [queryClient, trpc, registry, navigation]
  );
  const active = runtimes.find(
    (runtime: Readonly<Pick<Runtime, "ownerId" | "chatId">>) =>
      runtime.ownerId === ownerId && pathname === `/chat/${runtime.chatId}`
  );
  useEffect(() => {
    // Owner changes discard every observer; route changes do not cancel execution.
    for (const [id, runtime] of registry.current) {
      if (runtime.ownerId !== ownerId) {
        registry.current.delete(id);
      }
    }
  }, [ownerId, registry]);
  return (
    <EveRuntimeContext.Provider value={open}>
      {runtimes
        .filter(
          (runtime: Readonly<Pick<Runtime, "ownerId">>) =>
            runtime.ownerId === ownerId
        )
        .map((runtime): React.JSX.Element => (
          <RuntimeSlot
            key={`${runtime.ownerId}:${runtime.chatId}`}
            runtime={runtime}
            active={runtime === active}
          />
        ))}
      <NewChatContext.Provider value={home}>
        {!active && children}
      </NewChatContext.Provider>
    </EveRuntimeContext.Provider>
  );
};

const ChatLoadFailure = (): ReactJSX.Element => (
  <div className="flex flex-1 items-center justify-center gap-2">
    <MessageFailure message="Couldn’t load this chat." />
    <Button
      variant="outline"
      size="sm"
      onClick={() => {
        globalThis.location.reload();
      }}
    >
      Reload
    </Button>
  </div>
);

const EveRuntimeRoute = ({
  id,
  sessionId,
  ownerId,
  chatId,
  title,
  creationOperationId,
}: OpenRequest & {
  readonly creationOperationId: string;
}): ReactJSX.Element => {
  const open = useEveRuntime();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const registerRoute = async (): Promise<void> => {
      try {
        // The first response may have arrived after the user left this chat.
        const scope = { operationId: creationOperationId };
        const followUp = readCreationFollowUp(sessionStorage, ownerId, scope);
        if (hasText(chatId) && hasText(followUp)) {
          handoffEveComposerDraft(ownerId, chatId, followUp);
          saveCreationFollowUp(sessionStorage, ownerId, "", scope);
        }
        await open({ chatId, id, ownerId, sessionId, title }, false);
      } catch {
        setFailed(true);
      }
    };
    void registerRoute();
  }, [open, id, sessionId, ownerId, chatId, title, creationOperationId]);
  if (failed) {
    return <ChatLoadFailure />;
  }
  return (
    <div className="flex h-full items-center justify-center">
      <Spinner aria-label="Loading conversation" />
    </div>
  );
};
export { EveRuntimeProvider, EveRuntimeRoute };
