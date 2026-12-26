"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  Copy,
  Pin,
  PanelLeftClose,
  PanelLeftOpen,
  CircleDot,
} from "@/components/app-icons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { channelLabel } from "../../lib/workspace/channel";
import type {
  WorkspaceChannel,
  ChannelChange,
} from "../../lib/workspace/channel";
import type { BoardClient } from "../../lib/board/client/transport";
import { Follow } from "./inbox";
import { boardHref } from "../../lib/board/client/location";
import { queryRoot } from "./use-board-view";

interface ChannelProps {
  board: BoardClient;
  channel: WorkspaceChannel;
}

const useChannelChange = ({ board, channel }: ChannelProps) => {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async (change: Omit<ChannelChange, "path">) => {
      await board.changeChannel({ path: channel.path, ...change });
    },
    onError: (error, change) => {
      if (change.position !== undefined) {
        toast.error(error.message);
      }
    },
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: [...queryRoot, "channels"] });
    },
  });
};

const copyLink = async (channel: string) => {
  const path = boardHref({ view: "channel", channel });
  const link = new URL(path, window.location.origin).href;
  try {
    await navigator.clipboard.writeText(link);
    toast.success("Channel link copied");
  } catch {
    toast.error("Could not copy the channel link.", { description: link });
  }
};

export const ChannelMenuItems = ({
  onDetails,
  refresh,
  ...props
}: ChannelProps & { onDetails: () => void; refresh: () => void }) => {
  const { channel, board } = props;
  const save = useChannelChange(props);
  const pinned = channel.position === "pinned";
  const hidden = channel.position === "hidden";
  const Visibility = hidden ? PanelLeftOpen : PanelLeftClose;
  return (
    <>
      <DropdownMenuItem onClick={onDetails}>
        <CircleDot />
        View channel details
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        onClick={() => {
          save.mutate({ position: pinned ? "normal" : "pinned" });
        }}
        disabled={save.isPending}
      >
        <Pin />
        {pinned ? "Unpin from top" : "Pin to top"}
      </DropdownMenuItem>
      <Follow
        board={board}
        target={{ channel: channel.path }}
        refresh={refresh}
        display="menu"
      />
      {!board.preview && (
        <DropdownMenuItem
          onClick={() => {
            void copyLink(channel.path);
          }}
        >
          <Copy />
          Copy channel link
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        onClick={() => {
          save.mutate({ position: hidden ? "normal" : "hidden" });
        }}
        disabled={save.isPending}
      >
        <Visibility />
        {hidden ? "Show in sidebar" : "Hide from sidebar"}
      </DropdownMenuItem>
    </>
  );
};

type Field = "name" | "topic";
const focusField = (element: HTMLElement | null) => {
  element?.focus();
};
const fields = { name: "Channel name", topic: "Topic" } as const;

export const ChannelDetails = ({
  onClose,
  ...props
}: ChannelProps & { onClose: () => void }) => {
  const { channel } = props;
  const name = channelLabel(channel.path, channel.details);
  const [editing, setEditing] = useState<Field>();
  const save = useChannelChange(props);
  const cancel = () => {
    save.reset();
    setEditing(undefined);
  };
  const row = (field: Field) => {
    const label = fields[field];
    const value = field === "name" ? name : (channel.details?.topic ?? "");
    const editingField = field === editing;
    const input = {
      id: "channel-field",
      name: field,
      defaultValue: value,
      ref: focusField,
    };
    if (editingField) {
      return (
        <form
          key={field}
          className="space-y-2 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (save.isPending) {
              return;
            }
            const data = new FormData(event.currentTarget);
            const text = data.get(field);
            if (typeof text !== "string") {
              return;
            }
            const details = { [field]: text.trim() };
            save.mutate({ details }, { onSuccess: cancel });
          }}
        >
          <label htmlFor="channel-field" className="text-sm font-semibold">
            {label}
          </label>
          {field === "name" ? (
            <Input
              {...input}
              maxLength={64}
              placeholder={channel.path.split("/").at(-1)}
            />
          ) : (
            <Textarea
              {...input}
              maxLength={240}
              rows={3}
              placeholder="What belongs in this channel?"
            />
          )}
          {save.error && (
            <p className="text-destructive text-xs" role="alert">
              {save.error.message}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={save.isPending}
              onClick={cancel}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={save.isPending}>
              Save
            </Button>
          </div>
        </form>
      );
    }
    return (
      <div key={field} className="flex items-start justify-between gap-4 p-4">
        <div className="min-w-0">
          <p className="font-semibold">{label}</p>
          <p className="text-muted-foreground mt-1 wrap-anywhere whitespace-pre-wrap">
            {value || "No topic yet"}
          </p>
        </div>
        {channel.canManage && editing === undefined && (
          <Button
            variant="link"
            size="sm"
            className="h-auto px-0 py-0 text-sky-700 dark:text-sky-400"
            aria-label={`Edit ${label.toLowerCase()}`}
            onClick={() => {
              setEditing(field);
            }}
          >
            Edit
          </Button>
        )}
      </div>
    );
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[85dvh] grid-cols-1 gap-0 overflow-y-auto rounded-2xl p-0 sm:max-w-lg">
        <div className="flex min-w-0 items-center gap-1.5 py-4 ps-5 pe-14">
          <DialogTitle className="truncate text-xl font-bold">
            # {name}
          </DialogTitle>
          {!props.board.preview && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground shrink-0"
              aria-label="Copy channel link"
              title="Copy channel link"
              onClick={() => {
                void copyLink(channel.path);
              }}
            >
              <Copy />
            </Button>
          )}
        </div>
        <div className="bg-muted/40 border-t p-5">
          <div className="bg-background divide-y rounded-xl border text-sm">
            {row("name")}
            {row("topic")}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
