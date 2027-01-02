import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { creationPath } from "@/lib/conversations/creation-storage";
import { getEveCreation } from "@/lib/db/eve-creation";
import { resolveEvePrincipal } from "@/lib/eve/principal";

interface PendingProps {
  readonly params: Promise<{ readonly operationId: string }>;
}

const PendingConversation = async ({
  params,
}: PendingProps): Promise<never> => {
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
  redirect(
    existing
      ? `/chat/${existing.chatId}`
      : creationPath(principal.ownerId, operationId)
  );
};

export default PendingConversation;
