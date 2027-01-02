import { conversationOf } from "eve/client";
import "../../registry/visual/setup";
import type * as EveClient from "eve/client";
import type { Answer } from "eve/events";
import { MotionGlobalConfig } from "motion/react";
import { useCallback, useMemo, useState } from "react";
import type { AnchorHTMLAttributes } from "react";
import superjson, { serialize } from "superjson";
import { afterEach, beforeEach, vi } from "vitest";

import type * as QueryClientModule from "@/trpc/query-client";

// The registry's visual harness: the app's globals.css with Tailwind scanning the
// app tree, the Geist faces next/font would load, and the motion freeze.
import { FREEZE_MOTION_CSS } from "../../registry/src/tools/_shared/visual";
import { catalogModels, chatsIn } from "./fixtures";
import { TrpcFixtureError, route } from "./route";

const freeze = document.createElement("style");
freeze.textContent = FREEZE_MOTION_CSS;
document.head.append(freeze);
// Motion animates height and scroll in JavaScript, where the CSS freeze cannot reach.
MotionGlobalConfig.skipAnimations = true;
// The root layout's <body> class, which renderRoute mounts inside of.
document.body.classList.add("antialiased");

// Shortcut labels follow the platform ("Cmd" on a Mac, "Ctrl" elsewhere). Report the one CI
// captures on, so a capture made on a laptop matches the baseline.
beforeEach(() => {
  vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
});

// There is no RSC renderer in the browser, so React renders the route files' async server
// components on the client and reports each one; the output is the same tree.
const clientRenderedServerComponent =
  /is an async Client Component|suspended by an uncached promise/u;
const consoleError = console.error;
console.error = (...args: unknown[]) => {
  if (!clientRenderedServerComponent.test(String(args[0]))) {
    consoleError(...args);
  }
};

/* oxlint-disable typescript/promise-function-async -- These doubles stand in for server reads, auth and fetch, which callers await; they answer from fixtures without I/O, and eslint/require-await rejects an async callback with nothing to await. */
vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  revalidateTag: () => null,
  unstable_cache: <T,>(fn: T) => fn,
}));

// The pages that opt out of prerendering wait on `connection()`; a test is always a live request.
vi.mock("next/server", () => ({ connection: () => Promise.resolve() }));

vi.mock("next/headers", () => ({
  cookies: () =>
    Promise.resolve({
      get: (name: string) => {
        const value = route.cookies[name];
        return value === undefined ? undefined : { name, value };
      },
    }),
  headers: () => Promise.resolve(new Headers()),
}));

vi.mock("next/navigation", () => {
  const router = {
    back: () => null,
    forward: () => null,
    prefetch: () => null,
    push: () => null,
    refresh: () => null,
    replace: () => null,
  };
  return {
    notFound: () => {
      throw new Error(`notFound() on ${route.path}`);
    },
    redirect: (href: string) => {
      throw new Error(`redirect(${href}) on ${route.path}`);
    },
    useParams: () => route.params,
    usePathname: () => route.path,
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams(route.search),
    useSelectedLayoutSegment: () => null,
  };
});

vi.mock("next/link", () => ({
  __esModule: true,
  default: ({
    href,
    prefetch: _prefetch,
    ...props
  }: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
    href: string | { pathname: string };
    prefetch?: boolean;
  }) => (
    <a href={typeof href === "string" ? href : href.pathname} {...props}>
      {props.children}
    </a>
  ),
}));

vi.mock("@/lib/auth", () => ({
  getAppSession: () => Promise.resolve(route.session),
}));

vi.mock("@/lib/auth-client", () => ({
  default: {
    // Handing the session to the desktop app never settles in a test, so the page stays mid-transfer.
    electron: { transferUser: () => Promise.withResolvers().promise },
    getLastUsedLoginMethod: () => route.lastLoginMethod,
    getSession: () => Promise.resolve({ data: route.session }),
    useSession: () => ({ data: route.session, error: null, isPending: false }),
  },
}));

vi.mock("@/chatjs/plugins/desktop/desktop-auth-client", () => ({
  default: {
    electron: { transferUser: () => Promise.withResolvers().promise },
    ensureElectronRedirect: () => null,
    useSession: () => ({ data: route.session, error: null, isPending: false }),
    getSession: () => Promise.resolve({ data: route.session }),
  },
}));

vi.mock("@/lib/db/eve-creation", () => ({
  getEveCreation: () => Promise.resolve(route.server.conversation),
}));
vi.mock("@/lib/conversations/chat-bootstrap", () => ({
  loadChatBootstrap: () => Promise.resolve(undefined),
}));

vi.mock("@/lib/db/eve-queries", () => ({
  getEveChatPageConversation: () => Promise.resolve(route.server.conversation),
  listEveConversations: (
    _ownerId: string,
    input?: { projectId?: string | null; surface?: "sidebar" | "all" }
  ) => Promise.resolve(chatsIn(route.server.conversations, input)),
}));

vi.mock("@/chatjs/plugins/projects/database/project-queries", () => ({
  getProjectById: () => Promise.resolve(route.server.project),
}));

vi.mock("@/chatjs/plugins/sharing/public-conversation", () => ({
  getPublicEveTranscript: () => Promise.resolve(route.server.transcript),
}));

// A replayed transcript accepts no new turns.
const idle = () => Promise.resolve();

// Page fixtures supply native projected messages, independently of runtime reducer tests.
const projections = vi.hoisted(
  () =>
    new WeakMap<
      readonly EveClient.SessionStreamEvent[],
      readonly EveClient.EveMessage[]
    >()
);
vi.mock("eve/client", async (importOriginal) => {
  const original = await importOriginal<typeof EveClient>();
  return {
    ...original,
    conversationOf: (events: readonly EveClient.SessionStreamEvent[]) => ({
      ...original.conversationOf(events),
      ...(projections.has(events) ? { messages: projections.get(events) } : {}),
    }),
  };
});

// EVE streams a session's events from its server; a page test replays a finished transcript. The
// native data stays stable between events, but the real hook returns a new wrapper on every render.
vi.mock("eve/react", () => {
  const statuses = { ready: "idle", streaming: "busy", resuming: "resuming" };
  let histories = new WeakMap<
    readonly EveClient.SessionStreamEvent[],
    EveClient.ConversationState
  >();
  // One empty list per session, so a session with no transcript keeps its own agent across renders.
  let noTranscripts = new Map<string, readonly EveClient.EveMessage[]>();
  beforeEach(() => {
    histories = new WeakMap();
    noTranscripts = new Map();
  });
  const emptyTranscript = (
    sessionId: string
  ): readonly EveClient.EveMessage[] => {
    const existing = noTranscripts.get(sessionId);
    if (existing) {
      return existing;
    }
    const created: readonly EveClient.EveMessage[] = [];
    noTranscripts.set(sessionId, created);
    return created;
  };
  return {
    useEveAgent: ({
      initialSession,
      onEvent,
    }: {
      initialSession?: { sessionId: string };
      onEvent?: (event: EveClient.SessionStreamEvent) => void;
    }) => {
      const sessionId = initialSession?.sessionId ?? "";
      // Sessions may share identical transcripts. Each mounted hook owns its own cursor and actions.
      const agents = useMemo(
        () => new WeakMap<readonly EveClient.EveMessage[], object>(),
        []
      );
      const [resuming, setResuming] = useState(false);
      const resume = useCallback(async () => {
        if (!route.agentResume) {
          return;
        }
        setResuming(true);
        try {
          await route.agentResume();
        } finally {
          setResuming(false);
        }
      }, []);
      if (onEvent) {
        route.agentEventHandlers.set(sessionId, onEvent);
      }
      const events = route.events[sessionId] ?? [];
      let history = histories.get(events);
      if (!history) {
        history = conversationOf(events);
        histories.set(events, history);
      }
      const messages =
        route.transcripts[sessionId] ??
        (events.length > 0 ? history.messages : emptyTranscript(sessionId));
      projections.set(events, messages);
      const liveMessages = route.liveTranscripts[sessionId] ?? messages;
      const agent = agents.get(liveMessages) ?? {
        cancel: idle,
        ...history,
        messages: liveMessages,
        error:
          typeof route.agentError === "string"
            ? new Error(route.agentError)
            : (route.agentError ?? undefined),
        events,
        prewarm: idle,
        newSession: () => {
          // Replay fixtures never create native sessions.
        },
        follow: () => {
          // Replay fixtures do not attach live streams.
        },
        clear: idle,
        compact: idle,
        end: idle,
        respond: (answers: readonly Answer[]) => {
          route.agentAnswers.push(...answers);
          return idle();
        },
        resume,
        send: idle,
        session: initialSession,
      };
      agents.set(liveMessages, agent);
      return {
        ...agent,
        status: resuming ? "resuming" : statuses[route.agentStatus],
      };
    },
  };
});

// Keep the fixture's configured models independent of local builder selections.
vi.mock("@/lib/model-policy", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/model-policy")>();
  return {
    ...original,
    modelPolicy: {
      ...original.modelPolicy,
      model: "google/gemini-2.5-flash-lite",
      get modelIds(): readonly string[] {
        return (
          route.server.modelIds ?? [
            "google/gemini-2.5-flash-lite",
            "openai/gpt-5-nano",
            "openai/gpt-5-mini",
            "anthropic/claude-sonnet-4",
          ]
        );
      },
    },
  };
});

vi.mock("@/lib/ai/models", () => ({
  fetchModels: () =>
    route.server.modelDiscoveryError
      ? Promise.reject(route.server.modelDiscoveryError)
      : Promise.resolve(catalogModels),
}));

// A page that preloads a query awaits it once on the server. React re-runs that page here, and a
// failed query refetches on every run, so it would never settle; the client components fetch the
// same data on mount, so the preload only has to start.
vi.mock("@/chatjs/shared/chat/preload-query", () => ({
  preloadQuery: (pending: Promise<unknown>) => {
    void (async (): Promise<void> => {
      try {
        await pending;
      } catch {
        // The client query fetches again and shows the failure.
      }
    })();
    return Promise.resolve();
  },
}));

// One client per request, as on the server. A page that makes its own client runs once there, but
// React re-runs it on every retry here; a new client each time would refetch forever.
vi.mock("@/trpc/query-client", async (importOriginal) => {
  const original = await importOriginal<typeof QueryClientModule>();
  let requestClient: ReturnType<typeof original.makeQueryClient> | undefined;
  beforeEach(() => {
    requestClient = undefined;
  });
  return {
    makeQueryClient: () => {
      if (!requestClient) {
        requestClient = original.makeQueryClient();
        // A failing query shows its error once retries run out; skip the backoff.
        requestClient.setDefaultOptions({
          ...requestClient.getDefaultOptions(),
          queries: {
            ...requestClient.getDefaultOptions().queries,
            retry: false,
          },
        });
        route.queryClients.add(requestClient);
      }
      return requestClient;
    },
  };
});

// Server prefetches go through the same fixtures as the browser client, then hydrate as in Next.
vi.mock("@/trpc/server", async () => {
  const { dehydrate, HydrationBoundary } =
    await import("@tanstack/react-query");
  const { createTRPCClient, httpBatchLink } = await import("@trpc/client");
  const { createTRPCOptionsProxy } = await import("@trpc/tanstack-react-query");
  const { makeQueryClient } = await import("@/trpc/query-client");
  let queryClient = makeQueryClient();
  beforeEach(() => {
    queryClient = makeQueryClient();
  });
  const getQueryClient = () => queryClient;
  return {
    HydrateClient: ({ children }: { children: React.ReactNode }) => (
      <HydrationBoundary state={dehydrate(queryClient)}>
        {children}
      </HydrationBoundary>
    ),
    getQueryClient,
    trpc: createTRPCOptionsProxy({
      client: createTRPCClient({
        links: [httpBatchLink({ transformer: superjson, url: "/api/trpc" })],
      }),
      queryClient: getQueryClient,
    }),
  };
});

const isResolver = (fixture: unknown): fixture is (input: unknown) => unknown =>
  typeof fixture === "function";

// The input a batched tRPC request sends for its `index`th procedure.
const inputAt = (batch: unknown, index: number): unknown => {
  if (typeof batch !== "object" || batch === null) {
    return undefined;
  }
  const entry: unknown = Reflect.get(batch, index);
  return typeof entry === "object" && entry !== null
    ? Reflect.get(entry, "json")
    : undefined;
};

const answer = (path: string, input: unknown) => {
  const fixture = route.trpc[path];
  const data = isResolver(fixture) ? fixture(input) : fixture;
  if (!Object.hasOwn(route.trpc, path)) {
    route.missingFixtures.add(path);
  }
  if (!Object.hasOwn(route.trpc, path) || data instanceof TrpcFixtureError) {
    const error =
      data instanceof TrpcFixtureError
        ? data
        : new TrpcFixtureError(
            "INTERNAL_SERVER_ERROR",
            `No visual fixture for ${path}`
          );
    return { error: serialize(error.toResponse(path)) };
  }
  return { result: { data: serialize(data) } };
};

const browserFetch = globalThis.fetch;
beforeEach(() => {
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(
      input instanceof Request ? input.url : String(input),
      location.href
    );
    if (!url.pathname.startsWith("/api/trpc/")) {
      return browserFetch(input, init);
    }
    const paths = url.pathname.slice("/api/trpc/".length).split(",");
    const batch: unknown = JSON.parse(
      typeof init?.body === "string"
        ? init.body
        : (url.searchParams.get("input") ?? "{}")
    );
    return Promise.resolve(
      Response.json(
        paths.map((path, index) => answer(path, inputAt(batch, index)))
      )
    );
  });
});

/* oxlint-enable typescript/promise-function-async */

// renderRoute turns off the SDK's end-of-test capture, whose order against this hook is not
// fixed, and captures every variant here instead, after the test body.
afterEach(async ({ task }) => {
  if (task.result?.state !== "fail") {
    // Load the app providers after each suite has registered its module fixtures.
    const { captureVariants } = await import("./render");
    await captureVariants();
  }
  // Checked after the captures, which re-render the page and can call more procedures.
  if (route.missingFixtures.size > 0) {
    throw new Error(
      `No visual fixture for ${[...route.missingFixtures].join(", ")}`
    );
  }
});
