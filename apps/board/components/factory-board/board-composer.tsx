"use client";

import { startTransition, useRef } from "react";
import { Clock, ListTodo, Paperclip } from "@/components/app-icons";
import { useBoardDraft } from "./board-drafts";
import { Composer } from "@/components/composer/composer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { boardFileCount, boardFileLimit } from "./board-client";
import type { FactoryBoardClient } from "./board-client";
import { DraftBoardAttachment } from "./board-attachments";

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
  const { draft, edit, update } = useBoardDraft(channel, thread);
  const { files, busy, task, scheduling, sendAt, boardOnly } = draft;
  const upload = useRef<HTMLInputElement>(null);

  const addFiles = (additions: File[]) => {
    if (readOnly || busy) {
      return;
    }
    const eligible = additions.filter(
      (file) => file.size > 0 && file.size <= boardFileLimit
    );
    edit({
      files: [...files, ...eligible].slice(0, boardFileCount),
      error: validateFiles(additions, eligible, files.length) || undefined,
    });
  };

  const send = async () => {
    if (busy || readOnly) {
      return;
    }
    const attempt = draft.attempt ?? {
      id: crypto.randomUUID(),
      uploaded: new Map<File, string>(),
    };
    update({ attempt, error: undefined, busy: true });
    try {
      const { id, uploaded } = attempt;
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
      const input = {
        id,
        text: draft.text.trim(),
        attachments,
        noSync: boardOnly,
      };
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
      update();
      onSent();
    } catch (error) {
      update({
        busy: false,
        error:
          error instanceof Error
            ? error.message
            : "Board could not send this message.",
      });
    }
  };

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
            edit({ sendAt: event.target.value });
          }}
        />
      )}
      <ComposerStatus readOnly={readOnly} error={draft.error} />
      <Composer
        label={thread === undefined ? "Message" : "Reply"}
        placeholder={
          thread === undefined
            ? `Message #${channel.split("/").at(-1)}…`
            : "Reply to thread…"
        }
        draft={draft.text}
        onDraftChange={(text) => {
          edit({ text });
        }}
        onSubmit={() => {
          startTransition(send);
        }}
        disabled={busy || readOnly || (scheduling && !sendAt)}
        status={busy ? "submitted" : "ready"}
        maxLength={10_000}
        readOnly={readOnly}
        hasAttachments={files.length > 0}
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
                    edit({ files: files.filter((_, i) => i !== index) });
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
                    edit({ task: !task });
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
                  edit({ scheduling: !scheduling });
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
                  edit({ boardOnly: !boardOnly });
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
