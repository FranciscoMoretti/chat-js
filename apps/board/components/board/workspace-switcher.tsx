"use client";

import Image from "next/image";
import boardIcon from "../../app/icon.svg";
import { Check, ChevronDown, Settings } from "@/components/app-icons";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import type { Workspace } from "../../lib/workspace/policy";

export const BoardIcon = () => (
  <Image
    alt=""
    className="size-8 shrink-0"
    height={32}
    src={boardIcon}
    width={32}
  />
);

export interface WorkspaceMenu {
  active: Workspace;
  choices: Workspace[];
}
const WorkspaceAvatar = ({ item }: { item: Workspace }) => (
  <Avatar className="size-6 rounded-md">
    <AvatarImage src={item.image ?? undefined} alt="" />
    <AvatarFallback className="bg-primary text-primary-foreground rounded-md text-xs">
      {item.name[0]?.toUpperCase()}
    </AvatarFallback>
  </Avatar>
);

export const WorkspaceSwitcher = ({ active, choices }: WorkspaceMenu) => (
  <DropdownMenu>
    <DropdownMenuTrigger className="hover:bg-sidebar-accent flex min-w-0 items-center gap-2 rounded-md p-1 text-sm font-semibold">
      <BoardIcon />
      <span className="truncate">{active.name}</span>
      <ChevronDown className="ms-auto size-4 shrink-0" />
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="w-64">
      {choices.map((item) => (
        <DropdownMenuItem
          key={item.id}
          render={
            <a
              aria-label={item.name}
              href={`/board?workspace=${item.id}`}
              aria-current={active.id === item.id ? "page" : undefined}
            />
          }
        >
          <WorkspaceAvatar item={item} />
          <span className="truncate">{item.name}</span>
          {item.id === active.id && <Check className="ms-auto" />}
        </DropdownMenuItem>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        render={
          <a
            aria-label="Workspace settings"
            href={`/settings?workspace=${active.id}`}
          />
        }
      >
        <Settings /> Workspace settings
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
);
