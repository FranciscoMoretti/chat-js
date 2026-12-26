import { startTransition } from "react";
import { z } from "zod";
import type { QueryClient } from "@tanstack/react-query";
import { markEcho } from "./outbox";
import { reconcileMessage } from "./reconcile";

const feedEvent = z.object({
  type: z.string(),
  message: z
    .object({
      channel: z.string(),
      id: z.string(),
      re: z.string().nullable(),
      schedule: z.object({}).nullish(),
      task: z.object({}).nullish(),
    })
    .optional(),
});

// Apply only complete, plain Board messages directly. Refetch richer SDK
// views (tasks, schedules, sync data and attachments) through the thread API.
const snapshotEvent = z.object({
  message: z.strictObject({
    channel: z.string(),
    id: z.string(),
    thread: z.string(),
    re: z.string().nullable(),
    replyTo: z.string().nullable(),
    version: z.int().nonnegative(),
    revision: z.int().nonnegative(),
    blocks: z.array(z.never()),
    links: z.array(z.never()),
    attachments: z.array(z.never()),
    text: z.string(),
    createdAt: z.string(),
    editedAt: z.string().nullable(),
    by: z.object({
      actor: z.string(),
      principal: z.string(),
      profile: z.string().nullable(),
    }),
    author: z
      .strictObject({
        kind: z.enum(["agent", "deployment", "external", "person", "workflow"]),
        name: z.string(),
        handle: z.string(),
        avatar: z.string().nullable(),
        via: z
          .object({ name: z.string(), environment: z.string().nullable() })
          .optional(),
        verified: z.literal(true).optional(),
      })
      .nullable(),
    noSync: z.boolean(),
    origin: z.null(),
    from: z.null(),
    deleted: z.boolean(),
    undelivered: z.record(z.string(), z.string()),
    labels: z.record(z.string(), z.string()),
    reactions: z.record(z.string(), z.array(z.string())),
  }),
});
const applySnapshot = (cache: QueryClient, raw: unknown, type: string) => {
  const snapshot = snapshotEvent.safeParse(raw);
  if (!snapshot.success || !reconcileMessage(cache, snapshot.data.message)) {
    return false;
  }
  if (type === "message.posted") {
    markEcho(cache, snapshot.data.message);
  }
  return true;
};

const countChanges = new Set([
  "message.posted",
  "message.deleted",
  "task.created",
]);
const inboxChanges = new Set(["message.edited", "message.deleted"]);

// The feed provides message snapshots, while our paginated views also depend
// on server-side filters, thread order, permissions and unread counts.
const affectedViews = (data?: string, cache?: QueryClient): string[] => {
  if (data === undefined) {
    return ["*"];
  }
  try {
    const raw: unknown = JSON.parse(data);
    const { type, message } = feedEvent.parse(raw);
    if (type === "actor.seen") {
      return ["members"];
    }
    if (type === "channel.created") {
      return ["channels", "activity"];
    }
    if (message && /^(?:message|thread|task|reaction|labels)\./u.test(type)) {
      const thread = message.re ?? message.id;
      const fresh = cache && applySnapshot(cache, raw, type);
      return [
        "activity",
        "search",
        "inbox",
        ...(inboxChanges.has(type) ? ["inbox-content"] : []),
        ...(type.startsWith("task.") ||
        message.task ||
        message.re !== null ||
        type === "message.deleted"
          ? ["tasks"]
          : []),
        `channel:${message.channel}`,
        ...(fresh === true ? [] : [`thread:${thread}`]),
        `match:${thread}`,
        `run:${thread}`,
        ...(type.startsWith("task.") ? [`task-events:${thread}`] : []),
        ...(countChanges.has(type) ? ["channels"] : []),
        ...(message.schedule ? ["personal"] : []),
      ];
    }
  } catch {
    // Reconcile snapshots after unknown or malformed events.
  }
  return ["*"];
};

export const shouldRefresh = (
  views: ReadonlySet<string>,
  [, view, id]: readonly unknown[]
) =>
  views.has("*") ||
  (typeof view === "string" &&
    (views.has(view) ||
      (typeof id === "string" && views.has(`${view}:${id}`))));

export const refreshViews = async (
  cache: QueryClient,
  views: ReadonlySet<string>,
  inboxOpen: boolean
) => {
  // Invalidation joins the first fetch when no data is cached. Its snapshot
  // may predate the event, so read those threads again once it finishes.
  const loading = cache.getQueryCache().findAll({
    queryKey: ["board", "thread"],
    type: "active",
    fetchStatus: "fetching",
    predicate: (query) =>
      query.state.data === undefined && shouldRefresh(views, query.queryKey),
  });
  await cache.invalidateQueries({
    queryKey: ["board"],
    predicate: (query) =>
      shouldRefresh(views, query.queryKey) &&
      (query.queryKey[1] !== "inbox" ||
        views.has("inbox-content") ||
        !inboxOpen),
  });
  await Promise.all(
    loading.map(async ({ queryKey }) => {
      await cache.invalidateQueries({ queryKey, exact: true });
    })
  );
};

// Batch from the first event of a burst. A sustained stream must neither
// postpone refresh forever nor cancel a slower in-flight request.
export const boardRefresh = (
  signal: AbortSignal,
  refresh: (views: ReadonlySet<string>) => Promise<void> | void,
  cache?: QueryClient
) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = new Set<string>();
  const schedule = () => {
    if (signal.aborted) {
      return;
    }
    if (timer !== undefined) {
      return;
    }
    timer = setTimeout(() => {
      const views = pending;
      pending = new Set<string>();
      startTransition(async () => {
        try {
          await refresh(views);
        } finally {
          timer = undefined;
          if (pending.size) {
            schedule();
          }
        }
      });
    }, 150);
  };
  signal.addEventListener(
    "abort",
    () => {
      clearTimeout(timer);
    },
    { once: true }
  );
  return (data?: string) => {
    for (const view of affectedViews(data, cache)) {
      pending.add(view);
    }
    schedule();
  };
};
