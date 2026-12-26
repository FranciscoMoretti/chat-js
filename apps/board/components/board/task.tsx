"use client";

import { startTransition, useState } from "react";
import { useInfiniteQuery, useQuery, useMutation } from "@tanstack/react-query";
import type { TaskView } from "@vercel/board";
import { ListTodo } from "@/components/app-icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { readableMentions } from "../../lib/workspace/mentions";
import { Assignees } from "./task-options";
import { memberName } from "../../lib/workspace/member";
import type { BoardMember } from "../../lib/workspace/member";
import type { BoardClient, TaskAction } from "../../lib/board/client/transport";
import {
  useBoardMembers,
  useBoardThread,
  queryRoot,
  useBoardTasks,
} from "./use-board-view";

interface TaskProps {
  board: BoardClient;
  id: string;
  task: TaskView;
}

type Send = (action: TaskAction) => void;
type Reason = "block" | "fail" | "cancel";

const TaskHistory = ({
  board,
  id,
  members,
  cursor,
}: {
  cursor?: string;
  board: BoardClient;
  id: string;
  members: BoardMember[];
}) => {
  const history = useInfiniteQuery({
    queryKey: [...queryRoot, "task-events", id],
    queryFn: async ({ signal, pageParam }) =>
      await board.taskEvents(id, pageParam, signal),
    initialPageParam: id,
    getNextPageParam: (page, _pages, after) =>
      page.cursor !== after && page.cursor !== cursor ? page.cursor : undefined,
  });
  if (history.error) {
    return <p role="alert">{history.error.message}</p>;
  }
  const events =
    history.data?.pages.flatMap((page) =>
      page.events.filter(
        (event) => event.type.startsWith("task.") && event.message?.id === id
      )
    ) ?? [];
  return (
    <div className="space-y-1 border-t pt-2">
      <h3 className="font-medium">Task history</h3>
      {events.length === 0 && (
        <p className="text-muted-foreground">
          {history.isPending ? "Loading history…" : "No task changes recorded."}
        </p>
      )}
      <ol className="space-y-1">
        {events.map((event) => {
          const actor = event.actor?.id;
          const task = event.message?.task;
          const recipient = task?.for;
          const description =
            event.type === "task.assigned"
              ? `assigned to ${recipient !== null && recipient !== undefined ? memberName(members, recipient, board.authorLabels) : "anyone"}`
              : event.type.slice(5).replaceAll("_", " ");
          const reason = task?.blocked?.reason ?? task?.reason;

          return (
            <li className="flex gap-2" key={event.cursor}>
              <time
                className="text-muted-foreground shrink-0 tabular-nums"
                dateTime={event.createdAt}
              >
                {event.createdAt.slice(0, 16).replace("T", " ")} UTC
              </time>
              <span>
                {actor !== undefined &&
                  memberName(members, actor, board.authorLabels)}{" "}
                {description}
                {reason !== undefined && reason !== null ? ` · ${reason}` : ""}
              </span>
            </li>
          );
        })}
      </ol>
      {history.hasNextPage && (
        <Button
          size="sm"
          variant="ghost"
          disabled={history.isFetching}
          onClick={() => {
            startTransition(async () => {
              await history.fetchNextPage();
            });
          }}
        >
          Load more events
        </Button>
      )}
    </div>
  );
};

const Dependencies = ({
  board,
  task,
  id,
  send,
}: TaskProps & { send: Send }) => {
  const members = useBoardMembers(board);
  const choices = useBoardTasks(board, "all");
  const options =
    choices.data?.pages.flatMap((page) =>
      page.tasks.map((entry) => entry.message)
    ) ?? [];
  const eligible = options.filter(
    (option) =>
      option.id !== id &&
      !task.needs.includes(option.id) &&
      !option.deleted &&
      !["completed", "canceled"].includes(option.task?.state ?? "")
  );
  return (
    <div className="space-y-1">
      {task.needs.map((need) => {
        const prerequisite = options.find((option) => option.id === need);
        return (
          <div key={need} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate">
              #{need} {readableMentions(prerequisite?.text ?? "", members)}
            </span>
            <span className="text-muted-foreground">
              {prerequisite?.task?.state}
            </span>
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Remove dependency #${need}`}
              onClick={() => {
                send({
                  action: "needs",
                  needs: task.needs.filter((value) => value !== need),
                });
              }}
            >
              Remove
            </Button>
          </div>
        );
      })}
      <label className="flex items-center gap-2">
        Depends on
        <select
          className="bg-background min-w-0 flex-1 rounded-md border p-1.5"
          value=""
          disabled={eligible.length === 0}
          onChange={(event) => {
            send({
              action: "needs",
              needs: [...task.needs, event.target.value],
            });
          }}
        >
          <option value="" disabled>
            {eligible.length === 0
              ? "No other open tasks"
              : "Add a prerequisite"}
          </option>
          {eligible.map((option) => (
            <option key={option.id} value={option.id}>
              #{option.id}{" "}
              {readableMentions(option.text.split("\n")[0], members)}
            </option>
          ))}
        </select>
      </label>
      {choices.error && <p role="alert">{choices.error.message}</p>}
      {choices.hasNextPage && (
        <Button
          size="sm"
          variant="ghost"
          disabled={choices.isFetching}
          onClick={() => {
            startTransition(async () => {
              await choices.fetchNextPage();
            });
          }}
        >
          Load more tasks
        </Button>
      )}
    </div>
  );
};

const ReasonForm = ({
  action,
  send,
  cancel,
}: {
  action: Reason;
  send: Send;
  cancel: () => void;
}) => {
  const [reason, setReason] = useState("");
  return (
    <form
      className="flex flex-wrap items-center gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        if (reason.trim() !== "") {
          send({ action, reason: reason.trim() });
        }
      }}
    >
      <Input
        aria-label="Reason"
        className="h-8 min-w-32 flex-1"
        placeholder="Reason"
        value={reason}
        onChange={(event) => {
          setReason(event.target.value);
        }}
        maxLength={1000}
        required
      />
      <Button type="submit" size="sm" disabled={reason.trim() === ""}>
        Confirm {action}
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={cancel}>
        Dismiss
      </Button>
    </form>
  );
};

const actionsFor = (task: TaskView, actor: string, held: boolean) => {
  const owner = task.by === actor;
  const operations: TaskAction["action"][] = [];
  if (task.state === "ready" && (task.for === null || task.for === actor)) {
    operations.push("claim");
  }
  if (held) {
    operations.push("complete", "release", "renew", "fail");
  }
  if (held || (owner && ["ready", "waiting"].includes(task.state))) {
    operations.push("block");
  }
  if (owner && task.state === "blocked") {
    operations.push("unblock");
  }
  if (owner && task.state === "failed") {
    operations.push("reopen");
  }
  if (owner && !["completed", "canceled"].includes(task.state)) {
    operations.push("cancel");
  }
  return operations;
};

const TaskActions = ({
  actions,
  send,
  ask,
}: {
  actions: TaskAction["action"][];
  send: Send;
  ask: (action: Reason) => void;
}) =>
  actions.map((action) => (
    <Button
      key={action}
      size="sm"
      variant={
        action === "complete" || action === "claim" ? "default" : "outline"
      }
      onClick={() => {
        if (action === "cancel" || action === "block" || action === "fail") {
          ask(action);
        } else if (action !== "assign" && action !== "needs") {
          send({ action });
        }
      }}
    >
      {action === "cancel"
        ? "Cancel task"
        : action.charAt(0).toUpperCase() + action.slice(1)}
    </Button>
  ));

const Dependency = ({
  board,
  id,
  open,
}: {
  board: BoardClient;
  id: string;
  open: (id: string) => void;
}) => {
  const members = useBoardMembers(board);
  const query = useBoardThread(board, id);
  const post = query.data?.message;
  return (
    <button
      type="button"
      className="max-w-full truncate underline underline-offset-2"
      onClick={() => {
        open(id);
      }}
    >
      #{id} · {post?.task?.state ?? (query.error ? "Unavailable" : "Loading…")}{" "}
      {readableMentions(post?.text ?? "", members)}
    </button>
  );
};
const TaskSummary = ({
  board,
  task,
  members,
  openDependency,
  actor,
  claimed,
}: {
  board: BoardClient;
  task: TaskView;
  members: BoardMember[];
  openDependency: (id: string) => void;
  actor: string;
  claimed: boolean;
}) => (
  <>
    {" "}
    {members.some(
      (member) => member.actor === task.for && member.kind === "agent"
    ) && (
      <p className="text-muted-foreground">
        {board.capabilities.watcher
          ? "Mention @agent in a reply to start work. Assignment alone doesn’t start a run."
          : "Reassign this task to a teammate. The agent can answer questions here but cannot claim tasks."}
      </p>
    )}
    {task.claim && (
      <p>
        Claimed by {memberName(members, task.claim.actor, board.authorLabels)}{" "}
        until {task.claim.until.slice(11, 16)} UTC
      </p>
    )}
    {task.needs.length > 0 && (
      <div className="flex flex-wrap gap-2">
        Needs{" "}
        {task.needs.map((need) => (
          <Dependency
            key={need}
            board={board}
            id={need}
            open={openDependency}
          />
        ))}
      </div>
    )}
    <p className="text-muted-foreground">
      Owner · {memberName(members, task.by, board.authorLabels)}
      {task.state === "ready" &&
        task.for !== null &&
        task.for !== actor &&
        " · Only the assignee can claim this task."}
      {task.claim?.actor === actor &&
        !claimed &&
        " · Only the original tab can manage this claim. After a reload, wait for it to expire."}
    </p>
  </>
);
export const TaskControls = ({
  openDependency,
  id,
  task,
  cursor,
  actor,
  board,
  onChanged,
}: TaskProps & {
  cursor?: string;
  openDependency: (id: string) => void;
  actor: string;
  onChanged: () => void;
}) => {
  const [reason, setReason] = useState<Reason>();
  const [result, setResult] = useState("");
  const [expanded, setExpanded] = useState(false);
  const directory = useQuery({
    queryKey: [...queryRoot, "members"],
    queryFn: async ({ signal }) => await board.members(signal),
  });
  const members = directory.data ?? [];
  const owns = task.by === actor;
  const editable = owns && ["ready", "waiting", "blocked"].includes(task.state);
  const held = board.taskClaim(id, actor);
  const claimed = task.claim?.actor === actor && held?.epoch === task.epoch;
  const update = useMutation({
    mutationFn: async (action: TaskAction) => {
      await board.taskAction(id, actor, action, claimed ? held : undefined);
    },
    onSuccess: () => {
      setReason(undefined);
    },
    onSettled: onChanged,
  });
  const send = (input: TaskAction) => {
    update.mutate(
      input.action === "complete" && result.trim()
        ? { ...input, result: result.trim() }
        : input
    );
  };
  return (
    <fieldset
      aria-label="Task"
      disabled={update.isPending}
      className="bg-muted/45 mx-3 min-w-0 space-y-2 rounded-lg p-3 text-xs"
    >
      <div className="flex flex-wrap items-center gap-2">
        <ListTodo className="text-muted-foreground size-4" />
        <span className="font-medium capitalize">{task.state}</span>
        <span className="text-muted-foreground">#{id}</span>
        <span>
          {task.for === null
            ? "Unassigned"
            : memberName(members, task.for, board.authorLabels)}
        </span>
        <Button
          size="sm"
          className="ms-auto"
          variant="ghost"
          aria-expanded={expanded}
          onClick={() => {
            setExpanded(!expanded);
          }}
        >
          Task details
        </Button>
      </div>
      <TaskSummary
        board={board}
        task={task}
        members={members}
        openDependency={openDependency}
        actor={actor}
        claimed={claimed}
      />{" "}
      {claimed && (
        <Input
          placeholder="Result (optional)"
          aria-label="Task result"
          maxLength={1000}
          value={result}
          onChange={(e) => {
            setResult(e.target.value);
          }}
        />
      )}
      <p className="empty:hidden">
        {task.blocked?.reason ?? task.reason ?? task.result}
      </p>
      <div className="flex flex-wrap gap-1 empty:hidden">
        <TaskActions
          actions={actionsFor(task, actor, claimed)}
          send={send}
          ask={setReason}
        />
      </div>
      {reason !== undefined && (
        <ReasonForm
          key={reason}
          action={reason}
          send={send}
          cancel={() => {
            setReason(undefined);
          }}
        />
      )}
      {update.error && (
        <p role="alert" className="text-destructive">
          {update.error.message}
        </p>
      )}
      {expanded && (
        <>
          {editable && (
            <>
              <label className="flex items-center gap-2">
                Assigned to
                <select
                  className="bg-background min-w-0 flex-1 rounded-md border p-1.5"
                  value={task.for ?? ""}
                  onChange={(event) => {
                    send({ action: "assign", for: event.target.value || null });
                  }}
                >
                  <option value="">Anyone</option>
                  <Assignees
                    board={board}
                    members={members}
                    current={task.for}
                  />
                </select>
              </label>
              {directory.error && <p role="alert">{directory.error.message}</p>}
              <Dependencies board={board} id={id} task={task} send={send} />
            </>
          )}
          <TaskHistory
            cursor={cursor}
            board={board}
            id={id}
            members={members}
          />
        </>
      )}
    </fieldset>
  );
};
