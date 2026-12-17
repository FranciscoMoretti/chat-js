"use client";

import { useQuery } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import type { MessageView } from "@vercel/board";
import { AgentReplyActions, BoardThreadTitle } from "@/components/board-slots";
import { BoardMessage } from "./board-message";
import { useBoardDraft } from "./board-drafts";
import { queryRoot } from "./use-board-view";

export const ThreadTitle = ({
  root,
  preview,
}: {
  root: MessageView;
  preview: boolean;
}) => {
  const hasTitle = BoardThreadTitle.useHasContent();
  return (
    <p className="text-muted-foreground truncate text-xs">
      {hasTitle ? (
        <BoardThreadTitle root={root} preview={preview} />
      ) : (
        root.text.split("\n")[0].replaceAll("**", "")
      )}
    </p>
  );
};

export const ThreadReplies = ({
  root,
  replies,
  canPost,
  ...props
}: Omit<
  ComponentProps<typeof BoardMessage>,
  "message" | "onOpen" | "replies"
> & {
  root: MessageView;
  replies: MessageView[];
  canPost: boolean;
}) => {
  const { board } = props;
  const { draft, edit } = useBoardDraft(root.channel, root.id);
  const actions = AgentReplyActions.useHasContent();
  const members = useQuery({
    queryKey: [...queryRoot, "members"],
    queryFn: async ({ signal }) => await board.members(signal),
    enabled: actions && replies.length > 0,
  });
  const agent = members.data?.find(({ kind }) => kind === "agent");
  const suggest = (text: string) => {
    if (canPost && !draft.busy) {
      edit({ text: draft.text === "" ? text : `${draft.text}\n${text}` });
    }
  };
  return replies.map((reply) => (
    <div key={reply.id}>
      <BoardMessage {...props} message={reply} />
      {actions && agent?.actor === reply.by.actor && !root.deleted && (
        <div className="flex flex-wrap items-center gap-1 ps-14">
          <AgentReplyActions
            root={root}
            reply={reply}
            onSuggest={suggest}
            preview={board.preview}
          />
        </div>
      )}
    </div>
  ));
};
