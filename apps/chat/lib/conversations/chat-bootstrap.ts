import { listEveConversationBranches } from "../db/eve-queries";
import { openingBranch } from "../eve/conversation-navigation";
import { createModuleLogger } from "../logger";
import { readOwnedSessionSnapshot } from "./owned-snapshot";

const log = createModuleLogger("chat.bootstrap");
const snapshotBudgetMs = 1500;

/** Seed one authorized branch. Browser resume owns catch-up and recovery. */
export const loadChatBootstrap = async ({
  ownerId,
  chatId,
  routeId,
  branch,
}: Readonly<{
  ownerId: string;
  chatId: string;
  routeId: string;
  branch: string | null;
}>) => {
  try {
    const family = await listEveConversationBranches(ownerId, chatId);
    if (!family || family.chatId !== chatId) {
      return null;
    }
    const id =
      routeId === chatId
        ? openingBranch(family.branches, routeId, branch)
        : routeId;
    const selected = family.branches.find((b) => b.id === id);
    if (!selected || selected.sessionId === null || selected.sessionId === "") {
      return null;
    }
    const result = await readOwnedSessionSnapshot({
      ownerId,
      branchId: id,
      sessionId: selected.sessionId,
      timeoutMs: snapshotBudgetMs,
    });
    if (!result || result.snapshot.session.sessionId !== selected.sessionId) {
      return null;
    }
    return { family, branchId: id, snapshot: result.snapshot };
  } catch (error) {
    log.warn(
      { reason: error instanceof Error ? error.name : "unknown" },
      "Chat snapshot unavailable, resuming from the start"
    );
    return null;
  }
};
export type ChatBootstrap = NonNullable<
  Awaited<ReturnType<typeof loadChatBootstrap>>
>;
