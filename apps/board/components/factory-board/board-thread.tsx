"use client";

import { startTransition, useState } from "react";
import { toast } from "sonner";
import { ChevronLeft, Copy } from "@/components/app-icons";
import type { Me, MessageView } from "@vercel/board";
import type { Access } from "@vercel/board/access";
import { Button } from "@/components/ui/button";
import type { FactoryBoardClient } from "./board-client";
import { ThreadReplies, ThreadTitle } from "./thread-replies";
import { BoardAgentRun } from "./board-agent-run";
import { BoardComposer } from "./board-composer";
import { BoardMessage, MakeTaskButton } from "./board-message";
import { BoardStatus } from "./board-content";
import { TaskControls } from "./board-task";
import { useBoardThread } from "./use-board-view";

const canMakeTask = (message: MessageView) => !message.task && !message.deleted;

const CopyThreadLink = ({ link }: { link?: string }) =>
  link === undefined ? null : (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Copy thread link"
      onClick={() => {
        startTransition(async () => {
          try {
            await navigator.clipboard.writeText(
              new URL(link, window.location.origin).href
            );
            toast.success("Thread link copied");
          } catch {
            toast.error("Copy the thread link from the address bar.");
          }
        });
      }}
    >
      <Copy />
    </Button>
  );

export const BoardThread = ({
  id,
  link,
  board,
  me,
  access,
  refresh,
  onClose,
}: {
  id: string;
  link?: string;
  board: FactoryBoardClient;
  me?: Me;
  access?: Access;
  refresh: () => void;
  onClose: () => void;
}) => {
  const thread = useBoardThread(board, id);
  const [taskError, setTaskError] = useState<string>();
  const [taskPending, setTaskPending] = useState(false);
  const { message: root, cursor, replies: posts = [] } = thread.data ?? {};
  const channel = root?.channel ?? "";
  const canPost = access?.can("post", channel) === true;
  const canReact = access?.can("react", channel) === true;
  const replies = posts.filter((message) => !message.deleted);
  const makeTask = (message: MessageView) => {
    setTaskError(undefined);
    setTaskPending(true);
    startTransition(async () => {
      try {
        await board.createTask({ re: message.id });
        refresh();
      } catch (error) {
        setTaskError(
          error instanceof Error ? error.message : "Could not create the task."
        );
      }
      setTaskPending(false);
    });
  };
  return (
    <section
      aria-label="Thread"
      className="flex min-h-0 w-full min-w-0 flex-col border-s lg:w-[42%]"
    >
      <header className="flex min-h-14 shrink-0 items-center gap-2 border-b px-3">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Close thread"
          onClick={onClose}
        >
          <ChevronLeft />
        </Button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold">Thread</h2>
          {root && <ThreadTitle root={root} preview={board.preview} />}
        </div>
        <CopyThreadLink link={link} />
        {root && canPost && canMakeTask(root) && (
          <MakeTaskButton
            disabled={taskPending}
            onClick={() => {
              makeTask(root);
            }}
          />
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {!root && <BoardStatus text="Loading thread…" error={thread.error} />}
        {taskError !== undefined && (
          <p className="text-destructive px-3 text-sm" role="alert">
            {taskError}
          </p>
        )}
        {root && (
          <>
            <BoardMessage
              board={board}
              message={root}
              me={me}
              canReact={canReact}
              onChanged={refresh}
            />
            {canPost && me && root.task && (
              <TaskControls
                key={root.id}
                id={root.id}
                task={root.task}
                cursor={cursor}
                actor={me.actor}
                board={board}
                onChanged={refresh}
              />
            )}
            <p className="text-muted-foreground mx-3 mt-3 border-b pb-2 text-xs">
              {replies.length} {replies.length === 1 ? "reply" : "replies"}
            </p>
            <ThreadReplies
              root={root}
              replies={replies}
              canPost={canPost}
              board={board}
              me={me}
              canReact={canReact}
              onChanged={refresh}
            />
          </>
        )}
      </div>
      {root && (
        <>
          <BoardAgentRun
            root={root}
            replies={replies}
            preview={board.preview}
          />
          <BoardComposer
            board={board}
            channel={channel}
            thread={root.id}
            readOnly={root.deleted || !canPost}
            onSent={refresh}
          />
        </>
      )}
    </section>
  );
};
