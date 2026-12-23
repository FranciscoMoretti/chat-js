import { workspaceCapabilities } from "../../lib/workspace/policy";
import { workspaceUrl } from "../../lib/workspace/url";
import { matchesLabel } from "./labels";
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
  ThreadSummaryView,
  UploadTicket,
} from "@vercel/board";

export class UnsupportedReadError extends Error {
  override name = "UnsupportedReadError";
}
export const boardApi = "/api/workspace/board";
const directLimit = 100 * 1024 * 1024;
export const boardFileCount = 10;
export const boardTaskPageSize = 100;
const inlineLimit = 4 * 1024 * 1024;
const jsonHeaders = { "content-type": "application/json" };
const boardError = z.object({ error: z.object({ message: z.string() }) });
const taskClaimSchema = z.object({ epoch: z.number(), token: z.string() });
type TaskClaim = z.infer<typeof taskClaimSchema>;
const taskClaimKey = (id: string, actor: string) => {
  const key = `chatjs:board-claim:${actor}:${id}`;
  const workspace =
    typeof window === "undefined"
      ? null
      : new URLSearchParams(window.location.search).get("workspace");
  return workspace === null || !workspaceCapabilities(workspace).personal
    ? key
    : `${key}:${workspace}`;
};

type WorkspacePage = Omit<ChannelsPage, "channels"> & {
  channels: WorkspaceChannel[];
};

export interface Filters {
  channel?: string;
  owner?: string;
  for?: string;
  label?: string;
  from?: string;
  text?: string;
}
const queryFilters = ({
  channel,
  for: assignee,
  label,
  from,
  text,
}: Filters) => ({
  ...(channel === undefined ? {} : { channel }),
  ...(assignee === undefined ? {} : { for: assignee }),
  ...(label === undefined ? {} : { label }),
  ...(from === undefined ? {} : { by: from }),
  ...(text === undefined ? {} : { text }),
});
export interface TaskFields {
  for?: string;
  needs?: string[];
}
interface ReadOptions extends Filters {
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
  labels?: Record<string, string>;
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
  canSchedule = true,
  fileUrl,
}: {
  origin?: string;
  directUploads?: boolean;
  canSchedule?: boolean;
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
    if (request === fetch) {
      url.href = new URL(workspaceUrl(url.pathname + url.search), origin).href;
    }
    const headers = new Headers(init?.headers);
    headers.set("x-chatjs-board", "1");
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
      const Failure = response.status === 501 ? UnsupportedReadError : Error;
      throw new Failure(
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
  const thread = async (id: string, signal: AbortSignal) =>
    await call<ThreadView>(`/messages/${encodeURIComponent(id)}`, { signal });
  // A thread search may only return the root and newest reply. Resolve older
  // matches on demand. Never infer a reply target from a root-only result.
  const findReply = async (
    { message, replies, last }: ThreadSummaryView,
    filters: Filters,
    signal: AbortSignal
  ) => {
    const matches = (post: MessageView) =>
      !post.deleted &&
      (filters.text === undefined ||
        post.text.toLowerCase().includes(filters.text.toLowerCase())) &&
      (filters.from === undefined || post.by.actor === filters.from) &&
      (filters.label === undefined ||
        matchesLabel(filters.label, post.labels, message.labels));
    if (!replies || matches(message)) {
      return null;
    }
    if (last && matches(last)) {
      return last;
    }
    const detail = await thread(message.id, signal);
    return detail.replies.findLast(matches) ?? null;
  };
  return {
    request,
    preview: request !== fetch,
    canSchedule,
    inbox: async (before: string, signal: AbortSignal, show = "all") =>
      await call<InboxPage>(
        "/me/inbox",
        { signal },
        {
          ...(before === "" ? {} : { before }),
          ...(show === "all" ? {} : { [show]: "true" }),
        }
      ),
    addInbox: async (id: string) => await write("/me/inbox", { id }),
    removeInbox: async (id: string) => await write("/me/inbox/remove", { id }),
    snoozeInbox: async (id: string, until: string | null) =>
      await write("/me/inbox/snooze", { id, until }),
    follows: async (signal: AbortSignal) => {
      const entries = new Set<string>();
      let before: string | null = null;
      do {
        // Only the preceding response can identify the next page.
        const page: {
          follows: { channel?: string; thread?: string }[];
          older: string | null;
          // oxlint-disable-next-line eslint/no-await-in-loop
        } = await call(
          "/me/inbox/follows",
          { signal },
          { limit: "200", ...(before === null ? {} : { before }) }
        );
        for (const entry of page.follows) {
          entries.add(
            JSON.stringify(
              entry.thread === undefined
                ? { channel: entry.channel }
                : { thread: entry.thread }
            )
          );
        }
        if (before !== null && page.older === before) {
          throw new Error("Repeated follows page.");
        }
        before = page.older;
      } while (before !== null);
      return entries;
    },
    follow: async (
      target: { channel: string } | { thread: string },
      enable: boolean
    ) =>
      await write(enable ? "/me/inbox/follow" : "/me/inbox/unfollow", target),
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
      { before, limit = 40, ...filters }: ReadOptions,
      signal: AbortSignal
    ) =>
      await call<ThreadsPage>(
        "/threads",
        { signal },
        {
          ...queryFilters(filters),
          limit: String(limit),
          ...(before === undefined ? {} : { before }),
        }
      ),
    thread,
    findReply,
    tasks: async (
      state: string,
      after: string,
      signal: AbortSignal,
      filters: Filters = {}
    ) => {
      // SDK owner is the deployment principal. The workspace owner of a task
      // is the profile that created or converted it, which can differ from the author.
      const { owner, ...rest } = filters;
      const tasks: TasksPage["tasks"] = [];
      let cursor = after;
      do {
        const limit = boardTaskPageSize - tasks.length;
        // Continue through sparse pages using the server's cursor.
        // oxlint-disable-next-line eslint/no-await-in-loop
        const page = await call<TasksPage>(
          "/tasks",
          { signal },
          {
            ...queryFilters(rest),
            state,
            limit: String(limit),
            ...(cursor === "" ? {} : { after: cursor }),
          }
        );
        tasks.push(
          ...page.tasks.filter(
            (entry) => owner === undefined || entry.message.task?.by === owner
          )
        );
        if (page.cursor === cursor || page.tasks.length < limit) {
          return { tasks, cursor: page.cursor };
        }
        ({ cursor } = page);
      } while (tasks.length < boardTaskPageSize);
      return { tasks, cursor };
    },
    createChannel: async (path: string) => await write("/channels", { path }),
    post: async (destination: Destination, input: MessageInput) =>
      await write<{ message: MessageView }>("/messages", {
        ...destination,
        ...input,
      }),
    createTask: async (
      destination: Destination,
      input?: MessageInput,
      fields?: TaskFields
    ) =>
      await write<{ task: MessageView }>("/tasks", {
        ...fields,
        ...destination,
        ...input,
      }),
    schedule: async (
      destination: Destination,
      input: Omit<MessageInput, "id">,
      timing: { at: string; every?: string; times?: number }
    ) =>
      await write("/schedules", {
        ...destination,
        text: input.text,
        attachments: input.attachments,
        noSync: input.noSync,
        labels: input.labels,
        ...timing,
      }),
    personalSchedules: async (
      actor: string,
      all: boolean,
      signal: AbortSignal
    ) => {
      const page = await call<{ schedules: ScheduleView[] }>(
        "/schedules",
        { signal },
        { by: actor, all: String(all) }
      );
      return page.schedules.filter(
        (s) => s.by.actor === actor && (all || s.state === "pending")
      );
    },
    labels: async (id: string, set: Record<string, string>, unset: string[]) =>
      await write(`/messages/${id}/labels`, { set, unset }),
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
      fileUrl?.(id) ??
      workspaceUrl(`${boardApi}/attachments/${encodeURIComponent(id)}`),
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

export type BoardClient = ReturnType<typeof makeBoardClient>;
