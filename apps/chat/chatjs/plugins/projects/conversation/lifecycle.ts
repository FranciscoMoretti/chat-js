import { z } from "zod";
import type { ChatServerIntegration } from "@/chatjs/core/chat/contracts";
import { getEveConversationProject } from "../database/project-queries";

export default {
  // Descendants intentionally read the root branch's current project.
  async onAccountActivity({ ownerId, branchId }, payload) {
    z.literal("instructions").parse(payload);
    const project = await getEveConversationProject(ownerId, branchId);
    return project?.instructions ?? null;
  },
} satisfies ChatServerIntegration;
