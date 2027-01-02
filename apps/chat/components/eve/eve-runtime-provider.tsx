"use client";

import { hasText } from "@/components/text-value";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { conversationOf } from "eve/client";
import type { SessionStreamEvent } from "eve/client";
import { useEveAgent } from "eve/react";
import { usePathname, useSearchParams } from "next/navigation";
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
import { ChatLoadingShell } from "@/components/chat-loading-shell";
import { openingBranch } from "@/lib/eve/conversation-navigation";
import { LogicalChat } from "@/lib/eve/logical-chat";
import { eveMessageTitle } from "@/lib/eve/message-input";
import {
  projectEveMessageDisplay,
  withDeliveryIds,
} from "@/lib/eve/message-display";
import {
  hasPendingCreation,
  readCreationFollowUp,
  saveCreationFollowUp,
} from "@/lib/conversations/pending-create";
import { followEveConversation } from "@/lib/eve/follow-conversation";
import { creationPath } from "@/lib/conversations/creation-storage";
import { pendingEveMetadataMutations } from "@/lib/eve/optimistic-metadata";
import type { ReadonlyReactNode } from "@/lib/readonly-react-node";
import { useTRPC } from "@/trpc/react";

import { EveChatHeader } from "./eve-chat-header";
import { EveConversation } from "./eve-conversation";
import { ThinkingMessage } from "../thinking-message";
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
  const seed = useMemo(
    () => controller.seed(branchId, sessionId),
    [controller, branchId, sessionId]
  );
  useEffect(
    () => () => {
      controller.detach(branchId, sessionId);
    },
    [controller, branchId, sessionId]
  );
  const agent = useEveAgent({
    baseUrl: "/api",
    followWhile: followEveConversation,
    ...seed,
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
    return projectEveMessageDisplay(
      { messages: withDeliveryIds(agent.messages, confirmed) },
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
  const destination = snapshot.destination ?? snapshot.branchId;
  useEffect(() => {
    if (!active || globalThis.location.pathname !== `/chat/${runtime.chatId}`) {
      return;
    }
    const url = new URL(globalThis.location.href);
    if (
      url.searchParams.get("branch") === destination ||
      (snapshot.branches.length === 1 && !url.searchParams.has("branch"))
    ) {
      return;
    }
    url.searchParams.set("branch", destination);
    globalThis.history.replaceState(globalThis.history.state, "", url);
  }, [active, runtime.chatId, destination, snapshot.branches.length]);
  const observed = runtime.controller.observers(active);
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
          observed.has(branch.id) &&
          hasText(branch.sessionId) && (
            <NativeObserver
              key={branch.sessionId}
              controller={runtime.controller}
              branchId={branch.id}
              sessionId={branch.sessionId}
              selected={active && branch.id === destination}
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
            <ChatLoadingShell header={<EveChatHeader {...header} />}>
              {family.error ? (
                <ChatLoadFailure />
              ) : (
                runtime.operation &&
                snapshot.branchId === runtime.id && (
                  <div className="flex flex-col gap-8">
                    <EveInitialMessage message={runtime.operation.message} />
                    <ThinkingMessage />
                  </div>
                )
              )}
            </ChatLoadingShell>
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
  request: Readonly<Pick<OpenRequest, "operation" | "ownerId">>
): void => {
  const target = `/chat/${chatId}`;
  const creating =
    hasText(request.operation?.operationId) &&
    source === creationPath(request.ownerId, request.operation.operationId);
  if (source === target && !creating) {
    return;
  }
  // Register the address with Next only when the runtime can take over.
  // A replay of a pre-migration operation can return its original saved ID.
  globalThis.history[navigate && !creating ? "pushState" : "replaceState"](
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
  const [entry, setEntry] = useState<
    Pick<React.ContextType<typeof NewChatContext>, "historyMode" | "revision">
  >({
    revision: 0,
    historyMode: "pushState",
  });
  const home = useMemo(
    () => ({
      ...entry,
      isCurrent: () => navigation.current === entry.revision,
    }),
    [entry, navigation]
  );
  useEffect(() => {
    const startFresh = (event: Event): void => {
      const traversal = event.type === "popstate";
      if (traversal && globalThis.location.pathname !== "/") {
        return;
      }
      // Preserve the initial home entry. A New Chat opened from a conversation
      // already added an entry, so its first send fills that slot.
      navigation.current += 1;
      setEntry({
        revision: navigation.current,
        historyMode:
          !traversal && globalThis.location.pathname.startsWith("/chat/")
            ? "replaceState"
            : "pushState",
      });
    };
    globalThis.addEventListener("chatjs:new-chat", startFresh);
    globalThis.addEventListener("popstate", startFresh);
    return () => {
      globalThis.removeEventListener("chatjs:new-chat", startFresh);
      globalThis.removeEventListener("popstate", startFresh);
    };
  }, [navigation]);
  const resolveFamily = useCallback(
    async (request: OpenRequest, bootstrap: OpenRequest["bootstrap"]) => {
      if (bootstrap) {
        return {
          identity: { chatId: bootstrap.family.chatId, title: request.title },
          family: bootstrap.family,
        };
      }
      const identity = await queryClient.query(
        trpc.eve.get.queryOptions({ id: request.id })
      );
      const family = await queryClient.query({
        ...trpc.eve.branches.queryOptions({ id: identity.chatId }),
        staleTime: 0,
      });
      return { identity, family };
    },
    [queryClient, trpc]
  );
  const open = useCallback(
    async (
      { getFollowUpDraft, stillSelected, bootstrap, ...request }: OpenRequest,
      navigate = true
    ) => {
      const startedAt = navigation.current;
      const source = globalThis.location.pathname;
      const direct = navigate || isExactBranchRoute(request, navigate, source);
      const { identity, family } = await resolveFamily(request, bootstrap);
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
      const pendingSource = direct
        ? undefined
        : family.branches
            .toSorted(
              (left, right) =>
                Number(right.id === request.id) - Number(left.id === request.id)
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
          direct
            ? request.id
            : openingBranch(
                family.branches,
                request.id,
                request.requestedBranch ?? null,
                pendingSource?.id
              )
        );
      controller.setBranches(family.branches, family.promptGroups);
      if (!existing && bootstrap) {
        controller.hydrate(bootstrap.branchId, bootstrap.snapshot);
        queryClient.setQueryData(
          trpc.eve.branches.queryKey({ id: identity.chatId }),
          bootstrap.family
        );
      }
      if (existing && direct) {
        controller.selectBranch(request.id, undefined, request.edit);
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
      showChat(identity.chatId, source, navigate, request);
    },
    [queryClient, trpc, registry, navigation, resolveFamily]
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
  bootstrap,
}: OpenRequest & {
  readonly creationOperationId: string;
}): ReactJSX.Element => {
  const open = useEveRuntime();
  const requestedBranch = useSearchParams().get("branch");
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
        await open(
          { chatId, id, ownerId, sessionId, title, requestedBranch, bootstrap },
          false
        );
      } catch {
        setFailed(true);
      }
    };
    void registerRoute();
  }, [
    open,
    id,
    sessionId,
    ownerId,
    chatId,
    title,
    creationOperationId,
    bootstrap,
    requestedBranch,
  ]);
  if (failed) {
    return <ChatLoadFailure />;
  }
  return <ChatLoadingShell />;
};
export { EveRuntimeProvider, EveRuntimeRoute };
