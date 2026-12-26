"use client";
import {
  Command,
  CommandDialog,
  CommandInput,
  CommandGroup,
  CommandItem,
  CommandList,
  CommandEmpty,
} from "@/components/ui/command";
import { channelLabel } from "../../lib/workspace/channel";
import type { WorkspaceChannel } from "../../lib/workspace/channel";
import type { BoardLocation, Navigate } from "../../lib/board/client/location";

export const destinations = (
  channels: WorkspaceChannel[]
): { id: string; title: string; location: BoardLocation }[] => [
  ...(["activity", "inbox", "tasks", "schedules"] as const).map((view) => ({
    id: view,
    title:
      view === "schedules"
        ? "Scheduled"
        : view.charAt(0).toUpperCase() + view.slice(1),
    location: { view },
  })),
  ...channels.map(({ path, details }) => ({
    id: `#${path}`,
    title: `#${channelLabel(path, details)}${path.split("/").length > 2 ? ` · ${path}` : ""}`,
    location: { view: "channel" as const, channel: path },
  })),
];

export const Jump = ({
  channels,
  navigate,
  close,
}: {
  channels: WorkspaceChannel[];
  navigate: Navigate;
  close: () => void;
}) => (
  <CommandDialog
    open
    onOpenChange={(open) => {
      if (!open) {
        close();
      }
    }}
    title="Jump to"
  >
    <Command>
      <CommandInput placeholder="Find a view or channel…" />
      <CommandList>
        <CommandEmpty>No views or channels found.</CommandEmpty>
        <CommandGroup heading="Views and channels">
          {destinations(channels).map(({ id, title, location }) => (
            <CommandItem
              key={id}
              value={title}
              onSelect={() => {
                navigate(location);
              }}
            >
              {title}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  </CommandDialog>
);
