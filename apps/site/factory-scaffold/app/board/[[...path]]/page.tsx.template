import { Suspense } from "react";
import { application } from "@/application.config";
import { boardLocation } from "@/components/factory-board/board-location";
import { channel } from "@/integrations/factory/lib/project";
import { notFound } from "next/navigation";
import { InstalledBoard } from "./installed-board";

interface Props {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<{ thread?: string | string[] }>;
}

const BoardPage = async ({ params, searchParams }: Props) => {
  if (!application.interfaces.board) {
    notFound();
  }
  const [{ path = [] }, { thread }] = await Promise.all([params, searchParams]);
  return (
    <InstalledBoard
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
