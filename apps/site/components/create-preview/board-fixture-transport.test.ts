import { activityPage } from "../../../board/lib/board/client/activity-page";
import { expect, test } from "bun:test";
import { z } from "zod";
import { makeBoardClient } from "@/lib/board/client/transport";
import { createBoardFixtureTransport } from "./board-fixture-transport";
import fixtures from "./board-preview-fixtures.mts";

test("the Board client follows channel cursors until it has the full list", async () => {
  const fixture = createBoardFixtureTransport({
    readOnly: false,
    rejectReplies: false,
  });
  const board = makeBoardClient({
    origin: "https://board-preview.invalid",
    request: async (request) => {
      if (request.method !== "GET") {
        return await fixture.request(request);
      }
      const url = new URL(request.url);
      url.searchParams.set("limit", "1");
      return await fixture.request(url.href, { signal: request.signal });
    },
  });
  const newChannels = [
    "workspace/a-b",
    "workspace/a_b",
    "workspace/caf\u00E9",
    "workspace/cafe\u0301",
  ];
  await Promise.all(
    newChannels.map(async (path) => await board.createChannel(path))
  );
  const channels = await board.channels(new AbortController().signal);
  expect(channels.map(({ path }) => path)).toEqual(
    [...fixtures.channels.map(({ path }) => path), ...newChannels].toSorted()
  );
});

test("a read-only Board fixture rejects direct replies and typing writes", async () => {
  const fixture = createBoardFixtureTransport({
    readOnly: true,
    rejectReplies: false,
  });
  const responses = await Promise.all([
    fixture.request("https://board-preview.invalid/board/messages", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ re: fixtures.thread, text: "Out-of-band write" }),
    }),
    fixture.request(
      `https://board-preview.invalid/board/messages/${fixtures.thread}/typing`,
      { method: "POST" }
    ),
  ]);
  expect(responses.map((response) => response.status)).toEqual([403, 403]);
});

test("the Factory preview handles Board message and task commands", async () => {
  const fixture = createBoardFixtureTransport({
    readOnly: false,
    rejectReplies: false,
  });
  const call = async (path: string, body?: object): Promise<unknown> => {
    const response = await fixture.request(
      `https://board-preview.invalid/board${path}`,
      body === undefined
        ? undefined
        : { method: "POST", body: JSON.stringify(body) }
    );
    expect(response.ok).toBe(true);
    return await response.json();
  };
  const subject = z.object({ id: z.string() });
  const channel = "workspace/docs";
  const { message: root } = z
    .object({ message: subject })
    .parse(await call("/messages", { channel, text: "Original draft" }));
  await call(`/messages/${root.id}/edit`, { text: "Updated draft" });
  await call(`/messages/${root.id}/labels`, { set: { priority: "medium" } });
  expect(await call(`/messages/${root.id}`)).toMatchObject({
    message: { text: "Updated draft", labels: { priority: "medium" } },
  });
  await call(`/messages/${root.id}/delete`, {});
  expect(await call(`/messages/${root.id}`)).toMatchObject({
    message: { deleted: true },
  });

  const { task } = z
    .object({ task: subject })
    .parse(await call("/tasks", { channel, text: "Review examples" }));
  expect(
    await call(`/tasks/${task.id}/block`, {
      reason: "Needs review",
      kind: "needs_input",
    })
  ).toMatchObject({
    task: { task: { state: "blocked", blocked: { reason: "Needs review" } } },
  });
  expect(await call(`/tasks/${task.id}/unblock`, {})).toMatchObject({
    task: { task: { state: "ready" } },
  });
  const { task: dependent } = z.object({ task: subject }).parse(
    await call("/tasks", {
      channel,
      text: "Publish examples",
      needs: [task.id],
    })
  );
  expect(await call(`/messages/${dependent.id}`)).toMatchObject({
    message: {
      task: {
        state: "waiting",
        assignedBy: { actor: fixtures.identity.actor },
        needsBy: { actor: fixtures.identity.actor },
      },
    },
  });
  const { claim } = z
    .object({
      claim: z.object({ epoch: z.number(), token: z.string() }),
    })
    .parse(await call(`/tasks/${task.id}/claim`, {}));
  expect(
    await call(`/tasks/${task.id}/complete`, {
      ...claim,
      result: "Examples reviewed",
    })
  ).toMatchObject({
    task: {
      task: { state: "completed", result: "Examples reviewed" },
      labels: { "board.task": "completed" },
    },
  });
  expect(await call(`/messages/${dependent.id}`)).toMatchObject({
    message: { task: { state: "ready" }, labels: { "board.task": "ready" } },
  });

  const taskPage = z.object({
    tasks: z.array(z.object({ message: subject })),
    cursor: z.string(),
  });
  const first = taskPage.parse(await call("/tasks?state=all&limit=1"));
  const next = taskPage.parse(
    await call(`/tasks?state=all&limit=1&after=${first.cursor}`)
  );
  expect(first.tasks).toHaveLength(1);
  expect(next.tasks).toHaveLength(1);
  expect(next.tasks[0]?.message.id).not.toBe(first.tasks[0]?.message.id);
});

test("relative and recurring schedules share the fixture clock", async () => {
  const fixture = createBoardFixtureTransport({
    readOnly: false,
    rejectReplies: false,
  });
  const response = await fixture.request(
    "https://board-preview.invalid/board/schedules",
    {
      method: "POST",
      body: JSON.stringify({
        channel: "workspace/docs",
        text: "Remind the team",
        in: "1h",
        every: "1d",
        times: 3,
      }),
    }
  );
  expect(response.status).toBe(201);
  expect(await response.json()).toMatchObject({
    schedule: {
      first: new Date(Date.parse(fixtures.time) + 3_600_000).toISOString(),
      every: 86_400_000,
      times: 3,
    },
  });
});

test("activity merges all managed channel cursors and never bypasses a denied read", async () => {
  const paths = Array.from(
    { length: 9 },
    (_, index) => `workspace/ch${String(index)}`
  );
  const transport = makeBoardClient({
    request: async (request) => {
      const params = new URL(request.url).searchParams;
      const channel = params.get("channel") ?? "";
      if (channel === "workspace/") {
        return await Promise.resolve(Response.json({}, { status: 501 }));
      }
      if (channel === "denied") {
        return Response.json(
          { error: { message: "Access denied" } },
          { status: 403 }
        );
      }
      const page = Number(params.get("before") ?? 0);
      const count = channel === paths[8] ? 50 : 1;
      const end = Math.max(0, count - page * 10);
      const threads = Array.from({ length: Math.min(10, end) }, (_, i) => {
        const seq = end - Math.min(10, end) + i;
        return {
          message: {
            ...fixtures.messages[0],
            id: `${channel}-${String(seq)}`,
            channel,
            createdAt: new Date(
              1000 * seq + paths.indexOf(channel)
            ).toISOString(),
          },
          replies: 0,
          last: null,
        };
      });
      return Response.json({
        threads,
        older: end > 10 ? String(page + 1) : null,
        cursor: "end",
      });
    },
  });
  const { signal } = new AbortController();
  const first = await activityPage(
    transport,
    paths,
    {},
    "workspace/",
    null,
    signal
  );
  const second = await activityPage(
    transport,
    paths,
    {},
    "workspace/",
    first.older ?? null,
    signal
  );
  expect(first.threads.at(-1)?.message.id).toBe("workspace/ch8-49");
  expect(first.threads).toHaveLength(40);
  expect(
    new Set([...first.threads, ...second.threads].map((t) => t.message.id)).size
  ).toBe(58);
  expect(second.older).toBeNull();
  expect(
    activityPage(transport, paths, {}, "denied", null, signal)
  ).rejects.toThrow("Access denied");
});

test("Board preview routes destination lookups through the fixture transport", async () => {
  const board = makeBoardClient(
    createBoardFixtureTransport({ readOnly: false, rejectReplies: false })
  );
  const lookup = async (thread: string) => {
    const url = new URL(
      "https://board-preview.invalid/api/workspace/slack-delivery"
    );
    url.searchParams.set("channel", "workspace/docs");
    url.searchParams.set("thread", thread);
    const response = await board.request(new Request(url));
    return z.array(z.string()).parse(await response.json());
  };
  expect(await lookup(fixtures.thread)).toEqual(["#engineering"]);
  expect(await lookup("unmapped")).toEqual([]);
});
