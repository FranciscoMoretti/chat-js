import { matchesLabel } from "../../../board/lib/board/client/labels";
import { channelChange } from "../../../board/lib/workspace/channel";
import type { ChannelChange } from "../../../board/lib/workspace/channel";
import type { BoardMember } from "../../../board/lib/workspace/member";
import type {
  Attachment,
  ChannelView,
  Me,
  MessageView,
  ScheduleView,
  TaskView,
  ThreadSummaryView,
} from "@vercel/board";
import { z } from "zod";
import { fixtureThread } from "./board-preview-paths.mts";
import fixtures from "./board-preview-fixtures.mts";

const slackDestinations = (params: URLSearchParams) => {
  const thread = params.get("thread");
  const synced =
    params.get("channel") === "workspace/docs" &&
    (thread === null || thread === fixtureThread);
  return Response.json(synced ? ["#engineering"] : []);
};

const noResult = () =>
  Response.json(
    {
      error: {
        code: "fixture_unavailable",
        message: "This action is unavailable in preview.",
      },
    },
    { status: 501 }
  );

const postInput = z.object({
  channel: z.string().optional(),
  re: z.string().optional(),
  text: z.string().default(""),
  id: z.string().optional(),
  labels: z.record(z.string(), z.string()).default({}),
  noSync: z.boolean().default(false),
  attachments: z.array(z.string()).default([]),
  needs: z.array(z.string()).default([]),
  for: z.string().nullable().default(null),
  in: z.string().optional(),
  at: z.string().optional(),
  every: z.string().optional(),
  until: z.string().optional(),
  times: z.number().int().positive().optional(),
});
type PostInput = z.infer<typeof postInput>;
const reactionInput = z.object({
  emoji: z.string().regex(/^[a-z0-9_+-]+$/u),
  remove: z.boolean().optional(),
});

const parseRequest = async <T>(
  request: Request,
  schema: z.ZodType<T>
): Promise<T> => schema.parse(await request.json());

const postedEvent = (message: MessageView) => ({
  cursor: String(message.version),
  type: "message.posted",
  createdAt: message.createdAt,
  payload: { id: message.id },
  message,
});

type FixtureEvent =
  | ReturnType<typeof postedEvent>
  | {
      cursor: string;
      type: "reaction.added" | "reaction.removed";
      createdAt: string;
      payload: {
        id: string;
        thread: string;
        emoji: string;
        by: MessageView["by"];
        from: null;
      };
      message: MessageView;
    }
  | {
      cursor: string;
      type: "channel.created";
      createdAt: string;
      payload: { channel: string };
    }
  | {
      cursor: string;
      type: string;
      createdAt: string;
      payload: { id: string; thread: string };
      message: MessageView;
    };

const time = Date.parse(fixtures.time);

const authorFor = ({ kind, name, handle, avatar }: Me) => ({
  kind,
  name,
  handle,
  avatar,
});

const actorFor = ({ actor, principal, profile }: Me) => ({
  actor,
  principal,
  profile,
});

const minutesOrSeconds = (value: string | undefined) => {
  const match = /^(?<count>\d+)(?<unit>s|m|h|d)$/u.exec(value ?? "");
  const unit = match?.groups?.unit ?? "m";
  const multiplier = { s: 1, m: 60, h: 3600, d: 86_400 }[unit] ?? 60;
  return Number(match?.groups?.count ?? "1") * multiplier * 1000;
};

const postChannel = (post: PostInput, parent?: MessageView) =>
  parent?.channel ?? post.channel ?? "workspace/docs";

const recordChannelActivity = (
  message: MessageView,
  channel?: ChannelView
): ChannelView => ({
  path: message.channel,
  lastIndex: message.version,
  messages: (channel?.messages ?? 0) + 1,
  threads: (channel?.threads ?? 0) + (message.re === null ? 1 : 0),
});

const resolveAttachments = (
  ids: readonly string[],
  available: ReadonlyMap<string, Attachment>
) => ids.flatMap((id) => available.get(id) ?? []);

const createTask = (by: Me, post: PostInput): TaskView => ({
  state: post.needs.length ? "waiting" : "ready",
  owner: by.principal,
  by: by.actor,
  for: post.for,
  assignedBy: actorFor(by),
  needsBy: post.needs.length ? actorFor(by) : null,
  epoch: 0,
  blocked: null,
  result: null,
  reason: null,
  needs: post.needs,
  claim: null,
});

const missingMessage = () =>
  Response.json(
    { error: { code: "not_found", message: "No such message." } },
    { status: 404 }
  );

const forbidden = (message: string) =>
  Response.json({ error: { code: "forbidden", message } }, { status: 403 });

const messageMutation =
  /^\/messages\/(?<id>\d+)\/(?<action>edit|delete|labels)$/u;
const taskMutation = /^\/tasks\/(?<id>\d+)\/(?<action>[a-z]+)$/u;
const taskInput = z.object({
  epoch: z.number().optional(),
  token: z.string().optional(),
  lease: z.number().positive().default(900),
  for: z.string().nullable().optional(),
  reason: z.string().optional(),
  kind: z.string().optional(),
  result: z.string().optional(),
  needs: z.array(z.string()).optional(),
});

const matchesClaim = (
  task: Readonly<TaskView>,
  input: Readonly<z.infer<typeof taskInput>>,
  token: string | undefined,
  actor: string
): boolean =>
  task.claim?.actor === actor &&
  input.token !== undefined &&
  task.epoch === input.epoch &&
  token === input.token;

interface TaskChanges {
  readonly action: string;
  readonly task: Readonly<TaskView>;
  readonly input: Readonly<z.infer<typeof taskInput>>;
  readonly ready: Readonly<Partial<TaskView>>;
  readonly update: (kind: string, values: Partial<TaskView>) => MessageView;
}

const updateOwnedTask = ({
  action,
  input,
  ready,
  task,
  update,
}: TaskChanges) => {
  switch (action) {
    case "unblock": {
      return task.state === "blocked"
        ? Response.json({ task: update("unblocked", ready) })
        : null;
    }
    case "reopen": {
      return task.state === "failed"
        ? Response.json({ task: update("reopened", ready) })
        : null;
    }
    case "assign": {
      return Response.json({
        task: update("assigned", { for: input.for ?? null }),
      });
    }
    case "needs": {
      return Response.json({
        task: update("needs", { ...ready, needs: input.needs ?? [] }),
      });
    }
    case "cancel": {
      if (!["canceled", "completed"].includes(task.state)) {
        return Response.json({
          task: update("canceled", {
            state: "canceled",
            claim: null,
            reason: input.reason ?? null,
          }),
        });
      }
      return null;
    }
    default: {
      return null;
    }
  }
};

const updateHeldTask = ({
  action,
  input,
  ready,
  update,
  until,
  actor,
}: TaskChanges & { readonly until: string; readonly actor: string }) => {
  switch (action) {
    case "renew": {
      return Response.json({
        task: update("renewed", { claim: { actor, until } }),
        until,
      });
    }
    case "release": {
      return Response.json({ task: update("released", ready) });
    }
    case "complete": {
      return Response.json({
        task: update("completed", {
          state: "completed",
          claim: null,
          result: input.result ?? null,
        }),
      });
    }
    case "fail": {
      return Response.json({
        task: update("failed", {
          state: "failed",
          claim: null,
          reason: input.reason ?? null,
        }),
      });
    }
    default: {
      return null;
    }
  }
};

const matching = (
  query: URLSearchParams,
  message: MessageView,
  root?: MessageView
) => {
  const channel = query.get("channel");
  const text = query.get("text")?.toLowerCase();
  const from = query.get("by") ?? query.get("from");
  return (
    (channel === null ||
      channel === message.channel ||
      (channel.endsWith("/") && message.channel.startsWith(channel))) &&
    (text === undefined || message.text.toLowerCase().includes(text)) &&
    (from === null ||
      message.by.actor === from ||
      message.author?.handle === from) &&
    query
      .getAll("label")
      .every((label) => matchesLabel(label, message.labels, root?.labels))
  );
};

const directory = (extra: readonly BoardMember[]) =>
  Response.json([
    ...fixtures.actors.map(({ id, name, handle }) =>
      handle === "agent"
        ? { actor: id, name: "Agent", handle: "agent", kind: "agent" }
        : { actor: id, name, handle, kind: "person" }
    ),
    ...extra,
  ]);
const fixtureCan = (readOnly: boolean, members: readonly BoardMember[]) => {
  const can: Record<string, ("read" | "post" | "react" | "label")[]> = {
    "workspace/": readOnly ? ["read"] : ["read", "post", "react", "label"],
  };
  for (const agent of members) {
    if (agent.available === true && agent.direct !== undefined) {
      can[agent.direct] = readOnly ? ["read"] : ["read", "post", "react"];
    }
  }
  return can;
};
export const createBoardFixtureTransport = ({
  readOnly,
  rejectReplies,
  historySize = 0,
  searchPageSize,
  additionalMembers = () => [],
}: Readonly<{
  readOnly: boolean;
  rejectReplies: boolean;
  historySize?: number;
  searchPageSize?: number;
  additionalMembers?: () => readonly BoardMember[];
}>) => {
  const identity: Me = readOnly
    ? { ...fixtures.identity, can: { "workspace/": ["read"] } }
    : fixtures.identity;
  const inbox = new Map<string, { unread: number; snoozed: string | null }>([
    [fixtures.decision, { unread: 1, snoozed: null }],
  ]);
  const follows = new Map<string, { channel: string } | { thread: string }>();
  const messages = new Map(
    fixtures.messages.map((message) => [message.id, message])
  );
  const channels = new Map<string, ChannelView>(
    fixtures.channels.map((channel) => [channel.path, channel])
  );
  const attachments = new Map<string, Attachment>(
    [...messages.values()].flatMap((message) =>
      message.attachments.map((file) => [file.id, file])
    )
  );
  const uploaded = new Map<string, Blob>();
  const fileUrls = new Map<string, string>();
  const schedules = new Map<string, ScheduleView>();
  const claimTokens = new Map<string, string>();
  const events: FixtureEvent[] = [...messages.values()].map(postedEvent);
  const subscribers = new Set<ReadableStreamDefaultController<Uint8Array>>();
  const sent = new Map<string, MessageView>();
  let cursor = Math.max(...fixtures.messages.map((message) => message.version));

  const publish = (event: FixtureEvent) => {
    events.push(event);
    const frame = new TextEncoder().encode(
      `id: ${event.cursor}\nevent: board\ndata: ${JSON.stringify(event)}\n\n`
    );
    for (const subscriber of subscribers) {
      subscriber.enqueue(frame);
    }
  };

  const summarize = (message: MessageView): ThreadSummaryView => {
    const replies = [...messages.values()].filter(
      (one) => one.re === message.id && !one.deleted
    );
    return { message, replies: replies.length, last: replies.at(-1) ?? null };
  };

  const advance = () => {
    cursor += 1;
    return String(cursor);
  };

  const updateMessage = (
    current: MessageView,
    type: string,
    update: Partial<MessageView>,
    revise = false
  ) => {
    const nextCursor = advance();
    const message = {
      ...current,
      ...update,
      version: cursor,
      revision: revise ? cursor : current.revision,
    };
    messages.set(message.id, message);
    publish({
      cursor: nextCursor,
      type,
      createdAt: fixtures.time,
      payload: { id: message.id, thread: message.thread },
      message,
    });
    return message;
  };

  const writeMessage = (post: PostInput, by: Me, task?: TaskView) => {
    const previous = sent.get(post.id ?? "");
    if (previous) {
      return previous;
    }
    const parent = messages.get(post.re ?? "");
    const id = advance();
    const channel = postChannel(post, parent);
    const message: MessageView = {
      id,
      channel,
      text: post.text,
      re: parent?.re ?? parent?.id ?? null,
      replyTo: parent?.re === null ? null : (parent?.id ?? null),
      thread: parent?.thread ?? crypto.randomUUID(),
      labels: task ? { ...post.labels, "board.task": task.state } : post.labels,
      reactions: {},
      by: actorFor(by),
      noSync: post.noSync,
      origin: null,
      from: null,
      createdAt: new Date(Date.parse(fixtures.time) + cursor).toISOString(),
      editedAt: null,
      deleted: false,
      undelivered: {},
      attachments: resolveAttachments(post.attachments, attachments),
      links: [],
      version: cursor,
      revision: cursor,
      author: authorFor(by),
      blocks: [],
      ...(task ? { task } : {}),
    };
    if (post.id !== undefined) {
      sent.set(post.id, message);
    }
    messages.set(id, message);
    channels.set(
      channel,
      recordChannelActivity(message, channels.get(channel))
    );
    publish(postedEvent(message));
    return message;
  };

  for (let n = 1; n <= historySize; n += 1) {
    writeMessage(postInput.parse({ text: `Channel update ${n}` }), identity);
  }

  const readEvents = (request: Request, params: URLSearchParams) => {
    if (request.headers.get("accept") !== "text/event-stream") {
      const after = Number(params.get("after") ?? 0);
      return Response.json({
        cursor: String(cursor),
        events: events.filter(
          (event) =>
            Number(event.cursor) > after &&
            (!params.has("re") ||
              ("message" in event && event.message.id === params.get("re")))
        ),
      });
    }
    let subscriber: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        subscriber = controller;
        subscribers.add(controller);
      },
      cancel() {
        subscribers.delete(subscriber);
      },
    });
    return new Response(body, {
      headers: { "content-type": "text/event-stream" },
    });
  };

  const readAttachment = async (id: string, signal: AbortSignal) => {
    const file = uploaded.get(id);
    if (file) {
      return new Response(file);
    }
    const path = fixtures.assets[id];
    if (path === undefined) {
      return noResult();
    }
    return await fetch(new URL(path, location.origin), { signal });
  };

  const preferences = new Map<string, ChannelChange>();
  const listChannels = (params: URLSearchParams) => {
    const prefix = params.get("prefix") ?? "";
    const after = params.get("after") ?? "";
    const limit = Number(params.get("limit") ?? 100);
    const visible = [...channels.values()]
      .filter(({ path }) => path.startsWith(prefix) && path > after)
      .toSorted((a, b) => {
        if (a.path === b.path) {
          return 0;
        }
        return a.path < b.path ? -1 : 1;
      });
    const page = visible.slice(0, limit);
    return {
      channels: page.map((item) => {
        const direct = additionalMembers().find(
          (agent) => agent.direct === item.path
        );
        return {
          ...item,
          canManage: direct === undefined,
          position: "normal",
          ...preferences.get(item.path),
          ...(direct && {
            details: { name: direct.name, topic: "Private conversation" },
          }),
        };
      }),
      cursor: String(cursor),
      next: visible.length > page.length ? (page.at(-1)?.path ?? null) : null,
    };
  };

  const listTasks = (
    roots: readonly MessageView[],
    params: URLSearchParams
  ) => {
    const state = params.get("state") ?? "open";
    const after = Number(params.get("after") ?? 0);
    const limit = Number(params.get("limit") ?? 100);
    const open = new Set(["ready", "waiting", "blocked", "claimed"]);
    const tasks = roots
      .filter((message) => {
        const current = message.task?.state;
        return (
          current !== undefined &&
          (!params.has("owner") || params.get("owner") === message.task?.by) &&
          (!params.has("for") || params.get("for") === message.task?.for) &&
          Number(message.id) > after &&
          matching(params, message) &&
          (state === "all" ||
            state === current ||
            (state === "open" && open.has(current)))
        );
      })
      .slice(0, limit)
      .map(summarize);
    return { tasks, cursor: tasks.at(-1)?.message.id ?? String(after) };
  };

  const listThreads = (
    roots: readonly MessageView[],
    all: readonly MessageView[],
    params: URLSearchParams
  ) => {
    const threads = roots
      .map(summarize)
      .filter(({ message }) =>
        all.some(
          (one) =>
            (one.id === message.id || one.re === message.id) &&
            matching(params, one, message)
        )
      )
      // The SDK pages by the most recent post in each thread, including replies.
      .toSorted(
        (a, b) =>
          Date.parse((b.last ?? b.message).createdAt) -
          Date.parse((a.last ?? a.message).createdAt)
      );
    const before = params.get("before");
    const start = threads.findIndex(({ message }) => message.id === before) + 1;
    const limit = Number(params.get("limit") ?? 50);
    const pageSize = params.has("text") ? (searchPageSize ?? limit) : limit;
    const page = threads.slice(start, start + pageSize);
    return {
      threads: page.toReversed(),
      cursor: String(cursor),
      older:
        start + page.length < threads.length
          ? (page.at(-1)?.message.id ?? null)
          : null,
    };
  };

  const readInbox = (all: MessageView[], params: URLSearchParams) => {
    const entries = [...inbox].flatMap(([id, state]) => {
      const first = messages.get(id);
      if (!first || first.deleted) {
        return [];
      }
      if (state.snoozed !== null && Date.parse(state.snoozed) <= Date.now()) {
        state.snoozed = null;
      }
      const last =
        all.findLast((message) => message.re === id && !message.deleted) ??
        first;
      return [
        {
          first,
          last,
          thread: first.re ?? id,
          reader: identity.actor,
          message: first.re === null ? null : id,
          ...state,
          reasons: ["thread"],
          unreadTask: null,
          at: last.createdAt,
          version: last.version,
        },
      ];
    });
    return Response.json({
      items: entries.filter(
        (item) =>
          (item.snoozed !== null) === params.has("snoozed") &&
          (!params.has("unread") || item.unread > 0) &&
          (!params.has("read") || !item.unread)
      ),
      older: null,
      cursor: String(cursor),
      unread: entries.filter((item) => item.snoozed === null && item.unread > 0)
        .length,
    });
  };

  const read = async (
    request: Request,
    key: string,
    params: URLSearchParams
  ): Promise<Response> => {
    if (key.startsWith("/attachments/")) {
      return await readAttachment(
        key.slice("/attachments/".length),
        request.signal
      );
    }
    const all = [...messages.values()];
    const roots = all.filter(({ re, deleted }) => re === null && !deleted);
    const thread = key.slice("/messages/".length);
    const root = key.startsWith("/messages/")
      ? messages.get(thread)
      : undefined;
    if (root) {
      return Response.json({
        message: root,
        replies: all.filter(({ re }) => re === thread),
        cursor: String(cursor),
      });
    }
    switch (key) {
      case "/": {
        return Response.json(fixtures.discovery);
      }
      case "/me/inbox": {
        return readInbox(all, params);
      }
      case "/me/inbox/follows": {
        return Response.json({ follows: [...follows.values()], older: null });
      }
      case "/me": {
        const can = fixtureCan(readOnly, additionalMembers());
        return Response.json({ ...identity, can });
      }
      case "/members": {
        return directory(additionalMembers());
      }
      case "/actors": {
        return Response.json({ actors: fixtures.actors });
      }
      case "/channels": {
        return Response.json(listChannels(params));
      }
      case "/events": {
        return readEvents(request, params);
      }
      case "/messages": {
        return Response.json({
          messages: all.filter((one) =>
            matching(params, one, messages.get(one.re ?? ""))
          ),
          cursor: String(cursor),
        });
      }
      case "/threads": {
        return Response.json(listThreads(roots, all, params));
      }
      case "/tasks": {
        return Response.json(listTasks(roots, params));
      }
      case "/schedules": {
        return Response.json({ schedules: [...schedules.values()] });
      }
      case "/schemas": {
        return Response.json({ schemas: [] });
      }
      case "/grants": {
        return Response.json({ grants: [] });
      }
      case "/watchers": {
        return Response.json({ watchers: [] });
      }
      default: {
        return noResult();
      }
    }
  };

  const schedule = (post: PostInput, by: Me) => {
    const id = `s${advance()}`;
    const requested = Date.parse(post.at ?? "");
    const first = new Date(
      Number.isFinite(requested) ? requested : time + minutesOrSeconds(post.in)
    ).toISOString();
    const parent = messages.get(post.re ?? "");
    const value: ScheduleView = {
      id,
      channel: postChannel(post, parent),
      re: post.re ?? null,
      text: post.text,
      labels: post.labels,
      noSync: post.noSync,
      attachments: resolveAttachments(post.attachments, attachments),
      first,
      every: post.every === undefined ? null : minutesOrSeconds(post.every),
      until: post.until ?? null,
      times: post.times ?? null,
      sent: 0,
      next: first,
      last: null,
      state: "pending",
      canceled: null,
      by: actorFor(by),
      author: authorFor(by),
      createdAt: fixtures.time,
    };
    schedules.set(id, value);
    return Response.json({ schedule: value }, { status: 201 });
  };

  const writeReaction = async (request: Request, reactionId: string) => {
    const { emoji, remove = false } = await parseRequest(
      request,
      reactionInput
    );
    const by = identity;
    const current = messages.get(reactionId);
    if (!current || current.deleted) {
      return missingMessage();
    }
    const actors = new Set(
      Object.hasOwn(current.reactions, emoji) ? current.reactions[emoji] : []
    );
    if (remove) {
      actors.delete(by.actor);
    } else {
      actors.add(by.actor);
    }
    const entries = Object.entries(current.reactions).filter(
      ([name]) => name !== emoji
    );
    if (actors.size) {
      entries.push([emoji, [...actors]]);
    }
    const eventCursor = advance();
    const message = {
      ...current,
      reactions: Object.fromEntries(entries),
      version: cursor,
    };
    messages.set(reactionId, message);
    publish({
      cursor: eventCursor,
      type: remove ? "reaction.removed" : "reaction.added",
      createdAt: fixtures.time,
      payload: {
        id: reactionId,
        thread: current.thread,
        emoji,
        by: actorFor(by),
        from: null,
      },
      message,
    });
    return Response.json({ ok: true });
  };

  const changeMessage = async (
    request: Request,
    id: string,
    action: string
  ) => {
    const labelsInput =
      action === "labels"
        ? await parseRequest(
            request,
            z.object({
              set: z.record(z.string(), z.string()).default({}),
              unset: z.array(z.string()).default([]),
            })
          )
        : null;
    const editInput =
      action === "edit"
        ? await parseRequest(request, z.object({ text: z.string() }))
        : null;
    const message = messages.get(id);
    if (!message || message.deleted) {
      return missingMessage();
    }
    if (action !== "labels" && message.by.actor !== identity.actor) {
      return forbidden("Only the author can change this message.");
    }
    if (labelsInput !== null) {
      const { set, unset } = labelsInput;
      if (
        [...Object.keys(set), ...unset].some((key) => key.startsWith("board."))
      ) {
        return forbidden("Only Board can change its reserved labels.");
      }
      const labels = Object.fromEntries(
        Object.entries({ ...message.labels, ...set }).filter(
          ([key]) => !unset.includes(key)
        )
      );
      updateMessage(message, "message.labeled", { labels });
    } else if (editInput === null) {
      updateMessage(message, "message.deleted", { deleted: true }, true);
    } else {
      updateMessage(
        message,
        "message.edited",
        { text: editInput.text, editedAt: fixtures.time },
        true
      );
    }
    return Response.json({ ok: true });
  };

  const taskReadyState = (needs: readonly string[]): "ready" | "waiting" =>
    needs.every((id) => messages.get(id)?.task?.state === "completed")
      ? "ready"
      : "waiting";

  const readyDependents = (id: string) => {
    for (const dependent of messages.values()) {
      const { task } = dependent;
      if (
        !dependent.deleted &&
        task?.state === "waiting" &&
        task.needs.includes(id) &&
        taskReadyState(task.needs) === "ready"
      ) {
        updateMessage(dependent, "task.ready", {
          task: { ...task, state: "ready" },
          labels: { ...dependent.labels, "board.task": "ready" },
        });
      }
    }
  };

  const claimTask = (
    id: string,
    {
      task,
      owns,
      input,
      until,
      update,
    }: Omit<TaskChanges, "action" | "ready"> & {
      readonly owns: boolean;
      readonly until: string;
    }
  ) => {
    if (
      task.state !== "ready" ||
      (task.for !== null && (!owns || task.for !== identity.actor))
    ) {
      return Response.json(
        {
          error: {
            code: "task_unavailable",
            message: "This task isn’t ready to claim.",
          },
        },
        { status: 409 }
      );
    }
    const epoch = task.epoch + 1;
    const token = input.token ?? crypto.randomUUID();
    claimTokens.set(id, token);
    return Response.json({
      task: update("claimed", {
        state: "claimed",
        epoch,
        claim: { actor: identity.actor, until },
      }),
      claim: { epoch, token, until },
    });
  };

  const changeTask = async (request: Request, id: string, action: string) => {
    const input = await parseRequest(request, taskInput);
    const message = messages.get(id);
    const task = message?.task;
    if (!message || !task || message.deleted) {
      return missingMessage();
    }
    const until = new Date(time + input.lease * 1000).toISOString();
    const update = (kind: string, values: Partial<TaskView>) => {
      const next = { ...task, ...values };
      if (kind === "assigned") {
        next.assignedBy = actorFor(identity);
      }
      if (kind === "needs") {
        next.needsBy = next.needs.length ? actorFor(identity) : null;
      }
      if (next.claim === null) {
        claimTokens.delete(id);
      }
      const updated = updateMessage(message, `task.${kind}`, {
        task: next,
        labels: { ...message.labels, "board.task": next.state },
      });
      if (kind === "completed") {
        readyDependents(id);
      }
      return updated;
    };
    const owns =
      task.owner === identity.principal &&
      (identity.profile === null || task.by === identity.actor);
    if (action === "claim") {
      return claimTask(id, { task, owns, input, until, update });
    }
    const held = matchesClaim(task, input, claimTokens.get(id), identity.actor);
    const ready = {
      state: taskReadyState(input.needs ?? task.needs),
      claim: null,
      blocked: null,
      reason: null,
    } satisfies Partial<TaskView>;
    if (
      action === "block" &&
      (held || (owns && ["ready", "waiting"].includes(task.state)))
    ) {
      return Response.json({
        task: update("blocked", {
          state: "blocked",
          claim: null,
          blocked: { kind: input.kind ?? null, reason: input.reason ?? "" },
        }),
      });
    }
    const options = { action, task, input, ready, update };
    const changed = owns ? updateOwnedTask(options) : null;
    const claimed =
      held && changed === null
        ? updateHeldTask({ ...options, until, actor: identity.actor })
        : null;
    return (
      changed ??
      claimed ??
      Response.json(
        {
          error: {
            code: "claim_lost",
            message: "This task can’t make that change.",
          },
        },
        { status: 409 }
      )
    );
  };

  const postToBoard = async (request: Request, key: "/tasks" | "/messages") => {
    const by = identity;
    const post = await parseRequest(request, postInput);
    if (key === "/messages" && post.re !== undefined && rejectReplies) {
      return Response.json(
        {
          error: {
            code: "unavailable",
            message: "The Board could not save this reply.",
          },
        },
        { status: 503 }
      );
    }
    if (key === "/tasks") {
      const task = {
        ...createTask(by, post),
        state: taskReadyState(post.needs),
      };
      const root = post.re === undefined ? undefined : messages.get(post.re);
      const message = root
        ? updateMessage(root, "task.created", {
            task,
            labels: { ...root.labels, "board.task": task.state },
          })
        : writeMessage(post, by, task);
      return Response.json({ task: message }, { status: 201 });
    }
    const retry = post.id !== undefined && sent.has(post.id);
    const message = writeMessage(post, by);
    const direct = additionalMembers().find(
      (agent) => agent.available === true && agent.direct === message.channel
    );
    if (!retry && direct !== undefined) {
      writeMessage(
        postInput.parse({
          re: message.re ?? message.id,
          text: `Thanks, I can help with that.`,
          noSync: true,
        }),
        {
          ...by,
          actor: direct.actor,
          principal: direct.actor,
          profile: null,
          handle: direct.handle,
          name: direct.name,
        }
      );
    }
    if (!retry && message.re === fixtures.decision) {
      writeMessage(
        {
          ...post,
          id: undefined,
          attachments: [],
          text: "Got it. I’ll use your decision to update the task.",
        },
        {
          ...by,
          actor: "board:client:agent",
          principal: "board:client:agent",
          profile: null,
          handle: "agent",
          name: "Agent",
        }
      );
    }
    return Response.json({ message }, { status: 201 });
  };

  const changeInbox = async (request: Request, key: string) => {
    if (key === "/me/inbox/follow" || key === "/me/inbox/unfollow") {
      const target = await parseRequest(
        request,
        z.union([
          z.object({ channel: z.string() }),
          z.object({ thread: z.string() }),
        ])
      );
      if (key.endsWith("/follow")) {
        follows.set(JSON.stringify(target), target);
      } else {
        follows.delete(JSON.stringify(target));
      }
      return Response.json({});
    }
    {
      const change = await parseRequest(
        request,
        z.object({
          id: z.string(),
          unread: z.boolean().optional(),
          until: z.string().nullable().optional(),
        })
      );
      const state = inbox.get(change.id) ?? { unread: 1, snoozed: null };
      if (change.unread !== undefined) {
        state.unread = Number(change.unread);
      }
      if (change.until !== undefined) {
        state.snoozed = change.until;
      }
      if (key.endsWith("/remove")) {
        inbox.delete(change.id);
      } else {
        inbox.set(change.id, state);
      }
      return Response.json({});
    }
  };
  const write = async (request: Request, key: string): Promise<Response> => {
    const by = identity;
    if (key === "/channel-settings") {
      const change = channelChange.parse(await request.json());
      const previous = preferences.get(change.path);
      preferences.set(change.path, {
        ...previous,
        ...change,
        details: change.details
          ? { name: "", topic: "", ...previous?.details, ...change.details }
          : previous?.details,
      });
      return Response.json({ saved: true });
    }
    if (key.startsWith("/me/inbox")) {
      return await changeInbox(request, key);
    }
    if (key.endsWith("/typing")) {
      return Response.json({ targets: [] });
    }
    if (key === "/channels") {
      const { path } = await parseRequest(
        request,
        z.object({ path: z.string() })
      );
      const existing = channels.get(path);
      if (existing) {
        return Response.json({ channel: existing, created: false });
      }
      const channel = { path, lastIndex: 0, messages: 0, threads: 0 };
      channels.set(path, channel);
      publish({
        cursor: advance(),
        type: "channel.created",
        createdAt: fixtures.time,
        payload: { channel: path },
      });
      return Response.json({ channel, created: true }, { status: 201 });
    }
    if (key === "/attachments") {
      const data = await request.blob();
      const id = crypto.randomUUID();
      const name = decodeURIComponent(
        request.headers.get("x-board-filename") ?? "attachment"
      );
      const attachment = { id, name, type: data.type, size: data.size };
      attachments.set(id, attachment);
      uploaded.set(id, data);
      return Response.json({ attachment }, { status: 201 });
    }
    if (key === "/schedules") {
      return schedule(await parseRequest(request, postInput), by);
    }
    const cancel = /^\/schedules\/(?<id>s\d+)\/cancel$/u.exec(key)?.groups?.id;
    const scheduled = schedules.get(cancel ?? "");
    if (scheduled) {
      schedules.set(scheduled.id, {
        ...scheduled,
        state: "canceled",
        next: null,
        canceled: { by: actorFor(by), reason: "canceled" },
      });
      return Response.json({ ok: true });
    }
    if (key === "/tasks" || key === "/messages") {
      return await postToBoard(request, key);
    }
    return noResult();
  };

  const request = async (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    const incoming = new Request(input, init);
    const url = new URL(incoming.url);
    const key =
      url.pathname.replace(/^\/(?:api\/workspace\/board|board)(?=\/|$)/u, "") ||
      "/";
    try {
      if (incoming.method === "GET") {
        if (url.pathname === "/api/workspace/slack-delivery") {
          return slackDestinations(url.searchParams);
        }
        return await read(incoming, key, url.searchParams);
      }
      if (readOnly) {
        return forbidden("This profile can only read.");
      }
      const reactionId = /^\/messages\/(?<id>\d+)\/reactions$/u.exec(key)
        ?.groups?.id;
      if (reactionId !== undefined && incoming.method === "POST") {
        return await writeReaction(incoming, reactionId);
      }
      const messageChange = messageMutation.exec(key)?.groups;
      if (
        messageChange?.id !== undefined &&
        messageChange.action !== undefined
      ) {
        return await changeMessage(
          incoming,
          messageChange.id,
          messageChange.action
        );
      }
      const taskChange = taskMutation.exec(key)?.groups;
      if (taskChange?.id !== undefined && taskChange.action !== undefined) {
        return await changeTask(incoming, taskChange.id, taskChange.action);
      }
      return await write(incoming, key);
    } catch {
      return Response.json(
        {
          error: {
            code: "bad_fixture_input",
            message: "The preview could not complete this action.",
          },
        },
        { status: 400 }
      );
    }
  };
  return {
    request,
    sampleThread: (text: string) => {
      const author = fixtures.actors.find(({ handle }) => handle === "ada");
      if (!author) {
        throw new Error("Missing Board sample author");
      }
      return writeMessage(postInput.parse({ id: `sample:${text}`, text }), {
        ...identity,
        ...author,
        actor: author.id,
        principal: author.id,
      }).id;
    },
    fileUrl: (id: string) => {
      const blob = uploaded.get(id);
      if (!blob) {
        return fixtures.assets[id];
      }
      const previous = fileUrls.get(id);
      if (previous !== undefined) {
        return previous;
      }
      const url = URL.createObjectURL(blob);
      fileUrls.set(id, url);
      return url;
    },
    dispose: () => {
      for (const url of fileUrls.values()) {
        URL.revokeObjectURL(url);
      }
      fileUrls.clear();
    },
  };
};
