import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import React, { Suspense } from "react";
import { z } from "zod";
import { ChatLoadingShell } from "@/components/chat-loading-shell";
import { ChatHeaderView } from "@/components/chat-header-view";
import { ConversationRecovery } from "@/components/eve/conversation-recovery";
import { getEveCreation } from "@/lib/db/eve-creation";
import { resolveEvePrincipal } from "@/lib/eve/principal";

interface PendingProps {
  readonly params: Promise<{ readonly operationId: string }>;
}

const PendingConversation = async ({
  params,
}: PendingProps): Promise<React.JSX.Element> => {
  const principal = await resolveEvePrincipal(await headers());
  if (!principal) {
    redirect("/");
  }
  const route = await params;
  const parsed = z.uuid().safeParse(route.operationId);
  if (!parsed.success) {
    notFound();
  }
  const operationId = parsed.data;
  const existing = await getEveCreation(principal.ownerId, operationId);
  if (existing?.state === "bound") {
    redirect(`/chat/${existing.chatId}`);
  }
  if (
    existing &&
    existing.state !== "creating" &&
    existing.state !== "uncertain"
  ) {
    notFound();
  }
  return (
    <section className="flex h-full min-h-0 flex-col">
      <ChatHeaderView breadcrumb={null} />
      <ConversationRecovery
        key={operationId}
        firstMessage={existing?.firstMessage ?? ""}
        ownerId={principal.ownerId}
        operationId={operationId}
        scope={{ operationId }}
      />
    </section>
  );
};

const PendingPage = (props: PendingProps): React.JSX.Element => (
  <Suspense fallback={<ChatLoadingShell />}>
    <PendingConversation {...props} />
  </Suspense>
);
export default PendingPage;
