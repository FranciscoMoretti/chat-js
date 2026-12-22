import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import React from "react";
import type { ComponentProps } from "react";

import type { MessageActions } from "@/integrations/chat/slots";
import { MessageVoteActions } from "@/chatjs/plugins/feedback/message-vote-actions";
import { useTRPC } from "@/trpc/react";

export const FeedbackActions = ({
  branchId,
  messageId,
  disabled,
  render,
}: ComponentProps<typeof MessageActions>) => {
  const [, startEventAction] = React.useTransition();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  // All messages share one cached query and one request per conversation.
  const options = trpc.feedback.votes.queryOptions({ branchId });
  const votes = useQuery(options);
  const mutation = useMutation(
    trpc.feedback.vote.mutationOptions({
      onMutate: async () => {
        // A background read started before this vote must not overwrite its result.
        await queryClient.cancelQueries({ queryKey: options.queryKey });
      },
      onSuccess: async (saved) => {
        // Focus/reconnect may have started another read while the save was pending.
        await queryClient.cancelQueries({ queryKey: options.queryKey });
        queryClient.setQueryData(options.queryKey, (previous) => [
          ...(previous ?? []).filter(
            (vote) => vote.messageId !== saved.messageId
          ),
          saved,
        ]);
      },
    })
  );
  if (votes.isError) {
    return render({
      id: "retry-feedback",
      label: "Retry loading feedback",
      icon: RefreshCw,
      disabled: votes.isFetching,
      onSelect: () => {
        startEventAction(async () => {
          await votes.refetch();
        });
      },
    });
  }
  return (
    <MessageVoteActions
      render={render}
      disabled={disabled || votes.isPending || mutation.isPending}
      onVote={async (type) =>
        await mutation.mutateAsync({ branchId, messageId, type })
      }
      vote={votes.data?.find((vote) => vote.messageId === messageId)}
    />
  );
};
