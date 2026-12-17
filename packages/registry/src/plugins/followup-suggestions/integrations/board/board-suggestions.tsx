"use client";
import { useMutation } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import type { AgentReplyActions } from "@/components/board-slots";
import { FollowUpSuggestionsView } from "@/chatjs/plugins/followup-suggestions/followup-suggestions-view";
import { Button } from "@/components/ui/button";
import { z } from "zod";

const Suggestions = ({
  root,
  reply,
  preview,
  onSuggest,
}: ComponentProps<typeof AgentReplyActions>) => {
  const { data, mutate, isPending, isError } = useMutation({
    retry: false,
    mutationFn: async () => {
      if (preview === true) {
        return [
          "What should I check next?",
          "Can you give an example?",
          "Who should review this?",
        ];
      }
      const response = await fetch(
        `/api/board-ai/suggestions/${root.id}/${reply.id}`,
        { method: "POST" }
      );
      if (!response.ok) {
        throw new Error("Could not generate suggestions");
      }
      return z.array(z.string()).parse(await response.json());
    },
  });
  if (isError || data?.length === 0) {
    return (
      <output className="text-muted-foreground text-xs">
        Suggestions unavailable
      </output>
    );
  }
  if (data) {
    return (
      <FollowUpSuggestionsView
        stacked
        className="w-full"
        suggestions={data}
        onSelect={onSuggest}
      />
    );
  }
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={isPending}
      onClick={() => {
        mutate();
      }}
    >
      {isPending ? "Suggesting…" : "Suggest replies"}
    </Button>
  );
};
export const BoardSuggestions = (
  props: ComponentProps<typeof AgentReplyActions>
) => (
  <Suggestions
    key={`${props.root.id}:${props.root.revision}:${props.reply.id}:${props.reply.revision}`}
    {...props}
  />
);
