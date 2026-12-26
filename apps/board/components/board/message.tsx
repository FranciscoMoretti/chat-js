"use client";

import type { Me, MessageView } from "@vercel/board";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import type { ReactNode } from "react";
import { BoardMessageActions } from "@/integrations/board/slots";
import { MessageSquare, Plus } from "@/components/app-icons";
import { authorName } from "../../lib/workspace/member";
import { editMentions, readableMentions } from "../../lib/workspace/mentions";
import { useBoardMembers } from "./use-board-view";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { parseLabels } from "../../lib/board/client/labels";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { boardHref } from "../../lib/board/client/location";
import { Response } from "@/components/ai-elements/response";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { BoardAttachment } from "./attachments";
import type { BoardClient } from "../../lib/board/client/transport";

const messageTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
});
const copy = async (value: string) => {
  try {
    await navigator.clipboard.writeText(value);
    toast.success("Copied");
  } catch {
    toast.error("Clipboard unavailable");
  }
};
const MessageActions = ({
  message,
  text,
  me,
  replies,
  replyActions,
  onOpen,
  canReact,
  react,
  pending,
  onSave,
  onLabels,
  onEdit,
  onDelete,
}: {
  message: MessageView;
  text: string;
  me?: Me;
  replies?: number;
  replyActions?: ReactNode;
  onOpen?: () => void;
  canReact: boolean;
  react: (emoji: string, remove: boolean) => void;
  pending: boolean;
  onSave: () => void;
  onLabels: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) => {
  const replyCount = replies ?? 0;
  const replyLabel =
    replyCount > 0
      ? `${replyCount} ${replyCount === 1 ? "reply" : "replies"}`
      : "Reply";
  return (
    <div className="flex flex-wrap items-center gap-1">
      {onOpen && (
        <Button size="sm" variant="ghost" onClick={onOpen}>
          <MessageSquare />
          {replyLabel}
        </Button>
      )}
      <BoardMessageActions
        message={message}
        actor={me?.actor}
        canReact={canReact}
        onReact={react}
        pending={pending}
      />
      {replyActions}
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={pending}
          className="hover:bg-muted size-8 rounded-md text-sm"
          aria-label="Message actions"
        >
          •••
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onClick={onSave}>Add to Inbox</DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              void copy(text);
            }}
          >
            Copy text
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              void copy(message.id);
            }}
          >
            Copy message ID
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              void copy(
                new URL(
                  boardHref({
                    view: "channel",
                    channel: message.channel,
                    thread: message.re ?? message.id,
                    message: message.id,
                  }),
                  window.location.origin
                ).href
              );
            }}
          >
            Copy message link
          </DropdownMenuItem>
          {onEdit && (
            <DropdownMenuItem onClick={onLabels}>Edit labels</DropdownMenuItem>
          )}
          {onEdit && (
            <DropdownMenuItem onClick={onEdit}>Edit message</DropdownMenuItem>
          )}
          {onDelete && (
            <DropdownMenuItem onClick={onDelete}>
              Delete message
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};

const MessageAttachments = ({
  board,
  attachments,
}: {
  board: BoardClient;
  attachments: MessageView["attachments"];
}) => {
  if (attachments.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-wrap items-start gap-2 py-1">
      {attachments.map((file) => (
        <BoardAttachment
          key={file.id}
          title={file.name}
          type={file.type}
          url={board.attachmentUrl(file.id)}
        />
      ))}
    </div>
  );
};

const MessageLabels = ({ labels }: { labels: MessageView["labels"] }) => {
  const entries = Object.entries(labels).filter(
    ([label]) => !label.startsWith("board.")
  );
  if (entries.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-wrap gap-1">
      {entries.map(([label, value]) => (
        <span
          key={label}
          className="bg-muted text-muted-foreground rounded-md px-2 py-0.5 text-xs"
        >
          {label}={value}
        </span>
      ))}
    </div>
  );
};

const Delivery = ({ message }: { message: MessageView }) => (
  <>
    {Boolean(message.from) && (
      <span className="text-muted-foreground truncate text-xs">
        via {message.from}
      </span>
    )}
    {Object.keys(message.undelivered).map((dest) => (
      <span key={dest} className="text-destructive truncate text-xs">
        Not delivered to {dest}
      </span>
    ))}
  </>
);
const MessageHeader = ({
  compact,
  name,
  message,
}: {
  compact?: boolean;
  name: string;
  message: MessageView;
}) => (
  <>
    <span className={compact === true ? "sr-only" : "text-sm font-semibold"}>
      {name}
    </span>
    <time
      dateTime={message.createdAt}
      className="text-muted-foreground text-xs"
    >
      {messageTime.format(new Date(message.createdAt))}
    </time>
    <Delivery message={message} />{" "}
    {Boolean(message.editedAt) && (
      <span className="text-muted-foreground text-xs">edited</span>
    )}
    {message.task && (
      <span className="bg-muted text-muted-foreground rounded-md px-2 py-0.5 text-xs capitalize">
        {message.task.state}
      </span>
    )}
  </>
);
export const BoardMessage = ({
  board,
  message,
  me,
  canReact,
  replies,
  replyActions,
  onOpen,
  onChanged,
  compact,
  lastReply,
}: {
  board: BoardClient;
  message: MessageView;
  me?: Me;
  canReact: boolean;
  replies?: number;
  replyActions?: ReactNode;
  onOpen?: () => void;
  onChanged: () => void;
  compact?: boolean;
  lastReply?: string;
}) => {
  const [labels, setLabels] = useState<string>();
  const [draft, setDraft] = useState<
    ReturnType<typeof editMentions> & { revision: number }
  >();
  const [deleteRevision, setDeleteRevision] = useState<number>();
  const members = useBoardMembers(board);
  const owner = me?.actor === message.by.actor;
  const name = authorName(message, members, board.authorLabels);
  const text = readableMentions(message.text, members);
  const mutation = useMutation({
    mutationFn: async (operation: () => Promise<unknown>) => await operation(),
    onSuccess: onChanged,
  });
  return (
    <article
      className="group hover:bg-muted/35 flex min-w-0 gap-3 rounded-lg px-3 py-3"
      data-message-id={message.id}
    >
      <Avatar className={compact === true ? "invisible size-9" : "size-9"}>
        <AvatarImage src={message.author?.avatar ?? undefined} alt="" />
        <AvatarFallback>{name.slice(0, 2).toUpperCase()}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex min-h-5 flex-wrap items-center gap-x-2">
          <MessageHeader compact={compact} message={message} name={name} />{" "}
        </div>
        {message.deleted ? (
          <p className="text-muted-foreground text-sm italic">
            Message deleted
          </p>
        ) : (
          <>
            {draft === undefined ? (
              <Response mode="static" className="min-w-0 text-sm break-words">
                {text}
              </Response>
            ) : (
              <form
                className="space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (draft.text.trim() !== "") {
                    mutation.mutate(
                      async () =>
                        await board.edit(
                          { id: message.id, revision: draft.revision },
                          draft.serialize(draft.text.trim())
                        ),
                      {
                        onSuccess: () => {
                          setDraft(undefined);
                        },
                      }
                    );
                  }
                }}
              >
                <Textarea
                  value={draft.text}
                  aria-label="Edit message"
                  onChange={(event) => {
                    setDraft({ ...draft, text: event.target.value });
                  }}
                />
                <Button
                  size="sm"
                  type="submit"
                  disabled={mutation.isPending || draft.text.trim() === ""}
                >
                  Save
                </Button>{" "}
                <Button
                  size="sm"
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setDraft(undefined);
                  }}
                >
                  Cancel
                </Button>
              </form>
            )}
            <MessageAttachments
              board={board}
              attachments={message.attachments}
            />
            {message.blocks.map((block, index) => (
              <details key={block.schema + String(index)} className="text-xs">
                <summary>
                  {block.schema} v{block.version}
                </summary>
                <pre className="max-h-40 overflow-auto whitespace-pre-wrap">
                  {JSON.stringify(block.data, null, 2)}
                </pre>
              </details>
            ))}
            <MessageLabels labels={message.labels} />
            {labels !== undefined && (
              <form
                className="flex flex-wrap gap-1"
                onSubmit={(event) => {
                  event.preventDefault();
                  mutation.mutate(
                    async () => {
                      const parsed = parseLabels(labels) ?? {};
                      await board.labels(
                        message.id,
                        parsed,
                        Object.keys(message.labels).filter(
                          (key) =>
                            !key.startsWith("board.") &&
                            !Object.hasOwn(parsed, key)
                        )
                      );
                    },
                    {
                      onSuccess: () => {
                        setLabels(undefined);
                      },
                    }
                  );
                }}
              >
                <Input
                  value={labels}
                  aria-label="Labels"
                  placeholder="priority=high, team=design"
                  onChange={(event) => {
                    setLabels(event.target.value);
                  }}
                />
                <Button type="submit" size="sm">
                  Save labels
                </Button>
                <Button
                  size="sm"
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setLabels(undefined);
                  }}
                >
                  Cancel
                </Button>
              </form>
            )}
            {lastReply !== undefined && (
              <span className="text-muted-foreground text-xs">
                Last reply {messageTime.format(new Date(lastReply))}
              </span>
            )}
            <MessageActions
              text={text}
              message={message}
              me={me}
              replies={replies}
              replyActions={replyActions}
              onOpen={onOpen}
              canReact={canReact}
              react={(emoji, remove) => {
                mutation.mutate(
                  async () => await board.react(message.id, emoji, remove)
                );
              }}
              pending={mutation.isPending}
              onSave={() => {
                mutation.mutate(async () => await board.addInbox(message.id), {
                  onSuccess: () => {
                    toast.success("Added to Inbox");
                  },
                });
              }}
              onLabels={() => {
                setLabels(
                  Object.entries(message.labels)
                    .filter(([key]) => !key.startsWith("board."))
                    .map(([key, value]) => `${key}=${value}`)
                    .join(", ")
                );
              }}
              onEdit={
                owner
                  ? () => {
                      setDraft(
                        (current) =>
                          current ?? {
                            ...editMentions(message.text, members),
                            revision: message.revision,
                          }
                      );
                    }
                  : undefined
              }
              onDelete={
                owner
                  ? () => {
                      setDeleteRevision(message.revision);
                    }
                  : undefined
              }
            />
          </>
        )}
        {mutation.isError && deleteRevision === undefined && (
          <p role="alert" className="text-destructive text-sm">
            {mutation.error.message}
          </p>
        )}
      </div>
      {deleteRevision !== undefined && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setDeleteRevision(undefined);
            }
          }}
        >
          <DialogContent>
            <DialogTitle>Delete this message?</DialogTitle>
            {Boolean(message.from) && (
              <p className="text-sm">
                This message came from {message.from}. Check the source for any
                remaining copy.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setDeleteRevision(undefined);
                }}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={mutation.isPending}
                onClick={() => {
                  mutation.mutate(
                    async () =>
                      await board.remove({
                        id: message.id,
                        revision: deleteRevision,
                      }),
                    {
                      onSuccess: () => {
                        setDeleteRevision(undefined);
                        setDraft(undefined);
                      },
                    }
                  );
                }}
              >
                Delete
              </Button>
            </div>
            {mutation.isError && (
              <p role="alert" className="text-destructive text-sm">
                {mutation.error.message}
              </p>
            )}
          </DialogContent>
        </Dialog>
      )}
    </article>
  );
};

export const MakeTaskButton = ({
  onClick,
  disabled,
}: {
  onClick: () => void;
  disabled: boolean;
}) => (
  <Button variant="outline" size="sm" onClick={onClick} disabled={disabled}>
    <Plus />
    Make task
  </Button>
);
