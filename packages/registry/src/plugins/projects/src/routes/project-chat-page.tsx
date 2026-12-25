import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { getAccountUserId } from "@/lib/account-session";
import { getEveConversationProject } from "@/chatjs/plugins/projects/database/project-queries";

const ProjectChatPageRoute = async ({
  params,
}: {
  readonly params: Readonly<
    Promise<{
      readonly projectId: string;
      readonly chatId: string;
    }>
  >;
}): Promise<never> => {
  const { projectId, chatId } = await params;
  if (!(
    z.uuid().safeParse(projectId).success && z.uuid().safeParse(chatId).success
  )) {
    notFound();
  }
  const userId = await getAccountUserId(await headers());
  if (userId === null) {
    redirect("/login");
  }
  const project = await getEveConversationProject(userId, chatId);
  if (project?.id !== projectId) {
    notFound();
  }
  redirect(`/chat/${chatId}`);
};
export default ProjectChatPageRoute;
