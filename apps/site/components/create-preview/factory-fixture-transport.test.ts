import { expect, test } from "bun:test";
import { z } from "zod";
import { makeBoardClient } from "@/components/factory-board/board-client";
import { createFactoryFixtureTransport } from "./factory-fixture-transport";
import fixtures from "./factory-preview-fixtures.mts";

test("the Board client follows channel cursors until it has the full list", async () => {
  const fixture = createFactoryFixtureTransport({
    readOnly: false,
    rejectReplies: false,
  });
  const board = makeBoardClient({
    origin: "https://factory-preview.invalid",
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
    "project-factory/a-b",
    "project-factory/a_b",
    "project-factory/caf\u00E9",
    "project-factory/cafe\u0301",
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
  const fixture = createFactoryFixtureTransport({
    readOnly: true,
    rejectReplies: false,
  });
  const responses = await Promise.all([
    fixture.request("https://factory-preview.invalid/board/messages", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ re: fixtures.thread, text: "Out-of-band write" }),
    }),
    fixture.request(
      `https://factory-preview.invalid/board/messages/${fixtures.thread}/typing`,
      { method: "POST" }
    ),
  ]);
  expect(responses.map((response) => response.status)).toEqual([403, 403]);
});

test("the Factory preview handles Board message and task commands", async () => {
  const fixture = createFactoryFixtureTransport({
    readOnly: false,
    rejectReplies: false,
  });
  const call = async (path: string, body?: object): Promise<unknown> => {
    const response = await fixture.request(
      `https://factory-preview.invalid/board${path}`,
      body === undefined
        ? undefined
        : { method: "POST", body: JSON.stringify(body) }
    );
    expect(response.ok).toBe(true);
    return await response.json();
  };
  const subject = z.object({ id: z.string() });
  const channel = "project-factory/docs";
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
    message: { task: { state: "waiting" } },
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
  const fixture = createFactoryFixtureTransport({
    readOnly: false,
    rejectReplies: false,
  });
  const response = await fixture.request(
    "https://factory-preview.invalid/board/schedules",
    {
      method: "POST",
      body: JSON.stringify({
        channel: "project-factory/docs",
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
