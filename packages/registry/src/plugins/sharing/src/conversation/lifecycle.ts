import type { ChatServerIntegration } from "@/chatjs/core/chat/contracts";
import { publicBranchFilter } from "@/lib/db/branch-visibility";

export default {
  publicReadFilter: publicBranchFilter,
} satisfies ChatServerIntegration;
