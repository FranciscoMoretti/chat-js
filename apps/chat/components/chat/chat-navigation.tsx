"use client";
import { useContext } from "react";
import { EveLogicalContext } from "../eve/eve-logical-context";
import { useParams } from "next/navigation";
import { useNavigation } from "../navigation-context";

export const useActiveChatId = (): string | null => {
  const embedded = useNavigation();
  const params = useParams();
  if (embedded) {
    return embedded.activeId;
  }
  return typeof params?.chatId === "string" ? params.chatId : null;
};

/** Logical chat URLs span many branches. File lookups need the active branch. */
export const useActiveBranchId = () =>
  useContext(EveLogicalContext)?.snapshot.branchId ?? null;
