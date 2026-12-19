import type { ChatServerIntegration } from "@/chatjs/core/chat/contracts";
import { publicBranchFilter } from "@/lib/db/branch-visibility";

const sharingChat = {
  publicReadFilter: publicBranchFilter,
} satisfies ChatServerIntegration;

export default sharingChat;
