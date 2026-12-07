"use client";

import { startTransition, useRef, useState } from "react";
import {
  ArrowUpIcon,
  Clock,
  ListTodo,
  Loader2Icon,
  Paperclip,
} from "@/components/app-icons";
import { MessageComposer } from "@/components/shared/message-composer";
import { InputGroupButton } from "@/components/ui/input-group";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { boardFileCount, boardFileLimit } from "./board-client";
import type { FactoryBoardClient } from "./board-client";
import { DraftBoardAttachment } from "./board-attachments";

const maxMessageLength = 10_000;
const composerLabels = (channel: string, thread: string | undefined) =>
  thread === undefined
    ? {
        label: "Message",
        placeholder: `Message #${channel.split("/").at(-1)}…`,
      }
    : { label: "Reply", placeholder: "Reply to thread…" };

const validateFiles = (selected: File[], eligible: File[], count: number) => {
  if (eligible.length !== selected.length) {
    return "Attachments must be between 1 byte and 100 MB.";
  }
  if (count + selected.length > boardFileCount) {
    return "You can attach up to 10 files.";
  }
  return "";
};

const ComposerStatus = ({
  readOnly,
  error,
}: {
  readOnly: boolean;
  error?: string;
}) => {
  if (readOnly) {
    return (
      <p className="text-muted-foreground px-3 pb-1 text-sm">
        You have read-only access.
      </p>
    );
  }
  if (error === undefined) {
    return null;
  }
  return (
    <p className="text-destructive px-3 pb-1 text-sm" role="alert">
      {error}
    </p>
  );
};

export const BoardComposer = ({
  board,
  channel,
  thread,
  readOnly,
  onSent,
}: {
  board: FactoryBoardClient;
  channel: string;
  thread?: string;
  readOnly: boolean;
  onSent: () => void;
}) => {
  const [draft, setDraft] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [task, setTask] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [sendAt, setSendAt] = useState("");
  const [boardOnly, setBoardOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mutationError, setMutationError] = useState<string>();
  const upload = useRef<HTMLInputElement>(null);
  const attempt = useRef<{
    key: string;
    id: string;
    uploaded: Map<File, string>;
  }>(null);

  const addFiles = (additions: File[]) => {
    const eligible = additions.filter(
      (file) => file.size > 0 && file.size <= boardFileLimit
    );
    setMutationError(
      validateFiles(additions, eligible, files.length) || undefined
    );
    setFiles((previous) => [...previous, ...eligible].slice(0, boardFileCount));
    attempt.current = null;
  };

  const send = async () => {
    setMutationError(undefined);
    setBusy(true);
    try {
      const key = JSON.stringify([
        draft.trim(),
        task,
        scheduling,
        sendAt,
        boardOnly,
      ]);
      if (attempt.current?.key !== key) {
        attempt.current = { key, id: crypto.randomUUID(), uploaded: new Map() };
      }
      const { id, uploaded } = attempt.current;
      const results = await Promise.allSettled(
        files.map(async (file) => {
          const existing = uploaded.get(file);
          if (existing !== undefined) {
            return existing;
          }
          const attachment = await board.upload(file);
          uploaded.set(file, attachment.id);
          return attachment.id;
        })
      );
      const attachments = results.map((result) => {
        if (result.status === "rejected") {
          if (result.reason instanceof Error) {
            throw result.reason;
          }
          throw new Error("Board could not upload this attachment.");
        }
        return result.value;
      });
      const destination = thread === undefined ? { channel } : { re: thread };
      const input = { id, text: draft.trim(), attachments, noSync: boardOnly };
      if (scheduling) {
        await board.schedule(
          destination,
          input,
          new Date(sendAt).toISOString()
        );
      } else if (task) {
        await board.createTask(destination, input);
      } else {
        await board.post(destination, input);
      }
      attempt.current = null;
      setDraft("");
      setFiles([]);
      setTask(false);
      setScheduling(false);
      setSendAt("");
      onSent();
    } catch (error) {
      setMutationError(
        error instanceof Error
          ? error.message
          : "Board could not send this message."
      );
    }
    setBusy(false);
  };

  const canSend =
    !readOnly &&
    !busy &&
    (!scheduling || Boolean(sendAt)) &&
    (Boolean(draft.trim()) || files.length > 0) &&
    draft.length <= maxMessageLength;

  return (
    <div
      className="shrink-0 px-4 pt-2 pb-4"
      data-testid={thread === undefined ? "channel-composer" : "reply-composer"}
    >
      <input
        ref={upload}
        type="file"
        multiple
        hidden
        aria-label="Select files"
        onChange={(event) => {
          addFiles([...(event.currentTarget.files ?? [])]);
          event.currentTarget.value = "";
        }}
      />
      {scheduling && (
        <Input
          type="datetime-local"
          aria-label="Send at"
          value={sendAt}
          onChange={(event) => {
            setSendAt(event.target.value);
          }}
        />
      )}
      <ComposerStatus readOnly={readOnly} error={mutationError} />
      <MessageComposer
        {...composerLabels(channel, thread)}
        draft={draft}
        onDraftChange={setDraft}
        onSubmit={() => {
          startTransition(send);
        }}
        canSend={canSend}
        maxLength={maxMessageLength}
        readOnly={readOnly || busy}
        actions={
          <InputGroupButton
            aria-label="Send"
            size="icon-sm"
            variant="default"
            type="submit"
            disabled={!canSend}
          >
            {busy ? <Loader2Icon className="animate-spin" /> : <ArrowUpIcon />}
          </InputGroupButton>
        }
        onPaste={(event) => {
          const additions = [...event.clipboardData.files];
          if (additions.length) {
            addFiles(additions);
          }
        }}
        attachments={
          files.length > 0 && (
            <div className="flex flex-wrap gap-2 px-2">
              {files.map((file, index) => (
                <DraftBoardAttachment
                  key={`${file.name}-${file.size}-${index}`}
                  file={file}
                  onRemove={() => {
                    if (busy) {
                      return;
                    }
                    attempt.current = null;
                    setFiles((previous) =>
                      previous.filter((_, i) => i !== index)
                    );
                  }}
                />
              ))}
            </div>
          )
        }
        tools={
          !readOnly && (
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Attach files"
                disabled={busy}
                onClick={() => upload.current?.click()}
              >
                <Paperclip />
              </Button>
              {thread === undefined && (
                <Button
                  type="button"
                  variant={task ? "secondary" : "ghost"}
                  size="icon-sm"
                  aria-label="Create task"
                  aria-pressed={task}
                  disabled={busy || scheduling}
                  onClick={() => {
                    setTask(!task);
                  }}
                >
                  <ListTodo />
                </Button>
              )}
              <Button
                type="button"
                variant={scheduling ? "secondary" : "ghost"}
                size="icon-sm"
                aria-label="Schedule message"
                aria-pressed={scheduling}
                disabled={busy || task}
                onClick={() => {
                  setScheduling(!scheduling);
                }}
              >
                <Clock />
              </Button>
              <Button
                type="button"
                variant={boardOnly ? "secondary" : "ghost"}
                size="sm"
                aria-pressed={boardOnly}
                disabled={busy}
                onClick={() => {
                  setBoardOnly(!boardOnly);
                }}
              >
                Board only
              </Button>
            </div>
          )
        }
      />
    </div>
  );
};
