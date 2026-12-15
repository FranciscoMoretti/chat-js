import { HydrateQuery } from "@/chatjs/plugins/mcp/routes/hydrate-query";
import React, { Suspense } from "react";

import { McpDetailsPage } from "@/chatjs/plugins/mcp/ui/mcp-details-page";
import {
  SettingsPage,
  SettingsPageHeader,
} from "@/chatjs/integrations/chat/settings-page";
import { Skeleton } from "@/components/ui/skeleton";

const ConnectorDetailsHeader = (): React.JSX.Element => (
  <SettingsPageHeader>
    <h2 className="text-lg font-semibold">Connector details</h2>
    <p className="text-muted-foreground text-sm">
      Tools, resources, and authorization status.
    </p>
  </SettingsPageHeader>
);

const ConnectorDetailsBodyFallback = (): React.JSX.Element => (
  <div className="flex flex-col gap-3">
    <Skeleton className="h-10 w-48" />
    <Skeleton className="h-24 w-full" />
    <Skeleton className="h-24 w-full" />
    <Skeleton className="h-16 w-5/6" />
  </div>
);

const ConnectorDetailsContent = async ({
  params,
}: {
  readonly params: Readonly<Promise<{ readonly connectorId: string }>>;
}): Promise<React.JSX.Element> => {
  const { connectorId } = await params;
  return (
    <HydrateQuery
      load={async (client, trpc) =>
        await client.query(trpc.mcp.list.queryOptions())
      }
    >
      <SettingsPage>
        <ConnectorDetailsHeader />
        <Suspense fallback={<ConnectorDetailsBodyFallback />}>
          <McpDetailsPage connectorId={connectorId} />
        </Suspense>
      </SettingsPage>
    </HydrateQuery>
  );
};

const ConnectorDetailsPage = ({
  params,
}: {
  readonly params: Readonly<Promise<{ readonly connectorId: string }>>;
}): React.JSX.Element => (
  <Suspense
    fallback={
      <SettingsPage>
        <ConnectorDetailsHeader />
        <ConnectorDetailsBodyFallback />
      </SettingsPage>
    }
  >
    <ConnectorDetailsContent params={params} />
  </Suspense>
);

export { ConnectorDetailsPage };
