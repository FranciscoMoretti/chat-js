"use client";

import { BoardSchedules } from "./board-schedules";
import { startTransition, useRef } from "react";
import { Clock, ListTodo } from "@/components/app-icons";
import { expandMentions } from "../../lib/workspace/mentions";
import { useBoardMentions } from "./board-mentions";
import { BoardAttachmentControls } from "@/components/board-slots";
import { useBoardDraft } from "./board-drafts";
import { Composer } from "@/components/composer/composer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { boardFileCount, boardFileLimit } from "./board-client";
import type { FactoryBoardClient } from "./board-client";
import { DraftBoardAttachment } from "./board-attachments";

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
  const target = useRef<HTMLDivElement>(null);

  const mentions = useBoardMentions(
    board,
    draft.text,
    draft.mentions,
    (text, selected) => {
      edit({ text, mentions: selected ?? draft.mentions });
    }
  );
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
        text: expandMentions(draft.text.trim(), draft.mentions),
        attachments,
        noSync: boardOnly,
      };
      if (scheduling) {
        await board.schedule(destination, input, {
          at: new Date(sendAt).toISOString(),
        });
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
      ref={target}
      className="relative shrink-0 px-4 pt-2 pb-4"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          mentions.close();
        }
      }}
      data-testid={thread === undefined ? "channel-composer" : "reply-composer"}
    >
      {!readOnly && (
        <BoardSchedules
          board={board}
          channel={channel}
          thread={thread}
          onChanged={onSent}
        />
      )}
      {mentions.menu}
      {scheduling && (
        <div className="mb-2 space-y-1">
          <div className="flex items-center gap-2 text-sm">
            Send at
            <Input
              type="datetime-local"
              className="min-w-0 flex-1"
              aria-label="Send at"
              value={sendAt}
              onChange={(event) => {
                edit({ sendAt: event.target.value });
              }}
            />
          </div>
          {thread !== undefined && (
            <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  const date = new Date(Date.now() + 3_600_000);
                  const local = new Date(
                    date.getTime() - date.getTimezoneOffset() * 60_000
                  );
                  edit({
                    sendAt: local.toISOString().slice(0, 16),
                    text: draft.text || "Reminder to follow up on this thread.",
                  });
                }}
              >
                Remind thread in 1 hour
              </Button>
              <span>Visible to everyone in this thread.</span>
            </div>
          )}
        </div>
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
        editorRef={mentions.editor}
        onEditorKeyDown={mentions.handleEditorKeyDown}
        onDraftChange={mentions.handleDraftChange}
        onSubmit={() => {
          startTransition(send);
        }}
        disabled={busy || readOnly || (scheduling && !sendAt)}
        status={busy ? "submitted" : "ready"}
        maxLength={10_000}
        readOnly={readOnly}
        hasAttachments={files.length > 0}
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
              <BoardAttachmentControls
                target={target}
                disabled={busy}
                count={files.length}
                maxFiles={boardFileCount}
                maxBytes={boardFileLimit}
                onFiles={(added, error) => {
                  if (added.length === 0) {
                    update({ error });
                    return;
                  }
                  edit({ files: [...files, ...added], error });
                }}
              />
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
