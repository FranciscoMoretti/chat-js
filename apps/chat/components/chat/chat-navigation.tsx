"use client";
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
