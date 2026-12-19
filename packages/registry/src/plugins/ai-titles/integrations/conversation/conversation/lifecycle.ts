import type { ChatServerIntegration } from "@/chatjs/core/chat/contracts";

const aiTitlesChat = {
  afterCreate: async (context) => {
    const { suggestTitle } = await import("../generate-title");
    await suggestTitle(context);
  },
} satisfies ChatServerIntegration;

export default aiTitlesChat;
