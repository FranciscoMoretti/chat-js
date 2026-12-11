"use client";
import { Suspense } from "react";
import { CreateSkeleton } from "@/vendor/shadcn-create/components/create-skeleton";
import { HistoryProvider } from "@/vendor/shadcn-create/hooks/use-history";
import { LocksProvider } from "@/vendor/shadcn-create/hooks/use-locks";
import { InstallationProvider } from "./create-preview/installation-provider";
import { CreateWorkspace } from "./create-preview/create-workspace";
import type { InstallationCatalogItem } from "../../../packages/registry/installation-catalog";

export const CreateConfigurator = ({
  catalog,
}: Readonly<{
  catalog: readonly InstallationCatalogItem[];
}>) => (
  <Suspense fallback={<CreateSkeleton />}>
    <LocksProvider>
      <HistoryProvider>
        <InstallationProvider catalog={catalog}>
          <CreateWorkspace />
        </InstallationProvider>
      </HistoryProvider>
    </LocksProvider>
  </Suspense>
);
