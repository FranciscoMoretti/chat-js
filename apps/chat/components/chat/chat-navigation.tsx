"use client";
import { useContext } from "react";
import { EveLogicalContext } from "../eve/eve-logical-context";
import { useParams, usePathname } from "next/navigation";
import { useNavigation } from "../navigation-context";

export const useActiveChatId = (): string | null => {
  const embedded = useNavigation();
  const params = useParams();
  const pathname = usePathname();
  if (embedded) {
    return embedded.activeId;
  }
  // The mounted home composer can acquire a chat URL without a route remount.
  const address = /^\/chat\/(?<id>[^/]+)$/u.exec(pathname)?.groups?.id;
  if (address !== undefined) {
    return address;
  }
  return typeof params?.chatId === "string" ? params.chatId : null;
};

/** A copied prefix displays the source message, including its published files. */
export const useMessageBranchId = (messageId: string) => {
  const logical = useContext(EveLogicalContext);
  if (!logical) {
    return null;
  }
  const { controller, snapshot } = logical;
  const id = controller.logicalId(snapshot.branchId, messageId);
  return (
    (id === undefined ? undefined : snapshot.nodes.get(id)?.branchId) ??
    snapshot.branchId
  );
};
