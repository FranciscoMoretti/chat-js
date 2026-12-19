"use client";
import { useQuery } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { z } from "zod";
import type { BoardThreadTitle } from "@/integrations/board/slots";

export const ThreadTitle = ({
  root,
  preview,
}: ComponentProps<typeof BoardThreadTitle>) => {
  const { data } = useQuery({
    queryKey: ["board-title", root.id, root.revision],
    enabled: preview !== true && !root.deleted && root.text.trim().length > 0,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const response = await fetch(`/api/board-ai/titles/${root.id}`, {
        method: "POST",
      });
      if (!response.ok) {
        return null;
      }
      return (
        z
          .array(z.string())
          .parse(await response.json())
          .at(0) ?? null
      );
    },
  });
  const fallback = root.text.split("\n")[0].replaceAll("**", "");
  if (preview === true) {
    const subject =
      /\*\*(?<subject>[^*]+)\*\*/u.exec(root.text)?.groups?.subject ?? fallback;
    return subject
      .slice(0, 40)
      .replaceAll(/\b\w/gu, (letter) => letter.toUpperCase());
  }
  return data ?? fallback;
};
