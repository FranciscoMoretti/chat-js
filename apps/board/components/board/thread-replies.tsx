"use client";

import type { ComponentProps } from "react";
import type { MessageView } from "@vercel/board";
import {
  AgentReplyActions,
  BoardThreadTitle,
} from "@/integrations/board/slots";
import { readableMentions } from "../../lib/workspace/mentions";
import type { BoardClient } from "../../lib/board/client/transport";
import { BoardMessage } from "./message";
import { useBoardDraft } from "./drafts";
import { useBoardMembers } from "./use-board-view";

export const ThreadTitle = ({
  root,
  board,
}: {
  root: MessageView;
  board: BoardClient;
}) => {
  const members = useBoardMembers(board);
  const text = readableMentions(root.text, members);
  const hasTitle = BoardThreadTitle.useHasContent();
  return (
    <p className="text-muted-foreground truncate text-xs">
      {hasTitle ? (
        <BoardThreadTitle root={{ ...root, text }} preview={board.preview} />
      ) : (
        text.split("\n")[0].replaceAll("**", "")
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
  "message" | "onOpen" | "replies" | "replyActions"
> & {
  root: MessageView;
  replies: MessageView[];
  canPost: boolean;
}) => {
  const { board } = props;
  const { draft, edit } = useBoardDraft(root.channel, root.id);
  const actions = AgentReplyActions.useHasContent();
  const members = useBoardMembers(board);
  const agent = members.find(({ kind }) => kind === "agent");
  const suggest = (text: string) => {
    if (canPost && !draft.busy) {
      edit({ text: draft.text === "" ? text : `${draft.text}\n${text}` });
    }
  };
  return replies.map((reply) => (
    <BoardMessage
      key={reply.id}
      {...props}
      message={reply}
      replyActions={
        actions &&
        !root.deleted &&
        agent?.actor === reply.by.actor && (
          <AgentReplyActions
            root={root}
            reply={reply}
            onSuggest={suggest}
            preview={board.preview}
          />
        )
      }
    />
  ));
};
