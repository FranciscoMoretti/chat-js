"use client";

import { useState } from "react";
import { Check, CircleDot, ListFilter, Tag, X } from "@/components/app-icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
} from "@/components/ui/dropdown-menu";
import type { BoardClient } from "../../lib/board/client/transport";
import type { BoardLocation, Navigate } from "../../lib/board/client/location";
import { taskStates } from "../../lib/board/client/location";
import { TaskStatus } from "./task-status";
import type { WorkspaceChannel } from "../../lib/workspace/channel";
import { memberName } from "../../lib/workspace/member";
import { useBoardMembers } from "./use-board-view";
import { ChannelGlyph } from "./channel-glyph";

const views = ["open", "all", "completed"] as const;
const names = {
  state: "Status",
  for: "Assignee",
  owner: "Owner",
  channel: "Channel",
  label: "Label",
};
const properties = ["state", "for", "owner", "channel", "label"] as const;
export const TaskFilters = ({
  board,
  location,
  navigate,
  channels,
}: {
  board: BoardClient;
  location: BoardLocation;
  navigate: Navigate;
  channels: WorkspaceChannel[];
}) => {
  const [editing, setEditing] = useState(false);
  const members = useBoardMembers(board);
  const selected = location.state ?? "open";
  const change = (patch: Partial<BoardLocation>) => {
    navigate({ ...location, ...patch, thread: undefined, message: undefined });
  };
  const active = properties.filter((key) =>
    key === "state"
      ? !views.some((v) => v === selected)
      : location[key] !== undefined
  );
  const memberOptions = members.map((m) => ({
    value: m.actor,
    name: m.name,
    hint: `@${m.handle}`,
  }));
  const choices = {
    owner: memberOptions,
    for: memberOptions,
    channel: channels.map((c) => ({
      value: c.path,
      name: (c.details?.name ?? "") || c.path,
      hint: (c.details?.name ?? "") === "" ? "" : c.path,
    })),
  };
  return (
    <div className="shrink-0 border-b">
      <div className="flex h-11 items-center gap-1 px-3">
        {views.map((v) => (
          <button
            type="button"
            key={v}
            aria-pressed={selected === v}
            onClick={() => {
              change({ state: v });
            }}
            className="text-muted-foreground hover:bg-muted aria-pressed:text-foreground aria-pressed:bg-muted h-7 rounded-md px-2 text-[13px] font-medium first-letter:uppercase"
          >
            {v === "all" ? "All tasks" : v}
          </button>
        ))}
        <DropdownMenu>
          <DropdownMenuTrigger className="text-muted-foreground hover:bg-muted hover:text-foreground ms-auto flex h-7 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium">
            <ListFilter className="size-4" /> Filter
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <CircleDot />
                Status
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="min-w-40">
                {taskStates.map((state) => (
                  <DropdownMenuItem
                    className="capitalize"
                    key={state}
                    onClick={() => {
                      change({ state });
                    }}
                  >
                    {state === "all" || state === "open" ? (
                      <CircleDot />
                    ) : (
                      <TaskStatus state={state} />
                    )}
                    {state}
                    {selected === state && <Check className="ms-auto" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            {(["for", "owner", "channel"] as const).map((key) => (
              <DropdownMenuSub key={key}>
                <DropdownMenuSubTrigger disabled={choices[key].length === 0}>
                  {key === "channel" ? (
                    <ChannelGlyph />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="text-muted-foreground grid size-4 place-items-center rounded-full border text-[10px]"
                    >
                      @
                    </span>
                  )}
                  {names[key]}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="max-h-72 max-w-[58vw] overflow-y-auto">
                  {choices[key].map(({ value, name, hint }) => (
                    <DropdownMenuItem
                      key={value}
                      onClick={() => {
                        change({ [key]: value });
                      }}
                    >
                      <span className="truncate">{name}</span>
                      <span className="text-muted-foreground truncate text-xs">
                        {hint}
                      </span>
                      {value === location[key] && <Check className="ms-auto" />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            ))}
            <DropdownMenuItem
              onClick={() => {
                setEditing(true);
              }}
            >
              <Tag />
              Label
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {(editing || active.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5 px-4 pb-2">
          {active.map((key) => {
            const value = location[key];
            const name =
              key === "for" || key === "owner"
                ? memberName(members, value ?? "", board.authorLabels)
                : value;
            return (
              <button
                key={key}
                type="button"
                className="hover:bg-muted flex h-7 max-w-full items-center gap-1.5 rounded-md border px-2 text-xs"
                aria-label={`Remove ${names[key]} filter`}
                onClick={() => {
                  change({ [key]: undefined });
                }}
              >
                <span className="text-muted-foreground">{names[key]}</span>
                <span className="truncate">{name}</span>
                <X className="size-3 shrink-0" />
              </button>
            );
          })}
          {editing && (
            <form
              className="flex items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                const field = new FormData(e.currentTarget).get("label");
                change({
                  label:
                    typeof field === "string"
                      ? field.trim() || undefined
                      : undefined,
                });
                setEditing(false);
              }}
            >
              <Input
                name="label"
                defaultValue={location.label}
                className="h-7 w-36 text-xs"
                maxLength={200}
                placeholder="key=value"
                aria-label="Label filter"
              />
              <Button size="sm" type="submit">
                Apply
              </Button>
              <Button
                size="icon-sm"
                type="button"
                variant="ghost"
                aria-label="Cancel label filter"
                onClick={() => {
                  setEditing(false);
                }}
              >
                <X />
              </Button>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
