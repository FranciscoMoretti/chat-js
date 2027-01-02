import type { ChatServerIntegration } from "@/chatjs/core/chat/contracts";

import { titleModel } from "@/chatjs/plugins/ai-titles/title-model";
import { suggestTitle } from "../generate-title";

export default {
  afterCreate: async (context) => {
    await suggestTitle(context, titleModel);
  },
} satisfies ChatServerIntegration;
