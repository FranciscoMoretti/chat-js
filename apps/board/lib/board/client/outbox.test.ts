import { expect, test } from "bun:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import type { MessageView } from "@vercel/board";
import { makeBoardClient } from "./transport";
import { currentMessage } from "./leases";
import { outboxKey, pendingPosts, sendText } from "./outbox";
import { boardRefresh, shouldRefresh } from "./refresh";

const channel = "team/design";
const root: MessageView = {
  id: "1",
  channel,
  thread: "1",
  re: null,
  replyTo: null,
  version: 1,
  author: null,
  blocks: [],
  revision: 1,
  text: "Review this",
  by: { actor: "team+me", principal: "team", profile: "me" },
  origin: null,
  from: null,
  deleted: false,
  createdAt: "2026-12-01T00:00:00Z",
  editedAt: null,
  noSync: false,
  undelivered: {},
  labels: {},
  reactions: {},
  links: [],
  attachments: [],
};

test("feed, replay and late POST settle one reply without reverting a later edit", async () => {
  const cache = new QueryClient();
  const key = ["board", "thread", root.id];
  const list = ["board", "channel", channel, {}];
  cache.setQueryData(["board", "me"], root.by);
  cache.setQueryData(key, { message: root, replies: [], cursor: "1" });
  // A channel can be newer than an inactive thread. Its aggregate data
  // must survive until Board supplies the next authoritative page.
  const summary = {
    message: root,
    replies: 3,
    last: { ...root, id: "4", re: root.id },
  };
  const page = {
    pages: [{ threads: [summary], older: null }],
    pageParams: [null],
  };
  cache.setQueryData(list, page);
  const wait = Promise.withResolvers<Response>();
  const board = makeBoardClient({ request: async () => await wait.promise });
  const input = { id: "request", text: "Looks good", attachments: [] };
  const sending = sendText(cache, board, { channel, thread: root.id, input });
  const pending = outboxKey(channel, root.id);
  expect(cache.getQueryData(pending)).toHaveLength(1);
  const controller = new AbortController();
  const batch = Promise.withResolvers<ReadonlySet<string>>();
  const apply = boardRefresh(controller.signal, batch.resolve, cache);
  const message = {
    ...root,
    id: "2",
    re: root.id,
    text: input.text,
    version: 2,
  };
  const posted = JSON.stringify({ type: "message.posted", message });
  apply(posted);
  expect(cache.getQueryData(pending)).toMatchObject([{ echoed: true }]);
  const edited = { ...message, text: "Approved", version: 3 };
  apply(JSON.stringify({ type: "message.edited", message: edited }));
  apply(posted);
  wait.resolve(Response.json({ message }));
  await sending;
  expect(cache.getQueryData(key)).toMatchObject({ replies: [edited] });
  expect(cache.getQueryData(pending)).toEqual([]);
  expect(cache.getQueryData(list)).toEqual(page);
  const views = await batch.promise;
  expect(shouldRefresh(views, key)).toBe(false);
  expect(shouldRefresh(views, list)).toBe(true);
  expect(
    shouldRefresh(views, ["board", "channel", channel, { text: "good" }])
  ).toBe(true);
  controller.abort();
  cache.clear();
});

test("a claim expires without another feed event and keeps the server snapshot intact", () => {
  const until = "2026-12-01T00:15:00Z";
  const message: MessageView = {
    ...root,
    task: {
      state: "claimed",
      claim: { actor: root.by.actor, until },
      epoch: 1,
      by: root.by.actor,
      owner: root.by.principal,
      for: null,
      needs: [],
      assignedBy: null,
      needsBy: null,
      blocked: null,
      result: null,
      reason: null,
    },
  };
  expect(currentMessage(message, Date.parse(until) - 1)).toBe(message);
  expect(currentMessage(message, Date.parse(until)).task).toMatchObject({
    state: "ready",
    claim: null,
  });
  expect(message.task?.state).toBe("claimed");
});

test("a replay of an identical post cannot swallow a failed send or change its retry ID", async () => {
  const cache = new QueryClient();
  const controller = new AbortController();
  const apply = boardRefresh(controller.signal, () => {}, cache);
  const message = { ...root, id: "2", re: root.id, text: "hey", version: 2 };
  cache.setQueryData(["board", "me"], root.by);
  cache.setQueryData(["board", "thread", root.id], {
    message: root,
    replies: [message],
    cursor: "2",
  });
  const wait = Promise.withResolvers<Response>();
  const requests: string[] = [];
  const board = makeBoardClient({
    request: async (request) => {
      requests.push(await request.text());
      return requests.length === 1
        ? await wait.promise
        : Response.json({ message: { ...message, id: "3" } });
    },
  });
  const post = {
    channel,
    thread: root.id,
    input: { text: "hey", id: "second", attachments: [] },
  };
  const key = outboxKey(channel, root.id);
  const sending = sendText(cache, board, post);
  apply(JSON.stringify({ type: "message.posted", message }));
  wait.reject(new Error("Offline"));
  await sending;
  expect(cache.getQueryData(key)).toEqual([{ ...post, error: "Offline" }]);
  await sendText(cache, board, post);
  expect(requests).toHaveLength(2);
  expect(requests[0]).toEqual(requests[1]);
  expect(cache.getQueryData(key)).toEqual([]);
  controller.abort();
  cache.clear();
});

test("a failed draft survives leaving the thread past normal cache expiry", async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { gcTime: 1 } } });
  const options = pendingPosts(channel, root.id);
  const observer = new QueryObserver(cache, options);
  const leave = observer.subscribe(() => {});
  const board = makeBoardClient({
    request: async () => await Promise.reject(new Error("Offline")),
  });
  const post = {
    channel,
    thread: root.id,
    input: { id: "lost", text: "keep me", attachments: [] },
  };
  await sendText(cache, board, post);
  leave();
  await Bun.sleep(20);
  expect(new QueryObserver(cache, options).getCurrentResult().data).toEqual([
    { ...post, error: "Offline" },
  ]);
  cache.clear();
});

test("a partial task event invalidates the thread without replacing its cached message", async () => {
  const cache = new QueryClient();
  const key = ["board", "thread", root.id];
  const controller = new AbortController();
  const batch = Promise.withResolvers<ReadonlySet<string>>();
  const apply = boardRefresh(controller.signal, batch.resolve, cache);
  const initial = { message: root, replies: [], cursor: "1" };
  cache.setQueryData(key, initial);
  apply(
    JSON.stringify({
      type: "task.created",
      message: { ...root, version: 2, task: {} },
    })
  );
  expect(cache.getQueryData(key)).toEqual(initial);
  expect(shouldRefresh(await batch.promise, key)).toBe(true);
  controller.abort();
  cache.clear();
});

test("a confirmed post survives refresh failure and retry only reloads the channel", async () => {
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  let writes = 0;
  const board = makeBoardClient({
    request: async () => {
      writes += 1;
      return await Promise.resolve(Response.json({ message: root }));
    },
  });
  let offline = true;
  const channelKey = ["board", "channel", channel];
  cache.setQueryData(channelKey, []);
  const observer = new QueryObserver(cache, {
    queryKey: channelKey,
    staleTime: Infinity,
    queryFn: async () =>
      offline
        ? await Promise.reject(new Error("Offline"))
        : await Promise.resolve([root]),
  });
  const leave = observer.subscribe(() => {});
  const post = {
    channel,
    input: { id: "posted", text: root.text, attachments: [] },
  };
  await sendText(cache, board, post);
  const key = outboxKey(channel);
  const confirmed = { ...post, sent: true, error: "Offline" };
  expect(cache.getQueryData(key)).toEqual([confirmed]);
  offline = false;
  await sendText(cache, board, confirmed);
  expect(writes).toBe(1);
  expect(cache.getQueryData(channelKey)).toEqual([root]);
  expect(cache.getQueryData(key)).toEqual([]);
  leave();
  cache.clear();
});
