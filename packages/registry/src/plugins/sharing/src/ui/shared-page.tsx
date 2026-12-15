import { notFound } from "next/navigation";
import type { JSX as ReactJSX } from "react";
import { z } from "zod";

import { getPublicEveTranscript } from "@/chatjs/plugins/sharing/public-conversation";
import { ChatHeaderView } from "@/components/chat-header-view";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
} from "@/components/ui/breadcrumb";

import { EveSharedBadge } from "./shared-badge";
import { ChatTranscript } from "@/chatjs/integrations/chat/chat-transcript";

export const EveSharedPage = async ({
  id,
}: {
  readonly id: string;
}): Promise<ReactJSX.Element> => {
  if (!z.uuid().safeParse(id).success) {
    notFound();
  }
  const conversation = await getPublicEveTranscript(id);
  if (!conversation) {
    notFound();
  }
  return (
    <section className="flex h-full min-h-0 flex-col">
      <ChatHeaderView
        actions={<EveSharedBadge />}
        breadcrumb={
          <Breadcrumb className="ml-2 min-w-0">
            <BreadcrumbList className="flex-nowrap">
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbPage className="truncate">
                  {conversation.title}
                </BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        }
      />
      <ChatTranscript messages={conversation.messages}>
        <p className="text-muted-foreground p-4 text-sm">
          Shared conversations are read-only. Workspace access is private to the
          owner.
        </p>
      </ChatTranscript>
    </section>
  );
};
