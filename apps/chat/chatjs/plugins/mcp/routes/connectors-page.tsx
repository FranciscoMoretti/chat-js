import { HydrateQuery } from "@/chatjs/plugins/mcp/routes/hydrate-query";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import React, { Suspense } from "react";

import { ConnectorsSettings } from "@/chatjs/plugins/mcp/ui/connectors-settings";
import {
  SettingsPage,
  SettingsPageHeader,
} from "@/chatjs/integrations/chat/settings-page";
import { Skeleton } from "@/components/ui/skeleton";

const ConnectorsSettingsHeader = (): React.JSX.Element => (
  <SettingsPageHeader>
    <h2 className="text-lg font-semibold">Connectors & MCP</h2>
    <p className="text-muted-foreground text-sm">
      Connect to Model Context Protocol servers to extend AI capabilities with
      external tools.
    </p>
  </SettingsPageHeader>
);

const ConnectorsSettingsContent = (): React.JSX.Element => (
  <HydrateQuery
    load={async (client, trpc) =>
      await client.query(trpc.mcp.list.queryOptions())
    }
  >
    <SettingsPage>
      <ConnectorsSettingsHeader />
      <NuqsAdapter>
        <ConnectorsSettings />
      </NuqsAdapter>
    </SettingsPage>
  </HydrateQuery>
);

const ConnectorsSettingsPage = (): React.JSX.Element => (
  <Suspense
    fallback={
      <SettingsPage>
        <ConnectorsSettingsHeader />
        <div className="flex flex-col gap-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-5/6" />
        </div>
      </SettingsPage>
    }
  >
    <ConnectorsSettingsContent />
  </Suspense>
);

export { ConnectorsSettingsPage };
