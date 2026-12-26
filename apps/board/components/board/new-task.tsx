"use client";

import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { startTransition, useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ChevronRight, Plus } from "@/components/app-icons";
import { channelLabel } from "../../lib/workspace/channel";
import type { WorkspaceChannel } from "../../lib/workspace/channel";
import { useBoardDraft } from "./drafts";
import { useComposition } from "./composer";
import type { BoardClient } from "../../lib/board/client/transport";
import { TaskOptions } from "./task-options";

interface Props {
  board: BoardClient;
  channels: WorkspaceChannel[];
  preferred?: string;
  refresh: () => void;
}

const TaskEditor = ({
  board,
  channel,
  state,
  onSent,
}: {
  board: BoardClient;
  channel: string;
  state: ReturnType<typeof useBoardDraft>;
  onSent: () => void;
}) => {
  const title = useRef<HTMLInputElement>(null);
  const { draft, edit } = state;
  const {
    target,
    mentions,
    options,
    send,
    attachments,
    tools,
    disabled,
    tooLong,
  } = useComposition({
    board,
    channel,
    readOnly: channel === "",
    onSent,
    state,
    queue: true,
  });
  const { editor } = mentions;
  const submitShortcut = (event: ReactKeyboardEvent) => {
    if (
      event.key === "Enter" &&
      (event.metaKey || event.ctrlKey) &&
      !event.defaultPrevented &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      startTransition(send);
    }
  };
  useEffect(() => {
    title.current?.focus();
  }, []);
  return (
    <div
      ref={target}
      className="pt-16"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          mentions.close();
        }
      }}
    >
      <div className="space-y-3 px-5 pb-4">
        <Input
          ref={title}
          aria-label="Task title"
          placeholder="Task title"
          className="h-8 rounded-none border-0 bg-transparent p-0 text-lg font-semibold shadow-none focus-visible:ring-0 md:text-lg dark:bg-transparent"
          disabled={draft.busy}
          maxLength={500}
          value={draft.title ?? ""}
          onChange={(e) => {
            edit({ title: e.target.value });
          }}
          onKeyDown={(event) => {
            submitShortcut(event);
            if (
              event.key === "Enter" &&
              !event.metaKey &&
              !event.ctrlKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              editor.current?.focus();
            }
          }}
        />
        <div className="relative">
          <Textarea
            ref={editor}
            aria-label="Task description"
            value={draft.text}
            disabled={draft.busy}
            placeholder="Add a description…"
            className="min-h-24 resize-none rounded-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0 dark:bg-transparent"
            maxLength={10_000}
            onKeyDown={(event) => {
              mentions.handleEditorKeyDown?.(event);
              submitShortcut(event);
            }}
            onChange={(e) => {
              mentions.handleDraftChange(e.target.value);
            }}
          />
          {mentions.menu}
        </div>
        {attachments}
        {options}
        {tooLong && (
          <p role="alert" className="text-destructive text-xs">
            Shorten the title or description to fit 10,000 characters.
          </p>
        )}
        <fieldset disabled={draft.busy} className="min-w-0">
          <TaskOptions
            board={board}
            fields={draft.fields ?? {}}
            change={(fields) => {
              edit({ fields });
            }}
          />
        </fieldset>
      </div>
      <div className="bg-muted/30 flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3">
        {tools}
        <Button
          size="sm"
          disabled={disabled}
          onClick={() => {
            startTransition(send);
          }}
        >
          Create task
        </Button>
      </div>
    </div>
  );
};

export const NewTask = ({ board, channels, preferred, refresh }: Props) => {
  const [open, setOpen] = useState(false);
  const state = useBoardDraft();
  const { draft, edit } = state;
  const destination =
    channels.find((c) => c.path === (draft.destination ?? preferred)) ??
    (draft.destination === undefined ? channels.at(0) : undefined);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const create = (event: KeyboardEvent) => {
      if (
        event.key !== "c" ||
        event.defaultPrevented ||
        event.repeat ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.isComposing ||
        (event.target instanceof Element &&
          event.target.closest(
            "input, textarea, select, [contenteditable=true]"
          )) ||
        document.querySelector(
          '[role="dialog"],[role="menu"],[role="alertdialog"]'
        ) ||
        !trigger.current ||
        trigger.current.getClientRects().length === 0
      ) {
        return;
      }
      event.preventDefault();
      trigger.current.click();
    };
    window.addEventListener("keydown", create);
    return () => {
      window.removeEventListener("keydown", create);
    };
  }, []);
  if (!channels.length) {
    return null;
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!draft.busy) {
          if (value && destination && draft.destination === undefined) {
            state.update({ destination: destination.path });
          }
          if (
            !value &&
            (draft.title ?? "") === "" &&
            !draft.text &&
            !draft.files.length &&
            !draft.fields &&
            (draft.labels ?? "") === ""
          ) {
            state.update();
          }
          setOpen(value);
        }
      }}
    >
      <DialogTrigger
        ref={trigger}
        title="New task (C)"
        aria-keyshortcuts="C"
        className="bg-primary text-primary-foreground hover:bg-primary/90 ms-auto inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium"
      >
        <Plus className="size-4" /> New task
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] gap-0 overflow-y-auto rounded-xl p-0 sm:max-w-xl">
        <TaskEditor
          board={board}
          channel={destination?.path ?? ""}
          state={state}
          onSent={() => {
            setOpen(false);
            refresh();
          }}
        />
        <div className="absolute start-5 top-4 flex max-w-[calc(100%-4rem)] items-center gap-2">
          <select
            aria-label="Destination channel"
            disabled={draft.busy}
            value={destination?.path ?? ""}
            className="bg-muted hover:bg-accent h-7 max-w-48 min-w-0 truncate rounded-md border px-1.5 text-xs font-medium"
            onChange={(e) => {
              edit({ destination: e.target.value, boardOnly: false });
            }}
          >
            {!destination && (
              <option disabled value="">
                Choose a channel
              </option>
            )}
            {channels.map((c) => (
              <option key={c.path} value={c.path}>
                #
                {c.path.split("/").length > 2
                  ? c.path
                  : channelLabel(c.path, c.details)}
              </option>
            ))}
          </select>
          <ChevronRight className="text-muted-foreground size-3 shrink-0" />
          <DialogTitle className="shrink-0 text-sm font-medium">
            New task
          </DialogTitle>
        </div>
      </DialogContent>
    </Dialog>
  );
};
