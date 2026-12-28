"use client";

import { useQueryClient } from "@tanstack/react-query";
import { PendingPosts } from "./pending-posts";
import { sendText } from "../../lib/board/client/outbox";
import { TaskOptions } from "./task-options";
import { parseLabels } from "../../lib/board/client/labels";
import { selectStyle } from "./filters";
import { BoardSchedules } from "./schedules";
import { startTransition, useRef } from "react";
import { Clock, ListTodo } from "@/components/app-icons";
import { bindHandles } from "../../lib/workspace/mentions";
import { isDirectChannel } from "../../lib/workspace/direct";
import { useBoardMentions } from "./mentions";
import {
  BoardAttachmentControls,
  BoardDeliveryControls,
} from "@/integrations/board/slots";
import { useBoardDraft } from "./drafts";
import { Composer } from "@/components/composer/composer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { boardFileCount } from "../../lib/board/client/transport";
import type { BoardClient } from "../../lib/board/client/transport";
import type { MessageView } from "@vercel/board";
import { DraftBoardAttachment } from "./attachments";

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

const ComposerOptions = ({
  draft,
  edit,
  task,
  board,
  update,
  send,
  thread,
}: {
  board: BoardClient;
  task: boolean;
  thread?: string;
  send: () => Promise<void>;
} & ReturnType<typeof useBoardDraft>) => {
  const { busy, scheduling, sendAt } = draft;
  return (
    <>
      {task && (
        <fieldset
          disabled={busy}
          className="mb-2 flex min-w-0 flex-wrap items-center gap-2 text-xs"
        >
          <span className="font-medium">Task</span>
          <TaskOptions
            board={board}
            fields={draft.fields ?? {}}
            change={(fields) => {
              edit({ fields });
            }}
          />
        </fieldset>
      )}
      {draft.labels !== undefined && (
        <Input
          className="mb-2"
          aria-label="Message labels"
          disabled={busy}
          placeholder="priority=high, team=design"
          value={draft.labels}
          onChange={(event) => {
            edit({ labels: event.target.value });
          }}
        />
      )}
      {Boolean(draft.error) && draft.attempt && (
        <div className="flex items-center gap-2 text-xs">
          Unsent · {draft.attempt.uploaded.size} uploaded
          <Button
            size="sm"
            onClick={() => {
              startTransition(send);
            }}
          >
            Retry
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              update();
            }}
          >
            Discard
          </Button>
        </div>
      )}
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
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {[1, 24].map((hours) => (
              <Button
                key={hours}
                size="sm"
                variant="outline"
                onClick={() => {
                  const date = new Date(Date.now() + hours * 3_600_000);
                  edit({
                    sendAt: new Date(
                      date.getTime() - date.getTimezoneOffset() * 60_000
                    )
                      .toISOString()
                      .slice(0, 16),
                  });
                }}
              >
                In {hours === 1 ? "1 hour" : "24 hours"}
              </Button>
            ))}
            <select
              aria-label="Repeat"
              className={selectStyle}
              value={draft.every ?? ""}
              onChange={(event) => {
                edit({ every: event.target.value || undefined, times: 3 });
              }}
            >
              <option value="">Once</option>
              <option value="24h">Every 24 hours</option>
              <option value="168h">Every week</option>
            </select>
            {draft.every !== undefined && (
              <label>
                <input
                  className="w-14 rounded border p-1"
                  type="number"
                  min="2"
                  max="52"
                  value={draft.times}
                  onChange={(event) => {
                    edit({ times: Number(event.target.value) });
                  }}
                />
                sends
              </label>
            )}
            <span>
              {sendAt && `Next send ${new Date(sendAt).toLocaleString()} · `}
              {new Intl.DateTimeFormat().resolvedOptions().timeZone}
            </span>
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
    </>
  );
};
const LabelsButton = ({
  draft,
  edit,
}: Pick<ReturnType<typeof useBoardDraft>, "draft" | "edit">) => (
  <Button
    type="button"
    size="icon-sm"
    aria-label="Add labels"
    variant={draft.labels === undefined ? "ghost" : "secondary"}
    disabled={draft.busy}
    onClick={() => {
      edit({ labels: draft.labels === undefined ? "" : undefined });
    }}
  >
    #
  </Button>
);
const ComposeMode = ({
  draft,
  edit,
  task,
  canToggle,
  canSchedule,
}: { task: boolean; canToggle: boolean; canSchedule: boolean } & Pick<
  ReturnType<typeof useBoardDraft>,
  "draft" | "edit"
>) => {
  const { busy, scheduling } = draft;
  return (
    <>
      {canToggle && (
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
      {canSchedule && (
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
      )}
    </>
  );
};
export const useComposition = ({
  board,
  channel,
  thread,
  readOnly,
  onSent,
  onQueued,
  state,
  queue = false,
}: {
  board: BoardClient;
  channel: string;
  thread?: string;
  readOnly: boolean;
  onSent: (message?: MessageView) => void;
  onQueued?: () => void;
  state: ReturnType<typeof useBoardDraft>;
  queue?: boolean;
}) => {
  const cache = useQueryClient();
  const { draft, edit, update } = state;
  const { busy, sendAt, boardOnly } = draft;
  const direct = isDirectChannel(channel);
  const files = direct ? [] : draft.files;
  const scheduling = !direct && draft.scheduling;
  const task = !direct && (queue || draft.task);
  const body = queue
    ? [draft.title?.trim(), draft.text.trim()].filter(Boolean).join("\n\n")
    : draft.text.trim();
  const disabled =
    busy ||
    readOnly ||
    (queue && ((draft.title?.trim() ?? "") === "" || body.length > 10_000));
  const sending = useRef(false);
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
    if (disabled || sending.current) {
      return;
    }
    sending.current = true;
    const attempt = draft.attempt ?? {
      id: crypto.randomUUID(),
      uploaded: new Map<File, string>(),
    };
    update({ attempt, error: undefined, busy: true });
    try {
      const labels = direct ? undefined : parseLabels(draft.labels);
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
        text: bindHandles(body, draft.mentions),
        attachments,
        noSync: direct || boardOnly,
        labels,
      };
      let posted: MessageView | undefined;
      if (scheduling) {
        await board.schedule(destination, input, {
          at: new Date(sendAt).toISOString(),
          every: draft.every,
          times: draft.every === undefined ? undefined : draft.times,
        });
      } else if (task) {
        await board.createTask(destination, input, draft.fields);
      } else if (!board.preview && files.length === 0 && !direct) {
        void sendText(cache, board, { channel, thread, input });
        onQueued?.();
        update();
        sending.current = false;
        return;
      } else {
        const result = await board.post(destination, input);
        posted = result.message;
      }
      update();
      onSent(posted);
    } catch (error) {
      update({
        busy: false,
        error:
          error instanceof Error
            ? error.message
            : "Board could not send this message.",
      });
    }
    sending.current = false;
  };

  const options = (
    <>
      {" "}
      <ComposerOptions
        board={board}
        draft={draft}
        edit={edit}
        update={update}
        task={task && !queue}
        send={send}
        thread={thread}
      />
      <ComposerStatus readOnly={readOnly} error={draft.error} />
    </>
  );
  const attachments = files.length > 0 && (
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
  );
  const tools = !readOnly && !direct && (
    <div className="flex min-w-0 items-center gap-1">
      <BoardAttachmentControls
        target={target}
        disabled={busy}
        count={files.length}
        maxFiles={boardFileCount}
        maxBytes={board.fileLimit}
        onFiles={(added, error) => {
          if (added.length === 0) {
            update({ error });
            return;
          }
          edit({ files: [...files, ...added], error });
        }}
      />
      <LabelsButton draft={draft} edit={edit} />
      {!queue && (
        <ComposeMode
          draft={draft}
          edit={edit}
          task={task}
          canToggle={thread === undefined}
          canSchedule={board.capabilities.scheduling}
        />
      )}
      <BoardDeliveryControls
        request={board.request}
        channel={channel}
        thread={thread}
        disabled={busy}
        boardOnly={boardOnly}
        onBoardOnlyChange={(value) => {
          edit({ boardOnly: value });
        }}
      />
    </div>
  );
  return {
    target,
    mentions,
    options,
    send,
    attachments,
    tools,
    disabled,
    tooLong: body.length > 10_000,
  };
};
export const BoardComposer = ({
  board,
  channel,
  channelName,
  thread,
  readOnly,
  onSent,
  onQueued,
}: {
  board: BoardClient;
  channel: string;
  channelName?: string;
  thread?: string;
  readOnly: boolean;
  onSent: (message?: MessageView) => void;
  onQueued?: () => void;
}) => {
  const lastTyping = useRef<{ thread: string; at: number } | null>(null);
  const state = useBoardDraft(channel, thread);
  const { draft } = state;
  const { busy, sendAt } = draft;
  const direct = isDirectChannel(channel);
  const scheduling = !direct && draft.scheduling;
  let placeholder =
    channelName === undefined
      ? "Reply or mention @agent…"
      : `Message #${channelName} or mention @agent…`;
  if (direct) {
    placeholder =
      channelName === undefined ? "Reply…" : `Message ${channelName}…`;
  }
  const { target, mentions, options, send, attachments, tools } =
    useComposition({
      board,
      channel,
      thread,
      readOnly,
      onSent,
      onQueued,
      state,
    });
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
      {!readOnly && !direct && (
        <BoardSchedules
          board={board}
          channel={channel}
          thread={thread}
          onChanged={onSent}
        />
      )}
      {!board.preview && (
        <PendingPosts
          board={board}
          channel={channel}
          thread={thread}
          readOnly={readOnly}
        />
      )}
      {mentions.menu}
      {options}
      <Composer
        label={thread === undefined ? "Message" : "Reply"}
        placeholder={!direct && draft.task ? "Describe the task…" : placeholder}
        draft={draft.text}
        editorRef={mentions.editor}
        onEditorKeyDown={mentions.handleEditorKeyDown}
        onDraftChange={(text) => {
          mentions.handleDraftChange(text);
          if (
            thread === undefined ||
            readOnly ||
            board.preview ||
            scheduling ||
            !text.trim()
          ) {
            return;
          }
          const now = Date.now();
          if (
            lastTyping.current?.thread === thread &&
            now - lastTyping.current.at < 3000
          ) {
            return;
          }
          lastTyping.current = { thread, at: now };
          void board.typing(thread).catch(() => {
            // Ephemeral presence must never interrupt a reply.
          });
        }}
        onSubmit={() => {
          startTransition(send);
        }}
        disabled={busy || readOnly || (scheduling && !sendAt)}
        status={busy ? "submitted" : "ready"}
        maxLength={10_000}
        readOnly={readOnly}
        hasAttachments={!direct && draft.files.length > 0}
        attachments={attachments}
        tools={tools}
      />
    </div>
  );
};
