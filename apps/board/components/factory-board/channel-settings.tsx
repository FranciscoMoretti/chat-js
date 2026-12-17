"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Settings } from "@/components/app-icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { channelChange } from "../../lib/workspace/channel";
import type { WorkspaceChannel } from "../../lib/workspace/channel";
import type { FactoryBoardClient } from "./board-client";

export const ChannelSettings = ({
  channel,
  board,
  onChanged,
}: {
  channel: WorkspaceChannel;
  board: FactoryBoardClient;
  onChanged: () => void;
}) => {
  const [open, setOpen] = useState(false);
  const save = useMutation({
    mutationFn: async (form: FormData) => {
      const input = channelChange.safeParse({
        path: channel.path,
        position: form.get("position"),
        details: channel.canManage
          ? { name: form.get("name"), topic: form.get("topic") }
          : undefined,
      });
      if (!input.success) {
        throw new Error("Check the name, topic and sidebar choice.");
      }
      await board.changeChannel(input.data);
    },
    onSuccess: () => {
      onChanged();
      setOpen(false);
    },
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!save.isPending) {
          save.reset();
          setOpen(next);
        }
      }}
    >
      <DialogTrigger
        render={
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Channel settings"
          />
        }
      >
        <Settings />
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Channel settings</DialogTitle>
        <DialogDescription>
          Everyone in this workspace can access #
          {channel.path.split("/").slice(1).join("/")}. Its link stays the same.
        </DialogDescription>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!save.isPending) {
              save.mutate(new FormData(event.currentTarget));
            }
          }}
        >
          {channel.canManage && (
            <>
              <label
                htmlFor="channel-name"
                className="block space-y-2 text-sm font-medium"
              >
                <span>Display name</span>
                <Input
                  id="channel-name"
                  name="name"
                  maxLength={64}
                  defaultValue={channel.details?.name}
                  placeholder={channel.path.split("/").at(-1)}
                />
              </label>
              <label
                htmlFor="channel-topic"
                className="block space-y-2 text-sm font-medium"
              >
                <span>Topic</span>
                <Input
                  id="channel-topic"
                  name="topic"
                  maxLength={240}
                  defaultValue={channel.details?.topic}
                  placeholder="What belongs in this channel?"
                />
              </label>
            </>
          )}
          <label className="block space-y-2 text-sm font-medium">
            <span>In my sidebar</span>
            <select
              name="position"
              className="border-input bg-background block h-9 w-full rounded-md border px-3 text-sm font-normal"
              defaultValue={channel.position}
            >
              <option value="normal">Show in channels</option>
              <option value="pinned">Pin to the top</option>
              <option value="hidden">Move to hidden channels</option>
            </select>
          </label>
          {save.error && (
            <p role="alert" className="text-destructive text-sm">
              {save.error.message}
            </p>
          )}
          <div className="flex justify-end">
            <Button type="submit" disabled={save.isPending}>
              Save changes
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
