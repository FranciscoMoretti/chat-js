import { config } from "@/lib/config";
import { Suspense } from "react";
import { boardLocation } from "@/components/board/location";
import { directUploads } from "@/lib/board-storage";
import { redirect } from "next/navigation";
import { pageWorkspace } from "@/lib/workspace/page";
import { prefixFor } from "@/lib/workspace/store";
import { NoAccess } from "@/components/board/no-access";
import { InstalledBoard } from "./installed-board";

interface Props {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const BoardPage = async ({ params, searchParams }: Props) => {
  const [{ path = [] }, query] = await Promise.all([params, searchParams]);
  const { active, choices, personal, account } = await pageWorkspace(
    query.workspace
  );
  if (!active) {
    return <NoAccess email={account.email} personal={personal?.id} />;
  }
  const paramsForBoard = new URLSearchParams(
    Object.entries(query).flatMap(([key, value]) =>
      typeof value === "string" ? [[key, value]] : []
    )
  );
  if (query.workspace === undefined && active.capabilities.personal) {
    paramsForBoard.set("workspace", active.id);
    const suffix = path.length
      ? path.map(encodeURIComponent).join("/")
      : "activity";
    redirect(`/board/${suffix}?${paramsForBoard.toString()}`);
  }
  return (
    <InstalledBoard
      key={active.id}
      menu={{ active, choices }}
      name={config.appName}
      directUploads={directUploads}
      initialLocation={boardLocation(path, paramsForBoard)}
      channelPrefix={prefixFor(active.id)}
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
