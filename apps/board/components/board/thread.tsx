"use client";

import { startTransition, useState, useRef, useLayoutEffect } from "react";
import type { BoardLocation, Navigate } from "../../lib/board/client/location";
import { Reader, Follow } from "./inbox";
import { TaskOptions } from "./task-options";
import type { TaskFields, BoardClient } from "../../lib/board/client/transport";
import { toast } from "sonner";
import { ChevronLeft, Copy } from "@/components/app-icons";
import type { ReactNode } from "react";
import type { Me, MessageView } from "@vercel/board";
import type { Access } from "@vercel/board/access";
import { Button } from "@/components/ui/button";
import { ThreadReplies, ThreadTitle } from "./thread-replies";
import { currentMessage } from "../../lib/board/client/leases";
import { useClaimClock } from "./use-claim-clock";
import { ThreadTyping } from "./typing";
import { BoardAgentRun } from "./agent-run";
import { BoardComposer } from "./composer";
import { BoardMessage, MakeTaskButton } from "./message";
import { BoardStatus } from "./status";
import { TaskControls } from "./task";
import { useBoardThread, useBoardMembers } from "./use-board-view";
import { isDirectChannel } from "../../lib/workspace/direct";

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

const ThreadPane = ({
  children,
  direct = false,
}: {
  children: ReactNode;
  direct?: boolean;
}) => {
  const [size, setSize] = useState(42);
  const clamp = (n: number) => {
    setSize(Math.max(35, Math.min(65, n)));
  };
  return (
    <section
      aria-label="Thread"
      style={{ width: direct ? "100%" : `${String(size)}%` }}
      className="relative flex min-h-0 min-w-0 flex-col border-s max-lg:w-full!"
    >
      {!direct && (
        <button
          type="button"
          aria-label="Resize thread"
          title="Drag or use left and right arrows to resize"
          className="hover:bg-ring focus:bg-ring absolute inset-y-0 -start-0.5 z-10 hidden w-1 cursor-col-resize touch-none lg:block"
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") {
              clamp(size + 3);
            }
            if (event.key === "ArrowRight") {
              clamp(size - 3);
            }
          }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
              return;
            }
            const rect =
              event.currentTarget.parentElement?.parentElement?.getBoundingClientRect();
            if (rect) {
              clamp((100 * (rect.right - event.clientX)) / rect.width);
            }
          }}
        />
      )}
      {children}
    </section>
  );
};
const useReplyTarget = (target: string | undefined, resolved: boolean) => {
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (resolved && target !== undefined) {
      const element = panel.current?.querySelector(
        `[data-message-id="${CSS.escape(target)}"]`
      );
      element?.scrollIntoView({ block: "center" });
      element?.classList.add("bg-accent");
      return () => element?.classList.remove("bg-accent");
    }
    return () => {
      /* No highlighted reply. */
    };
  }, [resolved, target]);
  return panel;
};
interface ReaderProps {
  board: BoardClient;
  location: BoardLocation;
  navigate: Navigate;
  refresh: () => void;
  onClose: () => void;
}
const InboxReader = ({
  location,
  navigate,
  refresh,
  onClose,
  board,
}: ReaderProps) => {
  const nextUnread = () => {
    startTransition(async () => {
      try {
        let before = "";
        do {
          // Read through sparse pages until another unread item is visible.
          // oxlint-disable-next-line eslint/no-await-in-loop
          const page = await board.inbox(
            before,
            new AbortController().signal,
            "unread"
          );
          const next = page.items.find(
            (item) => (item.message ?? item.thread) !== location.item
          );
          if (next) {
            const item = next.message ?? next.thread;
            // oxlint-disable-next-line eslint/no-await-in-loop
            await board.markInbox(item, false);
            navigate({
              ...location,
              thread: next.thread,
              item,
              message: next.message ?? next.last.id,
            });
            refresh();
            return;
          }
          if (page.older === null || before === page.older) {
            break;
          }
          before = page.older;
        } while (before);
        toast.message("No other unread items");
      } catch {
        toast.error("Could not open the next unread item.");
      }
    });
  };
  return location.item === undefined ? null : (
    <Reader
      id={location.item}
      next={nextUnread}
      close={onClose}
      board={board}
      refresh={refresh}
      snoozed={location.show === "snoozed"}
    />
  );
};
const ThreadHeader = ({
  root,
  board,
  canPost,
  refresh,
  onClose,
  link,
}: {
  root?: MessageView;
  board: BoardClient;
  canPost: boolean;
  refresh: () => void;
  onClose: () => void;
  link?: string;
}) => {
  const channel = root?.channel ?? "";
  const direct = isDirectChannel(channel);
  const people = useBoardMembers(board);
  const agentName =
    people.find((person) => person.direct === channel)?.name ?? "Agent";
  const [taskError, setTaskError] = useState<string>();
  const [taskPending, setTaskPending] = useState(false);
  const [options, setOptions] = useState(false);
  const [fields, setFields] = useState<TaskFields>({});
  const makeTask = (message: MessageView) => {
    setTaskError(undefined);
    setTaskPending(true);
    startTransition(async () => {
      try {
        await board.createTask({ re: message.id }, undefined, fields);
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
    <>
      <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b px-3 py-1">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Close thread"
          onClick={onClose}
        >
          <ChevronLeft />
        </Button>
        <div className="min-w-24 flex-1">
          <h2 className="truncate text-sm font-semibold">
            {direct
              ? agentName
              : `${root?.task ? "Task" : "Thread"} · #${channel.split("/").at(-1)}`}
          </h2>
          {direct ? (
            <p className="text-muted-foreground text-xs">
              Private direct message
            </p>
          ) : (
            root && <ThreadTitle root={root} board={board} />
          )}
        </div>
        {root && (
          <Follow
            target={{ thread: root.id }}
            board={board}
            refresh={refresh}
          />
        )}
        <CopyThreadLink link={link} />
        {root && canPost && !direct && canMakeTask(root) && (
          <>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Task options"
              aria-expanded={options}
              onClick={() => {
                setOptions(!options);
              }}
            >
              ···
            </Button>
            <MakeTaskButton
              disabled={taskPending}
              onClick={() => {
                makeTask(root);
              }}
            />
          </>
        )}
      </header>
      {options && root && !root.task && (
        <div className="border-b p-2">
          <TaskOptions
            board={board}
            id={root.id}
            fields={fields}
            change={setFields}
          />
        </div>
      )}
      {taskError !== undefined && (
        <p className="text-destructive px-3 text-sm" role="alert">
          {taskError}
        </p>
      )}
    </>
  );
};
const ThreadStatus = ({
  failed,
  root,
  refresh,
  onClose,
  unavailable,
}: {
  failed: boolean;
  root?: MessageView;
  refresh: () => void;
  onClose: () => void;
  unavailable: boolean;
}) => (
  <>
    {failed ? (
      <div role="alert" className="space-y-2 p-3 text-sm">
        <p>
          This thread is unavailable. It may have been removed or your access
          may have changed.
        </p>
        <Button size="sm" variant="outline" onClick={refresh}>
          Retry
        </Button>{" "}
        <Button size="sm" onClick={onClose}>
          Back to list
        </Button>
      </div>
    ) : (
      !root && <BoardStatus text="Loading thread…" />
    )}
    {root && unavailable && (
      <output className="p-2 text-sm">The linked reply is unavailable.</output>
    )}
  </>
);
const useThreadFocus = (
  location: BoardLocation,
  id: string,
  root: MessageView | undefined,
  replies: MessageView[]
) => {
  const target = location.message ?? (root && root.id !== id ? id : undefined);
  const resolved =
    target !== undefined &&
    (target === root?.id || replies.some((post) => post.id === target));
  const panel = useReplyTarget(target, resolved);
  return { panel, unavailable: target !== undefined && !resolved };
};
export const BoardThread = ({
  id,
  location,
  navigate,
  link,
  board,
  me,
  access,
  refresh,
  onClose,
}: {
  id: string;
  location: BoardLocation;
  navigate: Navigate;
  link?: string;
  board: BoardClient;
  me?: Me;
  access?: Access;
  refresh: () => void;
  onClose: () => void;
}) => {
  const thread = useBoardThread(board, id);
  const { message, cursor, replies: posts = [] } = thread.data ?? {};
  const clock = useClaimClock(message ? [message] : [], board.preview);
  const root = message && currentMessage(message, clock);
  const channel = root?.channel ?? "";
  const canPost = access?.can("post", channel) === true;
  const canReact = access?.can("react", channel) === true;
  const replies = posts.filter((reply) => !reply.deleted);
  const { panel, unavailable } = useThreadFocus(location, id, root, replies);
  return (
    <ThreadPane
      direct={isDirectChannel(location.channel) || isDirectChannel(channel)}
    >
      <ThreadHeader
        root={root}
        board={board}
        canPost={canPost}
        refresh={refresh}
        onClose={onClose}
        link={link}
      />
      <InboxReader
        board={board}
        location={location}
        navigate={navigate}
        refresh={refresh}
        onClose={onClose}
      />
      <div ref={panel} className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        <ThreadStatus
          failed={thread.isError}
          root={root}
          onClose={onClose}
          refresh={refresh}
          unavailable={unavailable}
        />{" "}
        {root && (
          <>
            {canPost && me && root.task && (
              <TaskControls
                key={root.id}
                openDependency={(threadId) => {
                  navigate({
                    ...location,
                    thread: threadId,
                    message: undefined,
                    item: undefined,
                  });
                }}
                id={root.id}
                task={root.task}
                cursor={cursor}
                actor={me.actor}
                board={board}
                onChanged={refresh}
              />
            )}
            <BoardMessage
              board={board}
              message={root}
              me={me}
              canReact={canReact}
              onChanged={refresh}
            />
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
          {me && !board.preview && !root.deleted && (
            <ThreadTyping
              key={root.id}
              board={board}
              channel={root.channel}
              thread={root.id}
              actor={me.actor}
            />
          )}
          <BoardAgentRun
            root={root}
            replies={replies}
            privateAgent={board.capabilities.personal}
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
    </ThreadPane>
  );
};
