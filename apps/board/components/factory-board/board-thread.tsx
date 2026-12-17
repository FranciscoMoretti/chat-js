"use client";

import { startTransition, useState } from "react";
import { toast } from "sonner";
import { ChevronLeft, Copy, ListTodo } from "@/components/app-icons";
import type { Me, MessageView } from "@vercel/board";
import type { Access } from "@vercel/board/access";
import { Button } from "@/components/ui/button";
import type { FactoryBoardClient } from "./board-client";
import { BoardComposer } from "./board-composer";
import { BoardMessage, MakeTaskButton } from "./board-message";
import { BoardStatus } from "./board-content";
import { useBoardThread } from "./use-board-view";

const TaskControls = ({
  message,
  actor,
  board,
  onChanged,
}: {
  message: MessageView;
  actor: string;
  board: FactoryBoardClient;
  onChanged: () => void;
}) => {
  const [held, setHeld] = useState(() => board.taskClaim(message.id, actor));
  const [busy, setBusy] = useState(false);
  const [mutationError, setMutationError] = useState<string>();
  const { task } = message;
  if (!task) {
    return null;
  }
  type Action = Parameters<FactoryBoardClient["taskAction"]>[1];
  const act = async (action: Action) => {
    setBusy(true);
    setMutationError(undefined);
    try {
      const result = await board.taskAction(message.id, action, actor);
      setHeld(result.claim);
      onChanged();
    } catch (error) {
      setMutationError(
        error instanceof Error ? error.message : "Could not update the task."
      );
    }
    setBusy(false);
  };
  const owner = task.by === actor;
  return (
    <div className="bg-muted/45 mx-3 flex flex-wrap items-center gap-2 rounded-lg p-2 text-xs">
      <span className="text-muted-foreground inline-flex items-center gap-1">
        <ListTodo className="size-4" />
        <span className="capitalize">{task.state}</span>
      </span>
      {task.blocked && <span>{task.blocked.reason}</span>}
      {task.needs.length > 0 && (
        <span className="text-muted-foreground">
          Needs {task.needs.map((need) => `#${need}`).join(", ")}
        </span>
      )}
      {task.state === "ready" && (task.for === null || task.for === actor) && (
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => {
            startTransition(async () => {
              await act("claim");
            });
          }}
        >
          Claim
        </Button>
      )}
      {task.state === "claimed" &&
        task.claim?.actor === actor &&
        held?.epoch === task.epoch && (
          <>
            <Button
              size="sm"
              disabled={busy}
              onClick={() => {
                startTransition(async () => {
                  await act("complete");
                });
              }}
            >
              Complete
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => {
                startTransition(async () => {
                  await act("release");
                });
              }}
            >
              Release
            </Button>
          </>
        )}
      {task.state === "blocked" && owner && (
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => {
            startTransition(async () => {
              await act("unblock");
            });
          }}
        >
          Unblock
        </Button>
      )}
      {task.state === "failed" && owner && (
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => {
            startTransition(async () => {
              await act("reopen");
            });
          }}
        >
          Reopen
        </Button>
      )}
      {mutationError !== undefined && (
        <p role="alert" className="text-destructive">
          {mutationError}
        </p>
      )}
    </div>
  );
};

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
  const root = thread.data?.message;
  const channel = root?.channel ?? "";
  const canPost = access?.can("post", channel) === true;
  const canReact = access?.can("react", channel) === true;
  const replies =
    thread.data?.replies.filter((message) => !message.deleted) ?? [];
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
          {root && (
            <p className="text-muted-foreground truncate text-xs">
              {root.text.split("\n")[0].replaceAll("**", "")}
            </p>
          )}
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
            {canPost && me && (
              <TaskControls
                message={root}
                actor={me.actor}
                board={board}
                onChanged={refresh}
              />
            )}
            <p className="text-muted-foreground mx-3 mt-3 border-b pb-2 text-xs">
              {replies.length} {replies.length === 1 ? "reply" : "replies"}
            </p>
            {replies.map((message) => (
              <BoardMessage
                key={message.id}
                board={board}
                message={message}
                me={me}
                canReact={canReact}
                onChanged={refresh}
              />
            ))}
          </>
        )}
      </div>
      {root && (
        <BoardComposer
          board={board}
          channel={channel}
          thread={root.id}
          readOnly={root.deleted || !canPost}
          onSent={refresh}
        />
      )}
    </section>
  );
};
