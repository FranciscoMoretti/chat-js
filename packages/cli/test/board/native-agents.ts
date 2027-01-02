import { chromium, expect } from "playwright/test";
import type { Browser, Page, Request } from "playwright/test";
import postgres from "postgres";
import { z } from "zod";
import { model, title } from "./model";
import { withBoard } from "./runtime";
import type { InstalledBoard } from "./runtime";
import { verifyBoardNavigation } from "../../../../apps/site/tests/board-journey.mts";

const selfHosted = process.argv.includes("--postgres");
const installExisting = process.argv.includes("--install-existing");
const dmOnly = process.argv.includes("--dm-only");
const inFlight = new Set<string>();
const releaseBoth = Promise.withResolvers<boolean>();
const starts = new Map<string, number>();
const unexpectedTurns: string[] = [];
let tasksReleased = false;
const interrupted = Promise.withResolvers<boolean>();
const releaseInterrupted = Promise.withResolvers<boolean>();
let interruptedCalls = 0;
const sharedPrompts: string[] = [];
const gateway = model({
  intercept: async (body) => {
    if (!tasksReleased && body.includes("Native waiting follow-up")) {
      unexpectedTurns.push("waiting task reply");
    }
    if (
      body.includes("Native worker interruption") &&
      !body.includes("Completed native task")
    ) {
      interruptedCalls += 1;
      if (interruptedCalls === 1) {
        interrupted.resolve(true);
        await releaseInterrupted.promise;
      }
    }
    const marker = /Native independent (?<marker>one|two)/u.exec(body)?.groups
      ?.marker;
    if (marker !== undefined && !body.includes("Completed native task")) {
      const role =
        marker === "one" ? "You are Developer." : "You are Accountant.";
      if (
        !body.includes(role) ||
        body.includes("Private configuration sentinel")
      ) {
        unexpectedTurns.push(marker);
        return null;
      }
      inFlight.add(marker);
      starts.set(marker, (starts.get(marker) ?? 0) + 1);
      await releaseBoth.promise;
    }
    return null;
  },
  script: (body, tools) => {
    if (body.includes("Grant probe")) {
      sharedPrompts.push(body);
    }
    if (body.includes("Native idle without settlement")) {
      return "Leaving task open";
    }
    const completion = tools.find((tool) =>
      tool.name.endsWith("complete_task")
    );
    if (completion && !body.includes("Completed native task")) {
      return {
        name: completion.name,
        input: { result: "Completed native task" },
      };
    }
    if (body.includes("Native takeover request")) {
      return "Native takeover answer";
    }
    if (body.includes("Native assigned task follow-up")) {
      return "Native assigned followup answer";
    }
    return "Native agent answer";
  },
});

const channelRoute = (target: URL) =>
  target.pathname === "/api/workspace/board/channels";
const messageRoute = (target: URL) =>
  target.pathname === "/api/workspace/board/messages";
// Only the Playwright API request client needs the Bun HTTP workaround.
const apiEncoding = { "Accept-Encoding": "identity" };

// Managed Board exposes named task assignees without granting a private DM.
const verifyTaskSidebar = async (
  page: Page,
  headers: Record<string, string>
) => {
  const members = "**/api/workspace/board/members*";
  const response = await page.request.get(
    "/api/workspace/board/members?workspace=legacy",
    { headers }
  );
  const entries = z
    .array(z.looseObject({ direct: z.string().optional() }))
    .parse(await response.json());
  const json = entries.map((entry) => ({ ...entry, direct: undefined }));
  await page.route(members, async (route) => {
    await route.fulfill({ json });
  });
  try {
    await page.goto("/board?workspace=legacy");
    const sidebar = page.getByRole("group", { name: "Agents", exact: true });
    const developer = sidebar.getByRole("button", {
      name: "Developer",
      exact: true,
    });
    await expect(developer).toHaveAttribute(
      "title",
      "View tasks for Developer"
    );
    await capture(page, "native-task-sidebar");
    await developer.click();
    await expect(page).toHaveURL(/tasks/u);
    await expect(
      page.getByText("Private direct message", { exact: true })
    ).toHaveCount(0);
  } finally {
    await page.unroute(members);
    await page.goto("/settings?workspace=legacy");
  }
};
const verifyDirectMessages = async (
  page: Page,
  browser: Browser,
  url: string,
  env: NodeJS.ProcessEnv
) => {
  const headers = { ...apiEncoding, origin: url, "x-chatjs-board": "1" };
  await page.goto("about:blank");
  const sidebar = page.getByRole("group", { name: "Agents", exact: true });
  const developer = sidebar.getByRole("button", {
    name: "Developer",
    exact: true,
  });
  await verifyBoardNavigation(page, async () => {
    await page.goto("/board?workspace=legacy");
    await expect(developer).toBeVisible({ timeout: 30_000 });
  });
  const memberSchema = z.array(
    z.object({ name: z.string(), direct: z.string().optional() })
  );
  const directory = await page.request.get("/api/workspace/board/members", {
    headers,
  });
  const members = memberSchema.parse(await directory.json());
  const channel = z
    .string()
    .parse(members.find(({ name }) => name === "Developer")?.direct);
  const accountant = sidebar.getByRole("button", {
    name: "Accountant",
    exact: true,
  });
  const composer = page.getByTestId("channel-composer");
  const developerCreation = (request: Request) =>
    channelRoute(new URL(request.url())) &&
    request.method() === "POST" &&
    request.postData()?.includes(JSON.stringify(channel)) === true;
  const releaseCreation = Promise.withResolvers<boolean>();
  await page.route(channelRoute, async (route) => {
    if (developerCreation(route.request())) {
      await releaseCreation.promise;
    }
    await route.continue();
  });
  try {
    const creating = page.waitForRequest(developerCreation);
    await developer.click();
    await creating;
    await accountant.click();
    await expect(composer.getByRole("textbox")).toHaveAttribute(
      "placeholder",
      "Message Accountant…"
    );
    const completed = page.waitForResponse((response) =>
      developerCreation(response.request())
    );
    const refreshed = page.waitForResponse(
      (response) =>
        channelRoute(new URL(response.url())) &&
        response.request().method() === "GET"
    );
    releaseCreation.resolve(true);
    const response = await completed;
    expect(response.ok()).toBe(true);
    await refreshed;
    await expect(composer.getByRole("textbox")).toHaveAttribute(
      "placeholder",
      "Message Accountant…"
    );
  } finally {
    releaseCreation.resolve(true);
    await page.unroute(channelRoute);
  }
  const delayedText = "Native private navigation";
  const delayedPost = (request: Request) =>
    messageRoute(new URL(request.url())) &&
    request.method() === "POST" &&
    request.postData()?.includes(delayedText) === true;
  const releasePost = Promise.withResolvers<boolean>();
  await page.route(messageRoute, async (route) => {
    if (delayedPost(route.request())) {
      await releasePost.promise;
    }
    await route.continue();
  });
  try {
    await composer.getByRole("textbox").fill(delayedText);
    const sending = page.waitForRequest(delayedPost);
    await composer.getByRole("button", { name: "Send", exact: true }).click();
    await sending;
    await developer.click();
    await expect(composer.getByRole("textbox")).toHaveAttribute(
      "placeholder",
      "Message Developer…"
    );
    const completed = page.waitForResponse((response) =>
      delayedPost(response.request())
    );
    const refreshed = page.waitForResponse(
      (response) =>
        channelRoute(new URL(response.url())) &&
        response.request().method() === "GET"
    );
    releasePost.resolve(true);
    const response = await completed;
    expect(response.ok()).toBe(true);
    await refreshed;
    await expect(composer.getByRole("textbox")).toHaveAttribute(
      "placeholder",
      "Message Developer…"
    );
    await capture(page, "native-stale-direct-navigation");
  } finally {
    releasePost.resolve(true);
    await page.unroute(messageRoute);
  }
  await accountant.click();
  await expect(
    page
      .getByRole("region", { name: "Thread", exact: true })
      .getByText(delayedText, { exact: true })
  ).toBeVisible();
  await developer.click();
  await expect(composer.getByRole("textbox")).toHaveAttribute(
    "placeholder",
    "Message Developer…"
  );
  await expect(composer.getByRole("textbox")).toBeEditable();
  const sent = await page.request.post("/api/workspace/board/messages", {
    headers,
    data: {
      channel,
      text: "Native private message",
      id: "private-thread-key",
      path: 123,
      noSync: false,
    },
  });
  expect(sent.status(), await sent.text()).toBe(201);
  const { id, noSync } = z
    .object({ message: z.object({ id: z.string(), noSync: z.boolean() }) })
    .parse(await sent.json()).message;
  expect(noSync).toBe(true);
  const file = await page.request.post("/api/workspace/board/messages", {
    headers,
    data: { re: id, text: "Private file", attachments: ["attachment-id"] },
  });
  expect(file.status()).toBe(400);
  expect(await file.text()).toContain("Direct messages support text only.");
  const aliased = await page.request.post("/api/workspace/board/messages", {
    headers,
    data: { re: "private-thread-key", text: "Invalid thread reference" },
  });
  expect(aliased.status()).toBe(400);
  const attempts = await Promise.all(
    [{ channel, text: "Private task" }, { re: id }].map(
      async (data) =>
        await page.request.post("/api/workspace/board/tasks", { headers, data })
    )
  );
  for (const denied of attempts) {
    expect(denied.ok()).toBe(false);
  }
  const schedule = await page.request.post("/api/workspace/board/schedules", {
    headers,
    data: { channel, text: "Private schedule", in: "5m" },
  });
  expect(schedule.ok()).toBe(false);
  await expect
    .poll(
      async () => {
        const response = await page.request.get(
          `/api/workspace/board/messages/${id}`,
          { headers }
        );
        const result = z
          .object({
            replies: z.array(
              z.object({
                text: z.string(),
                by: z.object({ actor: z.string() }),
              })
            ),
          })
          .parse(await response.json());
        return result.replies
          .filter(({ text }) => text.includes("Native agent answer"))
          .map(({ by }) => by.actor);
      },
      { timeout: 45_000 }
    )
    .toEqual([expect.stringContaining("+dm-")]);
  const thread = await page.request.get(`/api/workspace/board/messages/${id}`, {
    headers,
  });
  const { replies } = z
    .object({
      replies: z.array(z.object({ by: z.object({ actor: z.string() }) })),
    })
    .parse(await thread.json());
  const profile = z.string().parse(
    replies
      .find(({ by }) => by.actor.includes("+dm-"))
      ?.by.actor.split("+")
      .at(-1)
  );
  const agentFile = await page.request.post("/api/board/native/messages", {
    headers: {
      ...apiEncoding,
      authorization: `Bearer ${env.BOARD_SECRET}`,
      "x-board-profile": profile,
    },
    data: {
      re: id,
      text: "Agent private file",
      attachments: ["attachment-id"],
    },
  });
  expect(agentFile.status()).toBe(400);
  await page.goto("about:blank");
  const db = postgres(z.string().parse(env.DATABASE_URL));
  const teammate = await browser.newPage({
    baseURL: url,
  });
  try {
    await db`update "user" set email='owner-preview@example.test' where email='dev@localhost'`;
    try {
      const login = await fetch(new URL("/api/dev-login", url), {
        redirect: "manual",
      });
      expect(login.status).toBe(302);
      await teammate.context().addCookies(
        login.headers.getSetCookie().map((cookie) => {
          const [pair] = cookie.split(";");
          const separator = pair.indexOf("=");
          return {
            name: pair.slice(0, separator),
            value: pair.slice(separator + 1),
            url,
          };
        })
      );
    } finally {
      await db.begin(async (tx) => {
        await tx`update "user" set email='member@example.com',name='Teammate' where email='dev@localhost'`;
        await tx`update "user" set email='dev@localhost' where email='owner-preview@example.test'`;
      });
    }
    await verifyBoardNavigation(teammate, async () => {
      const [directoryResponse] = await Promise.all([
        teammate.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === "/api/workspace/board/members"
        ),
        teammate.goto("/board?workspace=legacy"),
      ]);
      expect(directoryResponse.status()).toBe(200);
      await expect(
        teammate
          .getByRole("group", { name: "Agents", exact: true })
          .getByRole("button", { name: "Developer", exact: true })
      ).toBeVisible();
    });
    const otherDirectory = await teammate.request.get(
      "/api/workspace/board/members",
      { headers }
    );
    expect(otherDirectory.status()).toBe(200);
    const otherChannel = memberSchema
      .parse(await otherDirectory.json())
      .find(({ name }) => name === "Developer")?.direct;
    expect(otherChannel).toBeDefined();
    expect(otherChannel).not.toBe(channel);
    const channelList = await teammate.request.get(
      "/api/workspace/board/channels",
      { headers }
    );
    const visible = z
      .object({ channels: z.array(z.object({ path: z.string() })) })
      .parse(await channelList.json());
    expect(visible.channels.some(({ path }) => path === channel)).toBe(false);
    const read = await teammate.request.get(
      `/api/workspace/board/messages/${id}`,
      { headers }
    );
    expect(read.status()).toBe(404);
    const write = await teammate.request.post("/api/workspace/board/messages", {
      headers,
      data: { channel, text: "Unauthorized private post" },
    });
    expect(write.status()).toBe(403);
    const agentPath = "/api/workspace/agents?workspace=legacy";
    const settings = await teammate.request.get(agentPath, { headers });
    expect(settings.status()).toBe(403);
    const [{ handle }] = await db<
      { handle: string }[]
    >`select handle from "BoardAccount" a join "user" u on u.id=a."userId" where u.email='member@example.com'`;
    const [{ workspace }] = await db<
      { workspace: string }[]
    >`select w.id as workspace from "BoardWorkspace" w join "user" u on u.id=w."ownerId" where u.email='dev@localhost'`;
    const fields = {
      name: "Personal",
      instructions: "Owner only sentinel",
      model: null,
      paused: false,
    };
    const create = await page.request.post(agentPath, {
      headers,
      data: fields,
    });
    expect(create.status()).toBe(200);
    const saved = z.object({
      id: z.string(),
      revision: z.number(),
      sharedWith: z.array(z.string()),
    });
    let current = saved.parse(await create.json());
    expect(current.sharedWith).toEqual([]);
    const share = async (sharedWith: string[], status = 200) => {
      const response = await page.request.post(agentPath, {
        headers,
        data: {
          ...fields,
          existing: { id: current.id, revision: current.revision },
          sharedWith,
        },
      });
      expect(response.status()).toBe(status);
      if (status === 200) {
        current = saved.parse(await response.json());
      }
    };
    const lookup = async (client: Page, space = "legacy") => {
      const response = await client.request.get(
        `/api/workspace/board/members?workspace=${space}`,
        { headers }
      );
      expect(response.status()).toBe(200);
      expect(await response.text()).not.toContain(fields.instructions);
      return memberSchema
        .parse(await response.json())
        .find((item) => item.name === fields.name);
    };
    const send = async (client: Page, space: string, destination: string) => {
      const response = await client.request.post(
        `/api/workspace/board/messages?workspace=${space}`,
        {
          headers,
          data: { channel: destination, text: "@personal Grant probe" },
        }
      );
      expect(response.status(), await response.text()).toBe(201);
      const root = z
        .object({ message: z.object({ id: z.string() }) })
        .parse(await response.json()).message.id;
      await expect
        .poll(
          async () => {
            const result = await client.request.get(
              `/api/workspace/board/messages/${root}?workspace=${space}`,
              { headers }
            );
            const { replies: received } = z
              .object({
                replies: z.array(
                  z.object({
                    text: z.string(),
                    by: z.object({ actor: z.string() }),
                  })
                ),
              })
              .parse(await result.json());
            return received.some(
              (item) =>
                item.text === "Native agent answer" &&
                item.by.actor.includes(space === "legacy" ? "+dm-" : "+agent-")
            );
          },
          { timeout: 45_000 }
        )
        .toBe(true);
    };
    expect(await lookup(teammate)).toBeUndefined();
    await share([crypto.randomUUID()], 403);
    await share([handle]);
    const invited = await lookup(teammate);
    const dm = z.string().parse(invited?.direct);
    await send(teammate, "legacy", dm);
    await share([workspace]);
    expect(await lookup(teammate)).toBeUndefined();
    const revoked = await teammate.request.post(
      "/api/workspace/board/messages",
      { headers, data: { channel: dm, text: "Revoked" } }
    );
    expect(revoked.status()).toBe(403);
    await page.goto(`/board?workspace=${workspace}`);
    expect(await lookup(page, workspace)).toBeDefined();
    await send(page, workspace, `w-${workspace}/general`);
    await share([]);
    expect(await lookup(page, workspace)).toBeUndefined();
    expect(sharedPrompts.length).toBeGreaterThanOrEqual(2);
    expect(sharedPrompts.join(" ")).not.toContain(fields.instructions);
    expect(sharedPrompts.join(" ")).not.toContain("Native private message");
  } finally {
    await teammate.close();
    await db.end();
  }
};

const verifyTaskConversation = async (
  page: Page,
  headers: Record<string, string>,
  task: (name: string, text: string) => Promise<string>,
  state: (id: string) => Promise<string>,
  members: readonly { name: string; actor: string }[]
) => {
  const id = await task(
    "Developer",
    "Native task with a second participant @accountant"
  );
  const replies = async () => {
    const response = await page.request.get(
      `/api/workspace/board/messages/${id}`,
      { headers }
    );
    return z
      .object({
        replies: z.array(
          z.object({ text: z.string(), by: z.object({ actor: z.string() }) })
        ),
      })
      .parse(await response.json()).replies;
  };
  const answers = async (answer: string) => {
    const messages = await replies();
    return messages
      .filter(({ text }) => text.includes(answer))
      .map(({ by }) => by.actor);
  };
  const developer = members.find(({ name }) => name === "Developer")?.actor;
  const accountant = members.find(({ name }) => name === "Accountant")?.actor;
  await expect
    .poll(async () => await state(id), { timeout: 45_000 })
    .toBe("completed");
  await expect
    .poll(async () => await answers("Native agent answer"), { timeout: 45_000 })
    .toContain(accountant);
  const followup = await page.request.post("/api/workspace/board/messages", {
    headers,
    data: { re: id, text: "Native assigned task follow-up" },
  });
  expect(followup.status()).toBe(201);
  await expect
    .poll(async () => await answers("Native assigned followup answer"), {
      timeout: 45_000,
    })
    .toEqual([developer]);
  const takeover = await page.request.post("/api/workspace/board/messages", {
    headers,
    data: { re: id, text: "@agent Native takeover request" },
  });
  expect(takeover.status()).toBe(201);
  const legacy = members.find(({ name }) => name === "Agent")?.actor;
  await expect
    .poll(async () => await answers("Native takeover answer"), {
      timeout: 45_000,
    })
    .toEqual([legacy]);
  // Let the independent native watcher drain the same message before checking absence of a duplicate.
  await Bun.sleep(2500);
  expect(await answers("Native takeover answer")).toEqual([legacy]);
};

const verifyIdleRelease = async (
  page: Page,
  headers: Record<string, string>,
  task: (name: string, text: string) => Promise<string>,
  developerActor: string | undefined
) => {
  const idle = await task("Developer", "Native idle without settlement");
  const developerProfile = developerActor?.split("+").at(-1);
  await expect
    .poll(
      async () => {
        const response = await page.request.get(
          `/api/workspace/board/messages/${idle}`,
          { headers }
        );
        const root = z
          .object({
            message: z.object({
              labels: z.record(z.string(), z.string()),
              task: z.object({ state: z.string(), epoch: z.number() }),
            }),
          })
          .parse(await response.json()).message;
        return {
          state: root.task.state,
          epoch: root.task.epoch,
          released: root.labels[`eve-released-by-${developerProfile}`],
        };
      },
      { timeout: 30_000 }
    )
    .toEqual({
      state: "ready",
      epoch: expect.any(Number),
      released: "1",
    });
  return idle;
};

const verifyWorkerCrash = async (
  cwd: string,
  env: NodeJS.ProcessEnv,
  task: (name: string, text: string) => Promise<string>,
  state: (id: string) => Promise<string>
) => {
  // Kill the actual supervised Eve process during a native held task.
  // Board must remain available and the restarted worker must finish it.
  const crash = await task("Developer", "Native worker interruption");
  await Promise.race([
    interrupted.promise,
    Bun.sleep(45_000).then(() => {
      throw new Error("Worker never started interrupted task");
    }),
  ]);
  expect(await state(crash)).toBe("claimed");
  const workerPid = async () => {
    const command = Bun.spawn(["ps", "-axo", "pid=,args="], {
      stdout: "pipe",
    });
    const output = await new Response(command.stdout).text();
    const pids = output
      .split("\n")
      .filter(
        (line) =>
          line.includes(`${cwd}/node_modules/eve/bin/eve.js`) &&
          line.includes(`--port ${env.WORKER_PORT}`)
      )
      .map((line) => Number(line.trim().split(/\s+/u)[0]));
    return pids.length === 1 ? pids[0] : undefined;
  };
  const exitedWorker = await workerPid();
  expect(exitedWorker).toBeDefined();
  process.kill(z.number().parse(exitedWorker), "SIGKILL");
  releaseInterrupted.resolve(true);
  await expect
    .poll(
      async () => {
        const pid = await workerPid();
        return pid !== undefined && pid !== exitedWorker;
      },
      { timeout: 30_000 }
    )
    .toBe(true);
  expect(await state(crash)).toMatch(/^(?:claimed|ready|completed)$/u);
  await expect
    .poll(async () => await state(crash), { timeout: 360_000 })
    .toBe("completed");
};

const capture = async (
  page: Page,
  name: string,
  options: Parameters<Page["screenshot"]>[0] = {}
) => {
  const dir = process.env.BOARD_CAPTURE_DIR;
  if (dir !== undefined && dir !== "") {
    await page.screenshot({ ...options, path: `${dir}/${name}.png` });
  }
};

const installIntoExisting = async (
  cwd: string,
  restart: InstalledBoard["restart"]
) => {
  if (installExisting) {
    const manifest = z
      .object({ dependencies: z.record(z.string(), z.string()) })
      .parse(await Bun.file(`${cwd}/package.json`).json());
    expect(manifest.dependencies["@eve/board"]).toBe("0.8.0");
    expect(await Bun.file(`${cwd}/agent/extensions/board.ts`).exists()).toBe(
      true
    );
    await restart("development", {
      command: "add",
      plugins: ["multi-agent"],
    });
  }
};

const verifyReinstall = async (
  page: Page,
  restart: InstalledBoard["restart"],
  headers: Record<string, string>
) => {
  const agents = page.locator("#agents");
  if (installExisting) {
    await restart("development", {
      command: "remove",
      plugins: ["multi-agent"],
    });
    await page.goto("/settings?workspace=legacy");
    await expect(agents).toHaveCount(0);
    const disabled = await page.request.get(
      "/api/workspace/agents?workspace=legacy",
      { headers }
    );
    expect(disabled.status()).toBe(403);
    const directory = await page.request.get("/api/workspace/board/members", {
      headers,
    });
    const retained = z
      .array(z.object({ name: z.string(), available: z.boolean().optional() }))
      .parse(await directory.json());
    expect(
      retained.find((member) => member.name === "Developer")?.available
    ).toBe(false);
    await restart("development", {
      command: "add",
      plugins: ["multi-agent"],
    });
    await page.goto("/settings?workspace=legacy");
    await expect(agents.getByText(/@developer · gpt-5-nano/u)).toBeVisible();
    await expect(agents.getByText("Accountant", { exact: true })).toHaveCount(
      0
    );
  }
};

try {
  await withBoard(
    async ({ url, env, cwd, restart }) => {
      await installIntoExisting(cwd, restart);
      const browser = await chromium.launch();
      try {
        const page = await browser.newPage({
          baseURL: url,
          viewport: { width: 1280, height: 900 },
        });
        page.setDefaultTimeout(30_000);
        const agents = page.locator("#agents");
        const openAgentSettings = async () => {
          await verifyBoardNavigation(page, async () => {
            await page.goto("/settings?workspace=legacy");
            // Settings streams independently of the shell. React sets onclick
            // during hydration, while server-rendered buttons already look enabled.
            const createButton = agents.getByRole("button", {
              name: "New agent",
            });
            await expect
              .poll(
                async () =>
                  await createButton.evaluate((button) => typeof button.onclick)
              )
              .toBe("function");
          });
        };
        await page.goto("/api/dev-login");
        await openAgentSettings();
        const create = async (name: string) => {
          await agents.getByRole("button", { name: "New agent" }).click();
          await agents.getByLabel("Name").fill(name);
          await agents
            .getByLabel("Instructions")
            .fill("Private configuration sentinel");
          const team = agents.getByRole("checkbox", { name: "Team workspace" });
          await expect(team).not.toBeChecked();
          await team.check();
          await agents.getByRole("button", { name: "Create agent" }).click();
          await expect(agents.getByText(name, { exact: true })).toBeVisible();
        };
        await create("Developer");
        await create("Accountant");
        await capture(page, "native-agents", { fullPage: true });
        const headers = { ...apiEncoding, origin: url, "x-chatjs-board": "1" };
        await verifyTaskSidebar(page, headers);
        const denied = await page.request.get("/api/board/native/me", {
          headers,
        });
        expect(denied.status()).toBe(401);
        const forbidden = await page.request.post(
          "/api/board/native/channels",
          {
            headers: {
              ...apiEncoding,
              authorization: `Bearer ${env.BOARD_SECRET}`,
            },
            data: { path: "workspace/unauthorized" },
          }
        );
        expect(forbidden.status()).toBe(404);
        const directory = await page.request.get(
          "/api/workspace/board/members",
          { headers }
        );
        const members = z
          .array(
            z.object({
              name: z.string(),
              actor: z.string(),
              kind: z.enum(["agent", "person"]),
            })
          )
          .parse(await directory.json());
        const task = async (
          name: string,
          text: string,
          needs: string[] = []
        ) => {
          const actor = members.find((member) => member.name === name)?.actor;
          expect(actor).toBeDefined();
          const response = await page.request.post(
            "/api/workspace/board/tasks",
            {
              headers,
              data: { text, for: actor, needs, channel: "workspace/docs" },
            }
          );
          expect(response.status(), await response.text()).toBe(201);
          return z
            .object({ task: z.object({ id: z.string() }) })
            .parse(await response.json()).task.id;
        };
        const [one, two] = await Promise.all([
          task("Developer", "Native independent one"),
          task("Accountant", "Native independent two"),
        ]);
        const taskInfo = async (id: string) => {
          const response = await page.request.get(
            `/api/workspace/board/messages/${id}`,
            { headers }
          );
          expect(response.ok()).toBe(true);
          const value = z
            .object({
              message: z.object({
                task: z.object({
                  state: z.string(),
                  epoch: z.number(),
                  claim: z.object({ actor: z.string() }).nullable().optional(),
                }),
              }),
            })
            .parse(await response.json());
          return value.message.task;
        };
        const state = async (id: string) => {
          const info = await taskInfo(id);
          return info.state;
        };
        await expect.poll(() => inFlight.size, { timeout: 45_000 }).toBe(2);
        const firstClaim = await taskInfo(one);
        expect(firstClaim.claim?.actor).toBe(
          members.find((member) => member.name === "Developer")?.actor
        );
        const secondClaim = await taskInfo(two);
        expect(secondClaim.claim?.actor).toBe(
          members.find((member) => member.name === "Accountant")?.actor
        );
        const dependent = await task("Accountant", "Native dependent task", [
          one,
          two,
        ]);
        expect(await state(dependent)).toBe("waiting");
        const waitingReply = await page.request.post(
          "/api/workspace/board/messages",
          { headers, data: { re: dependent, text: "Native waiting follow-up" } }
        );
        expect(waitingReply.status()).toBe(201);
        await Bun.sleep(2500);
        expect(unexpectedTurns).toEqual([]);
        expect(await state(dependent)).toBe("waiting");
        tasksReleased = true;
        releaseBoth.resolve(true);
        await expect
          .poll(
            async () =>
              await Promise.all([state(one), state(two), state(dependent)]),
            {
              timeout: 60_000,
            }
          )
          .toEqual(["completed", "completed", "completed"]);
        expect(inFlight.size).toBe(2);
        expect([...starts.values()]).toEqual([1, 1]);
        expect(unexpectedTurns).toEqual([]);
        await verifyTaskConversation(page, headers, task, state, members);
        const legacy = await page.request.post(
          "/api/workspace/board/messages",
          {
            headers,
            data: {
              text: "@agent Factory compatibility",
              channel: "workspace/docs",
            },
          }
        );
        expect(legacy.status(), await legacy.text()).toBe(201);
        const legacyThread = z
          .object({ message: z.object({ id: z.string() }) })
          .parse(await legacy.json()).message.id;
        await expect
          .poll(
            async () => {
              const response = await page.request.get(
                `/api/workspace/board/messages/${legacyThread}`,
                { headers }
              );
              const { replies } = z
                .object({
                  replies: z.array(
                    z.object({ by: z.object({ actor: z.string() }) })
                  ),
                })
                .parse(await response.json());
              return replies.map((reply) => reply.by.actor);
            },
            { timeout: 45_000 }
          )
          .toContain(members.find((member) => member.name === "Agent")?.actor);
        const mention = await page.request.post(
          "/api/workspace/board/messages",
          {
            headers,
            data: {
              text: "@developer Native mention",
              channel: "workspace/docs",
            },
          }
        );
        expect(mention.status(), await mention.text()).toBe(201);
        const thread = z
          .object({ message: z.object({ id: z.string() }) })
          .parse(await mention.json()).message.id;
        await expect
          .poll(
            async () => {
              const response = await page.request.get(
                `/api/workspace/board/messages/${thread}`,
                { headers }
              );
              const result = z
                .object({
                  replies: z.array(
                    z.object({
                      text: z.string(),
                      by: z.object({ actor: z.string() }),
                    })
                  ),
                })
                .parse(await response.json());
              return result.replies
                .filter((reply) => reply.text.includes("Native agent answer"))
                .map((reply) => reply.by.actor);
            },
            { timeout: 45_000 }
          )
          .toEqual([
            members.find((member) => member.name === "Developer")?.actor,
          ]);
        const idle = await verifyIdleRelease(
          page,
          headers,
          task,
          members.find((member) => member.name === "Developer")?.actor
        );
        await verifyDirectMessages(page, browser, url, env);
        if (dmOnly) {
          return;
        }
        // An independent process claims the task and then exits.
        // The Board coordinator stays up and its real lease timer expires.
        await openAgentSettings();
        const edit = async (paused: boolean) => {
          await agents.getByRole("button", { name: "Edit Developer" }).click();
          await agents.getByLabel("Pause agent").setChecked(paused);
          await agents.getByRole("button", { name: "Save agent" }).click();
          await expect(
            agents.getByRole("button", { name: "Save agent" })
          ).toHaveCount(0);
        };
        // Only a signed-in member may initiate the task. The self-hosted
        // worker endpoint always posts as +agent, regardless of profile headers.
        const recovery = await task("Developer", "Native recovery", [idle]);
        expect(await state(recovery)).toBe("waiting");
        await edit(true);
        const ready = await page.request.post(
          `/api/workspace/board/tasks/${recovery}/needs`,
          { headers, data: { needs: [] } }
        );
        expect(ready.ok(), await ready.text()).toBe(true);
        const developer = members.find((member) => member.name === "Developer");
        const profile = z.string().parse(developer?.actor.split("+").at(-1));
        // Let the native watcher acknowledge the assignment while the agent is paused.
        // Then an independent worker claims through the running coordinator and exits.
        await Bun.sleep(3000);
        await edit(false);
        const contend = () =>
          Bun.spawn(
            [
              "bun",
              "--eval",
              `const response = await fetch(process.env.TEST_CLAIM_URL, {
              method: "POST",
              headers: { authorization: "Bearer " + process.env.BOARD_SECRET, "x-board-profile": process.env.TEST_PROFILE, "content-type": "application/json" },
              body: JSON.stringify({ lease: 30 })
            });
            process.exit(response.ok ? 0 : response.status === 409 ? 2 : 1);`,
            ],
            {
              cwd,
              env: {
                ...env,
                TEST_PROFILE: profile,
                TEST_CLAIM_URL: `${url}/api/board/native/tasks/${recovery}/claim`,
              },
              stdout: "ignore",
              stderr: "inherit",
            }
          );
        const contenders = [contend(), contend()];
        const results = await Promise.all(
          contenders.map(async (holder) => await holder.exited)
        );
        expect(results.toSorted((a, b) => a - b)).toEqual([0, 2]);
        const original = await taskInfo(recovery);
        expect(original.claim?.actor).toBe(developer?.actor);
        await expect
          .poll(async () => await state(recovery), { timeout: 90_000 })
          .toBe("completed");
        const recovered = await taskInfo(recovery);
        expect(recovered.epoch).toBeGreaterThan(original.epoch);
        await verifyWorkerCrash(cwd, env, task, state);
        await openAgentSettings();
        await agents.getByRole("button", { name: "Edit Developer" }).click();
        await agents
          .getByRole("button", { name: /Model Board default/u })
          .click();
        const picker = page.getByRole("dialog", { name: "Select model" });
        await expect(
          picker.getByRole("option", { name: /gpt-5-nano/u })
        ).toBeVisible();
        await capture(page, "native-agent-model-picker", {
          animations: "disabled",
        });
        const searchModel = picker.getByPlaceholder("Search models...");
        await searchModel.fill("gpt-5-nano");
        await searchModel.press("Enter");
        await expect(picker).toHaveCount(0);
        await expect(
          agents.getByRole("button", { name: "Save agent" })
        ).toBeVisible();
        await agents.getByRole("button", { name: "Save agent" }).click();
        await expect(
          agents.getByText(/@developer · gpt-5-nano/u)
        ).toBeVisible();
        const alternate = await page.request.post(
          "/api/workspace/board/messages",
          {
            headers,
            data: {
              channel: "workspace/docs",
              text: "@developer Model selection verification",
            },
          }
        );
        const alternateThread = z
          .object({ message: z.object({ id: z.string() }) })
          .parse(await alternate.json()).message.id;
        await expect
          .poll(
            async () => {
              const response = await page.request.get(
                `/api/workspace/board/messages/${alternateThread}`,
                { headers }
              );
              const result = z
                .object({ replies: z.array(z.object({ text: z.string() })) })
                .parse(await response.json());
              return result.replies.some(({ text }) => text.includes(title));
            },
            { timeout: 45_000 }
          )
          .toBe(true);
        await page.reload();
        await agents.getByRole("button", { name: "Edit Accountant" }).click();
        await capture(page, "native-agent-editor", { fullPage: true });
        await agents.getByRole("button", { name: "Delete agent" }).click();
        const confirmation = page.getByRole("dialog");
        await capture(page, "native-agent-delete", { fullPage: true });
        await confirmation
          .getByRole("button", { name: "Delete agent" })
          .click();
        await expect(
          agents.getByText("Accountant", { exact: true })
        ).toHaveCount(0);
        await verifyReinstall(page, restart, headers);
      } finally {
        await browser.close();
      }
    },
    {
      postgres: selfHosted,
      plugins: installExisting ? [] : ["multi-agent"],
      modelURL: `${gateway.url}v1`,
    }
  );
} finally {
  releaseBoth.resolve(true);
  await gateway.stop(true);
}
