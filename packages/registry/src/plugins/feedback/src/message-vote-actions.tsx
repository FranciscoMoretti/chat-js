import { ThumbsDown, ThumbsUp } from "lucide-react";
import type { ReactElement } from "react";
import { toast } from "sonner";

export const MessageVoteActions = ({
  vote,
  render,
  disabled = false,
  onVote,
}: {
  readonly render: (action: {
    id: string;
    icon: typeof ThumbsUp;
    label: string;
    pressed: boolean;
    disabled: boolean;
    onSelect: () => void;
  }) => ReactElement | null;
  readonly vote?: { readonly isUpvoted: boolean };
  readonly disabled?: boolean;
  readonly onVote: (type: "up" | "down") => Promise<unknown>;
}) => (
  <>
    {render({
      id: "downvote",
      icon: ThumbsDown,
      label: "Downvote Response",
      pressed: vote?.isUpvoted === false,
      disabled: disabled || vote?.isUpvoted === false,
      onSelect: () => {
        toast.promise(onVote("down"), {
          error: "Failed to downvote response.",
          loading: "Downvoting Response...",
          success: "Downvoted Response!",
        });
      },
    })}
    {render({
      id: "upvote",
      icon: ThumbsUp,
      label: "Upvote Response",
      pressed: vote?.isUpvoted ?? false,
      disabled: disabled || vote?.isUpvoted === true,
      onSelect: () => {
        toast.promise(onVote("up"), {
          error: "Failed to upvote response.",
          loading: "Upvoting Response...",
          success: "Upvoted Response!",
        });
      },
    })}
  </>
);
