import type {
  ChannelChange,
  WorkspaceChannel,
} from "../../lib/workspace/channel";
import type { BoardMember } from "../../lib/workspace/member";
import { z } from "zod";
import type {
  Attachment,
  ChannelsPage,
  InboxPage,
  Me,
  MessageView,
  EventsPage,
  ScheduleView,
  TasksPage,
  ThreadsPage,
  ThreadView,
  UploadTicket,
} from "@vercel/board";

export const boardApi = "/api/factory-board";
const directLimit = 100 * 1024 * 1024;
export const boardFileCount = 10;
export const boardTaskPageSize = 100;
const inlineLimit = 4 * 1024 * 1024;
const jsonHeaders = { "content-type": "application/json" };
const boardError = z.object({ error: z.object({ message: z.string() }) });
const taskClaimSchema = z.object({ epoch: z.number(), token: z.string() });
type TaskClaim = z.infer<typeof taskClaimSchema>;
const taskClaimKey = (id: string, actor: string) =>
  `chatjs:factory-board-claim:${actor}:${id}`;

type WorkspacePage = Omit<ChannelsPage, "channels"> & {
  channels: WorkspaceChannel[];
};

interface ReadOptions {
  channel: string;
  before?: string;
  limit?: number;
  text?: string;
}
interface MessageInput {
  text: string;
  id: string;
  attachments: string[];
  noSync?: boolean;
}
export type TaskAction =
  | { action: "claim" | "renew" | "release" | "unblock" | "reopen" }
  | { action: "complete"; result?: string }
  | { action: "fail" | "block" | "cancel"; reason: string }
  | { action: "assign"; for: string | null }
  | { action: "needs"; needs: string[] };

type Destination = { channel: string } | { re: string };

export const makeBoardClient = ({
  origin = typeof window === "undefined"
    ? "http://localhost"
    : window.location.origin,
  request = fetch,
  directUploads = request !== fetch,
  fileUrl,
}: {
  origin?: string;
  directUploads?: boolean;
  request?: (request: Request) => Promise<Response>;
  fileUrl?: (id: string) => string | undefined;
}) => {
  const fileLimit = directUploads ? directLimit : inlineLimit;
  const taskClaims = new Map<string, TaskClaim>();
  const taskClaim = (id: string, actor: string) => {
    const key = taskClaimKey(id, actor);
    const cached = taskClaims.get(key);
    if (cached !== undefined || request !== fetch) {
      return cached;
    }
    try {
      const value = sessionStorage.getItem(key);
      return value === null
        ? undefined
        : taskClaimSchema.safeParse(JSON.parse(value)).data;
    } catch {
      return cached;
    }
  };
  const rememberClaim = (id: string, actor: string, claim?: TaskClaim) => {
    const key = taskClaimKey(id, actor);
    if (claim === undefined) {
      taskClaims.delete(key);
    } else {
      taskClaims.set(key, claim);
    }
    if (request === fetch) {
      try {
        if (claim === undefined) {
          sessionStorage.removeItem(key);
        } else {
          sessionStorage.setItem(key, JSON.stringify(claim));
        }
      } catch {
        // Storage can be disabled. Keep the claim for the current Board mount.
      }
    }
  };
  const call = async <T>(
    path: string,
    init?: RequestInit,
    query?: Readonly<Record<string, string>>
  ): Promise<T> => {
    const url = new URL(boardApi + path, origin);
    if (query) {
      url.search = new URLSearchParams(query).toString();
    }
    const headers = new Headers(init?.headers);
    headers.set("x-factory-board", "1");
    const response = await request(new Request(url, { ...init, headers }));
    if (!response.ok) {
      if (
        request === fetch &&
        (path === "/me" || path === "/channels") &&
        (response.status === 401 || response.status === 403)
      ) {
        window.location.replace("/board");
      }
      const value: unknown = await response.json().catch(() => null);
      const description = boardError.safeParse(value);
      throw new Error(
        description.data?.error.message ??
          "Board could not complete this request."
      );
    }
    // The authenticated route returns Board protocol JSON. Callers supply the
    // corresponding response type from the same pinned SDK.
    // oxlint-disable-next-line typescript/no-unsafe-return
    return await response.json();
  };
  const write = async <T>(path: string, data: unknown) =>
    await call<T>(path, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify(data),
    });
  return {
    preview: request !== fetch,
    inbox: async (before: string, signal: AbortSignal) =>
      await call<InboxPage>(
        "/me/inbox",
        { signal },
        before === "" ? {} : { before }
      ),
    markInbox: async (id: string, unread: boolean) =>
      await write("/me/inbox/read", { id, unread }),
    fileLimit,
    members: async (signal: AbortSignal) =>
      await call<BoardMember[]>("/members", { signal }),
    me: async (signal: AbortSignal) => await call<Me>("/me", { signal }),
    changeChannel: async (input: ChannelChange) =>
      await write("/channel-settings", input),
    channels: async (signal: AbortSignal) => {
      const channels: WorkspaceChannel[] = [];
      let after: string | null = null;
      do {
        // Each page's cursor is required for the next request.
        // oxlint-disable-next-line eslint/no-await-in-loop
        const page: WorkspacePage = await call<WorkspacePage>(
          "/channels",
          { signal },
          { limit: "500", ...(after === null ? {} : { after }) }
        );
        if (after !== null && page.next === after) {
          throw new Error("Board returned a repeated channel page.");
        }
        channels.push(...page.channels);
        after = page.next;
      } while (after !== null);
      return channels;
    },
    threads: async (
      { channel, before, text, limit = 40 }: ReadOptions,
      signal: AbortSignal
    ) =>
      await call<ThreadsPage>(
        "/threads",
        { signal },
        {
          channel,
          limit: String(limit),
          ...(before === undefined ? {} : { before }),
          ...(text === undefined ? {} : { text }),
        }
      ),
    thread: async (id: string, signal: AbortSignal) =>
      await call<ThreadView>(`/messages/${encodeURIComponent(id)}`, { signal }),
    tasks: async (state: string, after: string, signal: AbortSignal) =>
      await call<TasksPage>(
        "/tasks",
        { signal },
        {
          state,
          limit: String(boardTaskPageSize),
          ...(after === "" ? {} : { after }),
        }
      ),
    createChannel: async (path: string) => await write("/channels", { path }),
    post: async (destination: Destination, input: MessageInput) =>
      await write<{ message: MessageView }>("/messages", {
        ...destination,
        ...input,
      }),
    createTask: async (destination: Destination, input?: MessageInput) =>
      await write<{ task: MessageView }>("/tasks", {
        ...destination,
        ...input,
      }),
    schedule: async (
      destination: Destination,
      input: Omit<MessageInput, "id">,
      timing: { at: string }
    ) =>
      await write("/schedules", {
        ...destination,
        text: input.text,
        attachments: input.attachments,
        noSync: input.noSync,
        ...timing,
      }),
    schedules: async (channel: string, actor: string, signal: AbortSignal) => {
      const { schedules } = await call<{ schedules: ScheduleView[] }>(
        "/schedules",
        { signal },
        { channel, by: actor }
      );
      return schedules.filter(
        (schedule) =>
          schedule.state === "pending" &&
          schedule.by.actor === actor &&
          schedule.channel === channel
      );
    },
    cancelSchedule: async (id: string) =>
      await write(`/schedules/${encodeURIComponent(id)}/cancel`, {}),
    taskEvents: async (id: string, after: string, signal: AbortSignal) =>
      await call<EventsPage>(
        "/events",
        { signal },
        { re: id, after, wait: "0", all: "true" }
      ),
    edit: async (message: Pick<MessageView, "id" | "revision">, text: string) =>
      await write(`/messages/${message.id}/edit`, {
        text,
        revision: message.revision,
      }),
    remove: async (message: Pick<MessageView, "id" | "revision">) =>
      await write(`/messages/${message.id}/delete`, {
        revision: message.revision,
      }),
    react: async (id: string, emoji: string, remove: boolean) =>
      await write(`/messages/${id}/reactions`, { emoji, remove }),
    taskClaim,
    taskAction: async (
      id: string,
      actor: string,
      { action, ...fields }: TaskAction,
      held?: TaskClaim
    ) => {
      const proof = ["renew", "release", "complete", "fail", "block"].includes(
        action
      )
        ? held
        : undefined;
      const result = await write<{ task: MessageView; claim?: TaskClaim }>(
        `/tasks/${id}/${action}`,
        { ...fields, ...proof }
      );
      const claim = action === "renew" ? held : result.claim;
      rememberClaim(id, actor, claim);
    },
    attachmentUrl: (id: string) =>
      fileUrl?.(id) ?? `${boardApi}/attachments/${encodeURIComponent(id)}`,
    upload: async (file: File) => {
      if (file.size > fileLimit) {
        throw new Error(
          `This Board accepts files up to ${fileLimit / (1024 * 1024)} MB.`
        );
      }
      const type = file.type || "application/octet-stream";
      if (file.size <= inlineLimit || request !== fetch) {
        const { attachment } = await call<{ attachment: Attachment }>(
          "/attachments",
          {
            method: "POST",
            headers: {
              "content-type": type,
              "x-board-filename": encodeURIComponent(file.name),
            },
            body: file,
          }
        );
        return attachment;
      }
      const hash = await crypto.subtle.digest(
        "SHA-256",
        await file.arrayBuffer()
      );
      const sha256 = btoa(String.fromCodePoint(...new Uint8Array(hash)));
      const { id, url, headers } = await write<UploadTicket>(
        "/attachments/uploads",
        {
          name: file.name,
          size: file.size,
          type,
          sha256,
        }
      );
      const result = await fetch(url, {
        method: "PUT",
        headers: { "content-type": type, ...headers },
        body: file,
        credentials: "omit",
      });
      if (!result.ok) {
        throw new Error("Board could not upload this attachment.");
      }
      const { attachment } = await write<{ attachment: Attachment }>(
        `/attachments/uploads/${encodeURIComponent(id)}`,
        {}
      );
      return attachment;
    },
  };
};

export type FactoryBoardClient = ReturnType<typeof makeBoardClient>;
