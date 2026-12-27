import { chromium, expect } from "playwright/test";
import type { Browser, Page } from "playwright/test";
import postgres from "postgres";
import { z } from "zod";
import { model, title } from "./model";
import { withBoard } from "./runtime";
import type { InstalledBoard } from "./runtime";

const selfHosted = process.argv.includes("--postgres");
const installExisting = process.argv.includes("--install-existing");
const inFlight = new Set<string>();
const releaseBoth = Promise.withResolvers<boolean>();
const starts = new Map<string, number>();
const unexpectedTurns: string[] = [];
const gateway = model({
  intercept: async (body) => {
    const marker = /Native independent (?<marker>one|two)/u.exec(body)?.groups
      ?.marker;
    if (marker !== undefined && !body.includes("Completed native task")) {
      const role =
        marker === "one" ? "You are Developer." : "You are Accountant.";
      if (!body.includes(role)) {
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
    const completion = tools.find((tool) =>
      tool.name.endsWith("complete_task")
    );
    if (completion && !body.includes("Completed native task")) {
      return {
        name: completion.name,
        input: { result: "Completed native task" },
      };
    }
    return "Native agent answer";
  },
});

const verifyDirectMessages = async (
  page: Page,
  browser: Browser,
  url: string,
  env: NodeJS.ProcessEnv
) => {
  const headers = { origin: url, "x-chatjs-board": "1" };
  await page.goto("/board?workspace=legacy");
  const sidebar = page.getByRole("group", { name: "Agents", exact: true });
  await sidebar.getByRole("button", { name: "Developer", exact: true }).click();
  await expect(
    page.getByText("Private direct message", { exact: true })
  ).toBeVisible();
  const memberSchema = z.array(
    z.object({ name: z.string(), direct: z.string().optional() })
  );
  const directory = await page.request.get("/api/workspace/board/members", {
    headers,
  });
  const channel = z
    .string()
    .parse(
      memberSchema
        .parse(await directory.json())
        .find(({ name }) => name === "Developer")?.direct
    );
  const sent = await page.request.post("/api/workspace/board/messages", {
    headers,
    data: { channel, text: "Native private message" },
  });
  expect(sent.status(), await sent.text()).toBe(201);
  const { id } = z
    .object({ message: z.object({ id: z.string() }) })
    .parse(await sent.json()).message;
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
  await page.goto("about:blank");
  const db = postgres(z.string().parse(env.DATABASE_URL));
  const teammate = await browser.newPage({
    baseURL: url,
    extraHTTPHeaders: { "Accept-Encoding": "identity" },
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
    await teammate.goto("/board?workspace=legacy");
    await expect(
      teammate
        .getByRole("group", { name: "Agents", exact: true })
        .getByRole("button", { name: "Developer", exact: true })
    ).toBeVisible();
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
  } finally {
    await teammate.close();
    await db.end();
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
    expect(manifest.dependencies["@eve/board"]).toBeUndefined();
    expect(await Bun.file(`${cwd}/agent/extensions/board.ts`).exists()).toBe(
      false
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
          extraHTTPHeaders: { "Accept-Encoding": "identity" },
        });
        page.setDefaultTimeout(30_000);
        await page.goto("/api/dev-login");
        await page.goto("/settings?workspace=legacy");
        const agents = page.locator("#agents");
        const create = async (name: string) => {
          await agents.getByRole("button", { name: "New agent" }).click();
          await agents.getByLabel("Name").fill(name);
          await agents.getByLabel("Instructions").fill(`You are ${name}.`);
          await agents.getByRole("button", { name: "Create agent" }).click();
          await expect(agents.getByText(name, { exact: true })).toBeVisible();
        };
        await create("Developer");
        await create("Accountant");
        const captures = process.env.BOARD_CAPTURE_DIR;
        if (captures !== undefined && captures !== "") {
          await page.screenshot({
            path: `${captures}/native-agents.png`,
            fullPage: true,
          });
        }
        const headers = { origin: url, "x-chatjs-board": "1" };
        const denied = await page.request.get("/api/board/native/me", {
          headers,
        });
        expect(denied.status()).toBe(401);
        const forbidden = await page.request.post(
          "/api/board/native/channels",
          {
            headers: { authorization: `Bearer ${env.BOARD_SECRET}` },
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
        await verifyDirectMessages(page, browser, url, env);
        // An independent process claims the task and then exits.
        // The Board coordinator stays up and its real lease timer expires.
        await page.goto("/settings?workspace=legacy");
        const edit = async (paused: boolean) => {
          await agents.getByRole("button", { name: "Edit Developer" }).click();
          await agents.getByLabel("Pause agent").setChecked(paused);
          await agents.getByRole("button", { name: "Save agent" }).click();
          await expect(
            agents.getByRole("button", { name: "Save agent" })
          ).toHaveCount(0);
        };
        await edit(true);
        const developer = members.find((member) => member.name === "Developer");
        const human = members.find((member) => member.kind === "person");
        const workerHeaders = {
          authorization: `Bearer ${env.BOARD_SECRET}`,
          "x-board-profile": z.string().parse(human?.actor.split("+").at(-1)),
        };
        const posted = await page.request.post("/api/board/tasks", {
          headers: workerHeaders,
          data: {
            text: "Native recovery",
            for: developer?.actor,
            channel: "workspace/docs",
          },
        });
        expect(posted.status(), await posted.text()).toBe(201);
        const recovery = z
          .object({ task: z.object({ id: z.string() }) })
          .parse(await posted.json()).task.id;
        const profile = z.string().parse(developer?.actor.split("+").at(-1));
        // Let the native watcher acknowledge the assignment while the agent is paused.
        // Then an independent worker claims through the running coordinator and exits.
        await Bun.sleep(3000);
        await edit(false);
        const holder = Bun.spawn(
          [
            "bun",
            "--eval",
            `const response = await fetch(process.env.TEST_CLAIM_URL, {
              method: "POST",
              headers: { authorization: "Bearer " + process.env.BOARD_SECRET, "x-board-profile": process.env.TEST_PROFILE, "content-type": "application/json" },
              body: JSON.stringify({ lease: 30 })
            });
            if (!response.ok) { console.error(await response.text()); process.exit(1); }`,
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
        expect(await holder.exited).toBe(0);
        const original = await taskInfo(recovery);
        expect(original.claim?.actor).toBe(developer?.actor);
        await expect
          .poll(async () => await state(recovery), { timeout: 90_000 })
          .toBe("completed");
        const recovered = await taskInfo(recovery);
        expect(recovered.epoch).toBeGreaterThan(original.epoch);
        await page.goto("/settings?workspace=legacy");
        await agents.getByRole("button", { name: "Edit Developer" }).click();
        await agents
          .getByRole("button", { name: /Model Board default/u })
          .click();
        const picker = page.getByRole("dialog", { name: "Select model" });
        await expect(
          picker.getByRole("option", { name: /gpt-5-nano/u })
        ).toBeVisible();
        if (captures !== undefined && captures !== "") {
          await page.screenshot({
            path: `${captures}/native-agent-model-picker.png`,
            animations: "disabled",
          });
        }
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
        if (captures !== undefined && captures !== "") {
          await page.screenshot({
            path: `${captures}/native-agent-editor.png`,
            fullPage: true,
          });
        }
        await agents.getByRole("button", { name: "Delete agent" }).click();
        const confirmation = page.getByRole("dialog");
        if (captures !== undefined && captures !== "") {
          await page.screenshot({
            path: `${captures}/native-agent-delete.png`,
            fullPage: true,
          });
        }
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
