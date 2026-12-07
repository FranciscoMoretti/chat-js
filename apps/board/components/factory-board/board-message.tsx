"use client";

import type { Me, MessageView } from "@vercel/board";
import { useMutation } from "@tanstack/react-query";
import Image from "next/image";
import { useState } from "react";
import {
  MessageSquare,
  Pencil,
  Plus,
  SmilePlus,
  Trash2,
} from "@/components/app-icons";
import { Response } from "@/components/ai-elements/response";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { BoardAttachment, isBoardVideo } from "./board-attachments";
import type { FactoryBoardClient } from "./board-client";

const messageTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});
const reactionGlyphs: Readonly<Record<string, string>> = {
  "+1": "👍",
  thumbsup: "👍",
  heart: "❤️",
  eyes: "👀",
  tada: "🎉",
};

const MessageActions = ({
  message,
  me,
  replies,
  onOpen,
  canReact,
  react,
  pending,
  onEdit,
  onDelete,
}: {
  message: MessageView;
  me?: Me;
  replies?: number;
  onOpen?: () => void;
  canReact: boolean;
  react: (emoji: string, remove: boolean) => void;
  pending: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
}) => {
  const reactions = Object.entries(message.reactions);
  const quickReaction = () => {
    const entry = reactions.find(
      ([emoji]) => emoji === "thumbsup" || emoji === "+1"
    );
    react(
      entry?.[0] ?? "thumbsup",
      me !== undefined && entry?.[1].includes(me.actor) === true
    );
  };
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
      {reactions.map(([emoji, actors]) => {
        const selected = me !== undefined && actors.includes(me.actor);
        return (
          <Button
            key={emoji}
            size="sm"
            variant="outline"
            aria-label={`React with ${emoji}`}
            aria-pressed={selected}
            disabled={!canReact || pending}
            onClick={() => {
              react(emoji, selected);
            }}
          >
            {reactionGlyphs[emoji] ?? emoji} {actors.length}
          </Button>
        );
      })}
      {canReact && (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Add thumbs-up"
          disabled={pending}
          onClick={quickReaction}
        >
          <SmilePlus />
        </Button>
      )}
      {onEdit && (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Edit message"
          disabled={pending}
          onClick={onEdit}
        >
          <Pencil />
        </Button>
      )}
      {onDelete && (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Delete message"
          disabled={pending}
          onClick={onDelete}
        >
          <Trash2 />
        </Button>
      )}
    </div>
  );
};

const MessageAttachments = ({
  board,
  attachments,
}: {
  board: FactoryBoardClient;
  attachments: MessageView["attachments"];
}) => {
  const [preview, setPreview] = useState<MessageView["attachments"][number]>();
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
          viewers
          onOpen={() => {
            setPreview(file);
          }}
        />
      ))}
      {preview && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setPreview(undefined);
            }
          }}
        >
          <DialogContent className="max-h-[90dvh] w-[min(54rem,94vw)] max-w-none overflow-auto">
            <DialogTitle>{preview.name}</DialogTitle>
            {isBoardVideo(preview.type) ? (
              // Board attachments are uploaded independently of caption tracks.
              // oxlint-disable-next-line jsx-a11y/media-has-caption
              <video
                controls
                preload="metadata"
                src={board.attachmentUrl(preview.id)}
                aria-label={preview.name}
                className="max-h-[75dvh] w-full rounded-lg"
              />
            ) : (
              <Image
                src={board.attachmentUrl(preview.id)}
                alt={preview.name}
                width={960}
                height={720}
                className="max-h-[75dvh] w-full object-contain"
                unoptimized
              />
            )}
          </DialogContent>
        </Dialog>
      )}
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

export const BoardMessage = ({
  board,
  message,
  me,
  canReact,
  replies,
  onOpen,
  onChanged,
}: {
  board: FactoryBoardClient;
  message: MessageView;
  me?: Me;
  canReact: boolean;
  replies?: number;
  onOpen?: () => void;
  onChanged: () => void;
}) => {
  const [draft, setDraft] = useState<{ text: string; revision: number }>();
  const [deleteRevision, setDeleteRevision] = useState<number>();
  const owner = me?.actor === message.by.actor;
  const name =
    message.author?.name ??
    message.author?.handle ??
    message.by.profile ??
    "Board";
  const mutation = useMutation({
    mutationFn: async (operation: () => Promise<unknown>) => await operation(),
    onSuccess: onChanged,
  });
  return (
    <article
      className="group hover:bg-muted/35 flex min-w-0 gap-3 rounded-lg px-3 py-3"
      data-message-id={message.id}
    >
      <Avatar className="size-9">
        <AvatarImage src={message.author?.avatar ?? undefined} alt="" />
        <AvatarFallback>{name.slice(0, 2).toUpperCase()}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2">
          <span className="text-sm font-semibold">{name}</span>
          <time
            dateTime={message.createdAt}
            className="text-muted-foreground text-xs"
          >
            {messageTime.format(new Date(message.createdAt))}
          </time>
          {Boolean(message.editedAt) && (
            <span className="text-muted-foreground text-xs">edited</span>
          )}
          {message.task && (
            <span className="bg-muted text-muted-foreground rounded-md px-2 py-0.5 text-xs capitalize">
              {message.task.state}
            </span>
          )}
        </div>
        {message.deleted ? (
          <p className="text-muted-foreground text-sm italic">
            Message deleted
          </p>
        ) : (
          <>
            {draft === undefined ? (
              <Response mode="static" className="min-w-0 text-sm break-words">
                {message.text}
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
                          draft.text.trim()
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
            <MessageLabels labels={message.labels} />
            <MessageActions
              message={message}
              me={me}
              replies={replies}
              onOpen={onOpen}
              canReact={canReact}
              react={(emoji, remove) => {
                mutation.mutate(
                  async () => await board.react(message.id, emoji, remove)
                );
              }}
              pending={mutation.isPending}
              onEdit={
                owner
                  ? () => {
                      setDraft(
                        (current) =>
                          current ?? {
                            text: message.text,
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
