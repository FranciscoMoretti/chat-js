"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import type { ReactNode } from "react";

export const BoardQueryProvider = ({
  children,
}: {
  readonly children: ReactNode;
}) => {
  // One stable cache per mounted workspace.
  // oxlint-disable-next-line react/hook-use-state
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } })
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
};
