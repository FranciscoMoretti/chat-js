"use client";

import { createContext, useContext, useMemo } from "react";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createTRPCClient } from "@trpc/client";
import type { AppRouter } from "../../../chat/trpc/routers/_app";
import { TRPCProvider } from "../../../chat/trpc/context";
import { SessionContext } from "../../../chat/providers/session-context";
import { Plugins } from "../../../chat/chatjs/core/ui/slots";
import { SharingEnvironmentContext } from "../../../chat/chatjs/plugins/sharing/ui/share-button";
import { createFixtureTransport } from "./fixture-transport";
import { previewClients } from "./preview-clients.generated";

const FixtureContext = createContext<ReturnType<
  typeof createFixtureTransport
> | null>(null);
export const usePreviewFixtures = () => {
  const fixture = useContext(FixtureContext);
  if (!fixture) {
    throw new Error("Preview fixtures required");
  }
  return fixture;
};

export const PreviewAppPlugins = ({
  host,
  enabled,
  children,
}: {
  readonly host: string;
  readonly enabled: readonly string[];
  readonly children: ReactNode;
}) => (
  <Plugins
    plugins={previewClients
      .filter(
        ({ host: target, plugin: { id } }) =>
          target === host &&
          (enabled.includes(id) || enabled.includes(`@chatjs/${id}`))
      )
      .map(({ plugin }) => plugin)}
  >
    {children}
  </Plugins>
);

// A copied preview link opens Create, never an unpublished production /share route.
const previewSharingEnvironment = {
  getUrl: () => {
    const url = new URL(window.parent.location.href);
    url.pathname = "/create";
    url.searchParams.set("item", "preview-02");
    url.searchParams.delete("__previewScenario");
    url.hash = "";
    return url.href;
  },
  notice:
    "Sample sharing only. Nothing is published; copied links open Create.",
};

const date = new Date("2026-01-01T00:00:00Z");
export const previewSession = {
  data: {
    user: {
      id: "preview-user",
      name: "Preview",
      email: "preview@example.invalid",
      emailVerified: true,
      createdAt: date,
      updatedAt: date,
      image: null,
    },
    session: {
      id: "preview-session",
      userId: "preview-user",
      token: "local-fixture",
      expiresAt: date,
      createdAt: date,
      updatedAt: date,
      ipAddress: null,
      userAgent: null,
    },
  },
  isPending: false,
};

export const PreviewPlugins = ({
  enabled,
  scenario,
  children,
}: {
  readonly enabled: readonly string[];
  readonly scenario: "ready" | "mutation-error";
  readonly children: ReactNode;
}) => {
  const runtime = useMemo(() => {
    const fixtures = createFixtureTransport(scenario);
    return {
      fixtures,
      queryClient: new QueryClient({
        defaultOptions: { queries: { staleTime: 60_000, retry: false } },
      }),
      client: createTRPCClient<AppRouter>({
        links: [fixtures.link],
      }),
    };
  }, [scenario]);
  return (
    <QueryClientProvider key={scenario} client={runtime.queryClient}>
      <TRPCProvider
        queryClient={runtime.queryClient}
        trpcClient={runtime.client}
      >
        <SessionContext value={previewSession}>
          <FixtureContext value={runtime.fixtures}>
            <SharingEnvironmentContext value={previewSharingEnvironment}>
              <PreviewAppPlugins host="conversation" enabled={enabled}>
                {children}
              </PreviewAppPlugins>
            </SharingEnvironmentContext>
          </FixtureContext>
        </SessionContext>
      </TRPCProvider>
    </QueryClientProvider>
  );
};
