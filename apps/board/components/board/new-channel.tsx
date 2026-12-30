"use client";
import { startTransition, useEffect, useRef, useState } from "react";
import { Plus } from "@/components/app-icons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { BoardClient } from "../../lib/board/client/transport";

import {
  validChannel,
  channelNameLimit,
} from "../../lib/workspace/channel-name";

export const NewChannel = ({
  board,
  prefix,
  onClose,
  onCreate,
  onChanged,
}: {
  board: BoardClient;
  prefix: string;
  onClose: () => void;
  onCreate: (channel: string) => void;
  onChanged: () => void;
}) => {
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [mutationError, setMutationError] = useState<string>();
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const suffix = name.trim().replace(/^#/u, "").toLowerCase();
  const channel = prefix + suffix;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          active.current = false;
          onClose();
        }
      }}
    >
      <DialogContent>
        <DialogTitle>New channel</DialogTitle>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!validChannel.test(suffix) || pending) {
              return;
            }
            setPending(true);
            setMutationError(undefined);
            startTransition(async () => {
              try {
                await board.createChannel(channel);
                onChanged();
                if (active.current) {
                  onCreate(channel);
                }
              } catch (error) {
                setMutationError(
                  error instanceof Error
                    ? error.message
                    : "Could not create the channel."
                );
              }
              setPending(false);
            });
          }}
        >
          <Input
            autoFocus
            aria-label="Channel name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
            }}
            placeholder="release-notes"
            maxLength={channelNameLimit}
          />
          <p className="text-muted-foreground text-sm break-all">
            #{channel} · Shared with all workspace members. Hiding a channel
            only changes your sidebar.
          </p>
          {mutationError !== undefined && (
            <p className="text-destructive text-sm" role="alert">
              {mutationError}
            </p>
          )}
          <Button
            type="submit"
            disabled={!validChannel.test(suffix) || pending}
          >
            <Plus />
            Create channel
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};
