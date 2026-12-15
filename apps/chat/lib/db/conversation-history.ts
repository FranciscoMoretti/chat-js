import { listEveConversations } from "./eve-queries";

/** First page for the signed-in owner, restricted to the selected workspace. */
export const listConversationHistory = async (
  ownerId: string,
  projectId?: string
) =>
  await listEveConversations(ownerId, {
    projectId,
    search: "",
    surface: "sidebar",
  });
