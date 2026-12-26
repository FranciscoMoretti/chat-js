"use client";

import { canAssign } from "../../lib/workspace/member";
import type { BoardMember } from "../../lib/workspace/member";
import { readableMentions } from "../../lib/workspace/mentions";
import { useBoardMembers, useBoardTasks } from "./use-board-view";
import type { BoardClient, TaskFields } from "../../lib/board/client/transport";
import { Button } from "@/components/ui/button";

export const Assignees = ({
  board,
  members,
  current,
}: {
  board: BoardClient;
  members: BoardMember[];
  current?: string | null;
}) => {
  const people = members.filter((member) =>
    canAssign(member, board.capabilities)
  );
  const byName = Object.groupBy(people, (member) => member.name);
  return (
    <>
      {current !== undefined &&
        current !== null &&
        !people.some((person) => person.actor === current) && (
          <option disabled value={current}>
            Reassignment required
          </option>
        )}
      {people.map((member) => (
        <option value={member.actor} key={member.actor}>
          {member.name}
          {(byName[member.name]?.length ?? 0) > 1 && ` · @${member.handle}`}
        </option>
      ))}
    </>
  );
};

export const TaskOptions = ({
  board,
  fields,
  change,
  id,
}: {
  board: BoardClient;
  fields: TaskFields;
  change: (fields: TaskFields) => void;
  id?: string;
}) => {
  const members = useBoardMembers(board);
  const tasks = useBoardTasks(board, "open");
  const choices =
    tasks.data?.pages
      .flatMap((p) => p.tasks)
      .filter((t) => t.message.id !== id) ?? [];
  const needs = fields.needs ?? [];
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
      <select
        aria-label="Task assignee"
        className="hover:bg-muted field-sizing-content h-7 max-w-full min-w-0 truncate rounded-md border bg-transparent px-2 text-xs font-medium"
        value={fields.for ?? ""}
        onChange={(e) => {
          change({ ...fields, for: e.target.value || undefined });
        }}
      >
        <option value="">Unassigned</option>
        <Assignees board={board} members={members} />
      </select>
      <select
        className="hover:bg-muted field-sizing-content h-7 max-w-full min-w-0 truncate rounded-md border bg-transparent px-2 text-xs font-medium"
        value=""
        aria-label="Task prerequisite"
        onChange={(e) => {
          change({ ...fields, needs: [...needs, e.target.value] });
        }}
      >
        <option value="" disabled>
          Depends on…
        </option>
        {choices
          .filter(({ message }) => !needs.includes(message.id))
          .map(({ message }) => (
            <option key={message.id} value={message.id}>
              #{message.id}{" "}
              {readableMentions(
                message.text.split("\n")[0].replaceAll("**", ""),
                members
              )}
            </option>
          ))}
      </select>
      {tasks.hasNextPage && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            void tasks.fetchNextPage();
          }}
        >
          More choices
        </Button>
      )}
      {needs.map((need) => (
        <Button
          variant="outline"
          size="sm"
          key={need}
          onClick={() => {
            change({ ...fields, needs: needs.filter((v) => v !== need) });
          }}
        >
          #{need} ×
        </Button>
      ))}
    </div>
  );
};
