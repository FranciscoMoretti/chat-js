import { HydrationBoundary, dehydrate } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { preloadQuery } from "@/chatjs/integrations/chat/preload-query";
import { makeQueryClient } from "@/trpc/query-client";
import { trpc } from "@/trpc/server";

// A page may stream after its layout. Only dehydrate this page's data here.
export const HydrateQuery = async ({
  children,
  load,
}: {
  readonly children: ReactNode;
  readonly load: (
    client: QueryClient,
    procedures: typeof trpc
  ) => Promise<unknown>;
}) => {
  await connection();
  const client = makeQueryClient();
  await preloadQuery(load(client, trpc));
  return (
    <HydrationBoundary state={dehydrate(client)}>{children}</HydrationBoundary>
  );
};
