"use client";

import type { TaskView, ThreadSummaryView } from "@vercel/board";
import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  MessageSquare,
} from "@/components/app-icons";
import { memberName } from "../../lib/workspace/member";
import { readableMentions } from "../../lib/workspace/mentions";
import { useBoardMembers } from "./use-board-view";
import type { BoardClient } from "../../lib/board/client/transport";
import { taskStates } from "../../lib/board/client/location";
import { TaskStatus } from "./task-status";

const taskDate = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
});

interface ListProps {
  board: BoardClient;
  items: ThreadSummaryView[];
  displayChannel: (path: string) => string;
  more: boolean;
  selected?: string;
  open: (id: string) => void;
}

const TaskGroup = ({
  state,
  items,
  more,
  displayChannel,
  board,
  selected,
  open,
}: ListProps & { state: TaskView["state"] }) => {
  const [collapsed, setCollapsed] = useState(false);
  const members = useBoardMembers(board);
  const Arrow = collapsed ? ChevronRight : ChevronDown;
  return (
    <section>
      <button
        type="button"
        className="bg-muted/60 hover:bg-muted flex h-9 w-full items-center gap-2 border-b px-4 text-left text-[13px] font-medium capitalize"
        aria-expanded={!collapsed}
        onClick={() => {
          setCollapsed(!collapsed);
        }}
      >
        <Arrow className="text-muted-foreground size-3.5" />
        <TaskStatus state={state} />
        {state}
        <span
          className="text-muted-foreground font-normal tabular-nums"
          title={more ? "Loaded tasks in this group" : undefined}
        >
          {items.length}
        </span>
      </button>
      {!collapsed &&
        items.map(({ message, replies }) => {
          const { id, task, channel, createdAt } = message;
          if (!task) {
            return null;
          }
          const title =
            readableMentions(
              message.text.split("\n")[0].replaceAll("**", ""),
              members
            ) || "Attachment";
          const actor = task.claim?.actor ?? task.for;
          const assignee =
            actor === null
              ? undefined
              : memberName(members, actor, board.authorLabels);
          const owner = task.claim
            ? `${assignee} until ${new Date(task.claim.until).toLocaleString()}`
            : (assignee ?? "Unassigned");
          const detail =
            task.needs.length && state === "waiting"
              ? `Needs ${task.needs.map((need) => `#${need}`).join(", ")}`
              : (task.blocked?.reason ?? task.reason ?? task.result);
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                open(id);
              }}
              aria-current={selected === id}
              className="hover:bg-muted/50 aria-current:bg-muted border-border/65 flex min-h-11 w-full items-center gap-3 border-b px-4 py-2 text-left text-sm"
            >
              <span
                className="text-muted-foreground w-10 shrink-0 truncate text-right text-xs tabular-nums"
                title={`#${id}`}
              >
                #{id}
              </span>
              <TaskStatus state={state} />
              <span className="sr-only">{state}</span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5 @lg:flex-row @lg:items-center @lg:gap-2.5">
                <span className="truncate font-medium" title={title}>
                  {title}
                </span>
                {replies > 0 && (
                  <span className="text-muted-foreground hidden shrink-0 items-center gap-1 text-xs @xl:flex">
                    <MessageSquare className="size-3" />
                    {replies}
                  </span>
                )}
                <span className="text-muted-foreground flex min-w-0 items-center gap-2 text-xs @lg:contents">
                  <span className="truncate @lg:hidden">
                    #{displayChannel(channel)}
                  </span>
                  {detail !== null && (
                    <span
                      title={detail}
                      className="truncate @lg:max-w-[30%] @lg:shrink-[3]"
                    >
                      {detail}
                    </span>
                  )}
                </span>
              </span>
              <span
                className="text-muted-foreground hidden max-w-[22%] truncate rounded-md border px-1.5 py-0.5 text-xs @lg:block"
                title={channel}
              >
                #{displayChannel(channel)}
              </span>
              <time
                className="text-muted-foreground hidden w-11 shrink-0 text-right text-xs @xl:block"
                dateTime={createdAt}
              >
                {taskDate.format(new Date(createdAt))}
              </time>
              <span
                title={owner}
                className={
                  assignee === undefined
                    ? "sr-only"
                    : "bg-secondary grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-medium uppercase"
                }
              >
                <span className="sr-only">{owner}</span>
                {assignee?.slice(0, 2)}
              </span>
            </button>
          );
        })}
    </section>
  );
};

export const TaskList = (props: ListProps) => {
  const groups = new Map<TaskView["state"], ThreadSummaryView[]>();
  for (const item of props.items) {
    const state = item.message.task?.state;
    if (state) {
      const group = groups.get(state) ?? [];
      group.push(item);
      groups.set(state, group);
    }
  }
  return (
    <div className="@container">
      {taskStates.map((state) => {
        if (state === "all" || state === "open") {
          return null;
        }
        const items = groups.get(state);
        return (
          items && (
            <TaskGroup key={state} {...props} items={items} state={state} />
          )
        );
      })}
    </div>
  );
};
