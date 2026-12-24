"use client";
import { workspaceUrl } from "@/lib/workspace/url";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { RefreshCw } from "lucide-react";
import type { ComponentProps } from "react";
import { startTransition } from "react";
import type { AgentReplyActions } from "@/integrations/board/slots";
import { MessageAction } from "@/components/message-action";
import { MessageVoteActions } from "@/chatjs/plugins/feedback/message-vote-actions";

const voteSchema = z.object({
  messageId: z.string(),
  revision: z.int(),
  isUpvoted: z.boolean(),
});
type Vote = z.infer<typeof voteSchema>;

const requestVotes = async (
  id: string,
  options?: RequestInit
): Promise<Vote[]> => {
  const response = await fetch(
    workspaceUrl(`/api/feedback?thread=${encodeURIComponent(id)}`),
    options
  );
  if (!response.ok) {
    throw new Error("Could not load private feedback.");
  }
  return z.array(voteSchema).parse(await response.json());
};

export const FeedbackActions = ({
  root,
  reply,
  preview = false,
}: ComponentProps<typeof AgentReplyActions>) => {
  const client = useQueryClient();
  const queryKey = ["feedback", root.id];
  const votes = useQuery({
    queryKey,
    queryFn: async ({ signal }) =>
      preview ? [] : await requestVotes(root.id, { signal }),
    staleTime: Infinity,
  });
  const mutation = useMutation({
    mutationFn: async (type: "up" | "down") => {
      const vote = { messageId: reply.id, revision: reply.revision, type };
      if (!preview) {
        await requestVotes(root.id, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(vote),
        });
      }
      return {
        messageId: reply.id,
        revision: reply.revision,
        isUpvoted: type === "up",
      };
    },
    onSuccess: (saved) => {
      client.setQueryData<Vote[]>(queryKey, (previous) => [
        ...(previous ?? []).filter(
          (entry) => entry.messageId !== saved.messageId
        ),
        saved,
      ]);
    },
  });
  if (votes.isError) {
    return (
      <MessageAction
        tooltip="Retry loading feedback"
        disabled={votes.isFetching}
        onClick={() => {
          startTransition(async () => {
            await votes.refetch();
          });
        }}
      >
        <RefreshCw size={14} />
      </MessageAction>
    );
  }
  return (
    <MessageVoteActions
      render={({ id, icon: Icon, label, disabled, pressed, onSelect }) => (
        <MessageAction
          data-testid={`message-${id}`}
          tooltip={label}
          disabled={disabled}
          aria-pressed={pressed}
          onClick={onSelect}
        >
          <Icon size={14} />
        </MessageAction>
      )}
      disabled={votes.isPending || mutation.isPending}
      vote={votes.data?.find(
        ({ messageId, revision }) =>
          messageId === reply.id && revision === reply.revision
      )}
      onVote={async (type) => await mutation.mutateAsync(type)}
    />
  );
};
