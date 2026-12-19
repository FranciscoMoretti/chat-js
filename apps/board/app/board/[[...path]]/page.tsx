import { config } from "@/lib/config";
import { Suspense } from "react";
import { boardLocation } from "@/components/board/location";
import { directUploads } from "@/integrations/worker/lib/board-storage";
import { channel } from "@/integrations/worker/lib/project";
import { InstalledBoard } from "./installed-board";

interface Props {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const BoardPage = async ({ params, searchParams }: Props) => {
  const [{ path = [] }, query] = await Promise.all([params, searchParams]);
  return (
    <InstalledBoard
      name={config.appName}
      directUploads={directUploads}
      initialLocation={boardLocation(
        path,
        new URLSearchParams(
          Object.entries(query).flatMap(([key, value]) =>
            typeof value === "string" ? [[key, value]] : []
          )
        )
      )}
      channelPrefix={`${channel()}/`}
    />
  );
};

export default function Page(props: Props) {
  return (
    <Suspense fallback={<p className="text-muted-foreground p-6 text-sm">Loading Board…</p>}>
      <BoardPage {...props} />
    </Suspense>
  );
}
