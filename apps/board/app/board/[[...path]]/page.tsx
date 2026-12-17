import { config } from "@/lib/config";
import { Suspense } from "react";
import { boardLocation } from "@/components/factory-board/board-location";
import { directUploads } from "@/integrations/factory/lib/board-storage";
import { channel } from "@/integrations/factory/lib/project";
import { InstalledBoard } from "./installed-board";

interface Props {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<{ thread?: string | string[] }>;
}

const BoardPage = async ({ params, searchParams }: Props) => {
  const [{ path = [] }, { thread }] = await Promise.all([params, searchParams]);
  return (
    <InstalledBoard
      name={config.appName}
      directUploads={directUploads}
      initialLocation={boardLocation(
        path,
        typeof thread === "string" ? thread : undefined
      )}
      channelPrefix={`${channel()}/`}
    />
  );
};

export default function Page(props: Props) {
  return (
    <Suspense
      fallback={
        <p className="text-muted-foreground p-6 text-sm">Loading Board…</p>
      }
    >
      <BoardPage {...props} />
    </Suspense>
  );
}
