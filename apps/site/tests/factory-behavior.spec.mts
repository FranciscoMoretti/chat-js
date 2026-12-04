import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseEnv } from "node:util";
import { expect, test } from "@uiverify/playwright";
import type { Locator } from "playwright/test";
import { board } from "@vercel/board";
import { local } from "@vercel/board/backend-local";
import { z } from "zod";
import fixtures from "../components/create-preview/factory-preview-fixtures.mts";

const installedUrl = process.env.FACTORY_PARITY_BASE_URL;
const installedBoardDir = process.env.FACTORY_PARITY_BOARD_DIR;
const seedAppDir = process.env.FACTORY_SEED_APP_DIR;

test.use({ actionTimeout: 8000 });

test("a preview thread link opens the same thread in a fresh tab", async ({
  page,
  context,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.goto("/create/preview?item=preview-board-channel");
  const task = page.getByRole("link", { name: /#4/u }).first();
  const href = await task.getAttribute("href");
  if (href === null || href === "") {
    throw new Error("Expected a reply link URL");
  }
  const tab = await context.newPage();
  await tab.goto(new URL(href, page.url()).href);
  const thread = tab.getByRole("complementary", { name: "Thread" });
  await expect(
    thread.getByRole("heading", { name: "Choose a title wrapping rule" })
  ).toBeVisible();
});

const expectStyledSend = async (send: Locator) => {
  await expect(send).toBeEnabled();
  await expect(send).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(send).not.toHaveCSS("padding-inline-start", "0px");
};

const seedInstalledBoard = async (dir: string) => {
  const backend = local({ dir });
  const factory = board({ backend, name: "factory-v3" });
  const ids = new Map<string, string>();
  try {
    const { channels } = await factory.channels();
    expect(
      channels,
      "Use a fresh Board directory for the parity suite."
    ).toEqual([]);
    // Replies and task dependencies need the IDs assigned by the local backend.
    // oxlint-disable eslint/no-await-in-loop
    for (const message of fixtures.messages) {
      const author = factory.as(message.author?.handle ?? "factory");
      const attachments = await Promise.all(
        message.attachments.map(async (file) => {
          const data = await readFile(
            new URL(`../public${fixtures.assets[file.id]}`, import.meta.url)
          );
          const attachment = await author.upload({
            data: new Blob([data], { type: file.type }),
            name: file.name,
          });
          return attachment.id;
        })
      );
      const content = { text: message.text, attachments };
      if (message.re !== null) {
        const parent = ids.get(message.re);
        if (parent === undefined) {
          throw new Error(`Missing fixture parent ${message.re}`);
        }
        const reply = await author.reply(parent, content);
        ids.set(message.id, reply.id);
      } else if (message.task) {
        const needs = message.task.needs.map((dependency) => {
          const id = ids.get(dependency);
          if (id === undefined) {
            throw new Error(`Missing fixture dependency ${dependency}`);
          }
          return id;
        });
        const { task } = await author.tasks.create(message.channel, {
          ...content,
          needs,
        });
        ids.set(message.id, task.id);
      } else {
        const post = await author.post(message.channel, content);
        ids.set(message.id, post.id);
      }
    }
    // oxlint-enable eslint/no-await-in-loop
  } finally {
    await backend.close();
  }
};

test("Factory seed gives the live worker ownership of the blocked task", async ({
  request,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  if (seedAppDir === undefined) {
    test.skip(
      true,
      "Set FACTORY_SEED_APP_DIR to a running, fresh Factory install."
    );
    return;
  }

  const env = parseEnv(
    await readFile(path.join(seedAppDir, ".env.local"), "utf-8")
  );
  const { APP_URL: appUrl, FACTORY_BOARD_SECRET: secret } = z
    .object({ APP_URL: z.url(), FACTORY_BOARD_SECRET: z.string().min(1) })
    .parse(env);
  const headers = { authorization: `Bearer ${secret}` };
  const get = async (route: string) => {
    const response = await request.get(
      new URL(`/api/board/${route}`, appUrl).href,
      {
        headers,
      }
    );
    expect(response.ok()).toBe(true);
    const body: unknown = await response.json();
    return body;
  };

  const empty = z
    .object({ channels: z.array(z.unknown()) })
    .parse(await get("channels"));
  expect(empty.channels, "Use a fresh local Board for the seed test.").toEqual(
    []
  );
  execFileSync("bun", ["run", "factory:seed"], {
    cwd: seedAppDir,
    timeout: 30_000,
  });

  const worker = z
    .object({ actor: z.string(), principal: z.string() })
    .parse(await get("me"));
  const { tasks } = z
    .object({
      tasks: z.array(
        z.object({
          message: z.object({
            text: z.string(),
            task: z.object({
              by: z.string(),
              owner: z.string(),
              state: z.string(),
            }),
          }),
        })
      ),
    })
    .parse(await get("tasks?state=blocked"));
  const decision = tasks.find(({ message }) =>
    message.text.startsWith("**Choose how long titles wrap**")
  );
  expect(decision?.message.task).toMatchObject({
    by: worker.actor,
    owner: worker.principal,
    state: "blocked",
  });
});

for (const target of ["Create preview", "installed Board"] as const) {
  test(`${target} opens a channel, replies in its thread, and creates a task`, async ({
    page,
    uiVerify,
  }) => {
    uiVerify.disableAutoSnapshot();
    const installed = target === "installed Board";
    const snapshotPreview = async (title: string) => {
      if (!installed) {
        await uiVerify.snapshot(title);
      }
    };
    test.skip(
      installed &&
        (installedUrl === undefined || installedBoardDir === undefined),
      "Set FACTORY_PARITY_BASE_URL and FACTORY_PARITY_BOARD_DIR for a fresh local install."
    );
    await page.setViewportSize({ width: 1440, height: 920 });
    const failures: string[] = [];
    page.on("pageerror", (error) => failures.push(error.message));
    if (
      installed &&
      installedUrl !== undefined &&
      installedBoardDir !== undefined
    ) {
      await seedInstalledBoard(installedBoardDir);
      const setup = await page.request.get(
        new URL("/api/launcher/steps", installedUrl).href
      );
      expect(setup.ok()).toBe(true);
      const health = await page.request.get(
        new URL("/api/health", installedUrl).href
      );
      expect(health.ok()).toBe(true);
      const deepLink = "/board/c/project-factory/docs";
      await page.goto(new URL(deepLink, installedUrl).href);
      await expect(page).toHaveURL(/\/login\?/u);
      expect(new URL(page.url()).searchParams.get("returnTo")).toBe(deepLink);
      await expect(
        page.getByRole("button", { name: /Continue with/iu }).first()
      ).toBeVisible();
      const blocked = await page.request.get(
        new URL("/board/board/me", installedUrl).href,
        {
          headers: { "x-inspect-token": "page" },
        }
      );
      expect(blocked.status()).toBe(401);
      await page.goto(new URL("/api/dev-login", installedUrl).href);
      await page.goto(new URL(deepLink, installedUrl).href);
      await expect(page.getByText("Dev User", { exact: true })).toBeVisible();
      const me = new URL("/board/board/me", installedUrl).href;
      const verified = await page.request.get(me, {
        headers: { "x-inspect-token": "page" },
      });
      const forged = await page.request.get(me, {
        headers: { "x-inspect-token": "page", "x-board-profile": "factory" },
      });
      expect(verified.ok() && forged.ok()).toBe(true);
      const identity = z
        .object({ actor: z.string(), handle: z.string() })
        .parse(await verified.json());
      expect(identity.handle).toMatch(/^m-dev-user-/u);
      expect(await forged.json()).toMatchObject({
        actor: identity.actor,
        handle: identity.handle,
      });
      await expect(
        page.getByRole("textbox", { name: "Who's posting?" })
      ).toHaveCount(0);
    } else {
      await page.goto("/create?ui=board");
    }
    const inspector = installed
      ? page.locator("body")
      : page.frameLocator("iframe[title=Preview]").locator("body");
    const sidebar = inspector.getByRole("navigation", {
      name: "Board workspace",
    });
    await expect(sidebar.locator(".brand")).toHaveText("My Factory");
    await expect(
      sidebar.getByRole("button", { name: "Search threads" })
    ).toBeVisible();
    const showSidebar = inspector.getByRole("button", {
      name: "Show the sidebar",
    });
    const hideSidebar = sidebar.getByRole("button", {
      name: "Hide the sidebar",
    });
    await expect(showSidebar).toHaveCount(0);
    await hideSidebar.click();
    await expect(showSidebar).toBeVisible();
    await expect(sidebar).toBeHidden();
    await snapshotPreview("Board desktop sidebar collapsed");
    await showSidebar.click();
    await expect(hideSidebar).toBeVisible();
    await expect(showSidebar).toHaveCount(0);
    const footer = sidebar.locator('[data-slot="sidebar-footer"]');
    const settings = footer.getByRole("link", { name: "Settings" });
    await settings.click();
    await expect(settings).toHaveAttribute("aria-current", "page");
    await inspector.getByRole("button", { name: "User", exact: true }).click();
    await expect(
      inspector.getByRole("textbox", { name: "Email, or a user ID" })
    ).toBeVisible();
    await snapshotPreview("Board access fields");
    await sidebar.getByRole("link", { name: /^Activity\b/u }).click();
    await inspector.getByRole("button", { name: "Filter messages" }).click();
    const filters = inspector.getByRole("dialog", { name: "Filters" });
    await filters.getByRole("textbox", { name: "Message text" }).focus();
    await snapshotPreview("Board filter text field");
    await page.keyboard.press("Escape");
    await expect(filters).toBeHidden();
    const channelPicker = inspector
      .locator("main")
      .getByPlaceholder("Channel", { exact: true });
    await expect(channelPicker).toHaveCSS("border-top-width", "0px");
    await expect(channelPicker).toHaveCSS(
      "background-color",
      "rgba(0, 0, 0, 0)"
    );
    await channelPicker.click();
    const suggestions = inspector.locator('[data-slot="board-suggestions"]');
    const docsOption = inspector.getByRole("option", {
      name: /project-factory\/docs/u,
    });
    await expect(docsOption).toBeVisible();
    const inputGroup = await channelPicker
      .locator('xpath=ancestor::*[@data-slot="input-group"][1]')
      .boundingBox();
    const popupBox = await suggestions.boundingBox();
    expect(inputGroup).not.toBeNull();
    expect(popupBox?.x).toBeCloseTo(inputGroup?.x ?? 0, 0);
    expect(popupBox?.width).toBeCloseTo(inputGroup?.width ?? 0, 0);
    await snapshotPreview("Board activity channel picker");
    await channelPicker.fill("docs");
    await channelPicker.press("ArrowDown");
    await channelPicker.press("Enter");
    await expect(channelPicker).toHaveValue("project-factory/docs");

    const activityComposer = inspector.locator(
      'main form[data-slot="board-composer"]'
    );
    const activityDraft = activityComposer.getByPlaceholder("Start a thread…");
    const activitySend = activityComposer.getByRole("button", {
      name: "Send",
      exact: true,
    });
    await expect(activitySend).toBeDisabled();
    await activityDraft.fill("Follow up on the publishing guide.");
    await expectStyledSend(activitySend);
    if (!installed) {
      await expect(
        activityComposer.locator(':scope > [data-slot="input-group"]')
      ).toHaveCSS("border-radius", "10px");
    }
    await snapshotPreview("Board activity composer with a draft");
    await activityDraft.clear();
    const boardOnly = activityComposer.getByRole("button", {
      name: "Board only",
    });
    const startAsTask = activityComposer.getByRole("button", {
      name: "Start as a task",
    });
    await boardOnly.press("Space");
    await startAsTask.press("Space");
    await expect(boardOnly).toHaveAttribute("aria-pressed", "true");
    await expect(startAsTask).toHaveAttribute("aria-pressed", "true");
    await expect(startAsTask).toBeFocused();
    await expect(startAsTask).toHaveCSS("box-shadow", /\binset\b/u);
    const taskOptions = activityComposer.getByRole("button", {
      name: "Task dependencies and assignee",
    });
    await expect(taskOptions).toBeVisible();
    await expect(taskOptions).toHaveText("");
    const taskBox = await startAsTask.boundingBox();
    const optionsBox = await taskOptions.boundingBox();
    expect(
      taskBox &&
        optionsBox &&
        Math.max(
          optionsBox.x - (taskBox.x + taskBox.width),
          taskBox.x - (optionsBox.x + optionsBox.width),
          optionsBox.y - (taskBox.y + taskBox.height)
        )
    ).toBeGreaterThanOrEqual(7);
    await snapshotPreview(
      "Board activity composer with Board only and Task enabled"
    );
    await startAsTask.press("Tab");
    await expect(taskOptions).toBeFocused();
    await taskOptions.press("Space");
    await expect(taskOptions).toHaveAttribute("aria-pressed", "true");
    await expect(
      activityComposer.getByRole("textbox", { name: "Task dependencies" })
    ).toBeVisible();

    await sidebar.getByRole("link", { name: /^#web/u }).click();
    await expect(
      inspector.getByText("Choose a title wrapping rule", { exact: true })
    ).toBeVisible();
    const docs = sidebar.getByRole("link", { name: /^#docs/u });
    await docs.click();
    await expect(docs).toHaveAttribute("aria-current", "page");
    await docs.click({ button: "right" });
    await expect(
      inspector.getByRole("menuitem", { name: "Copy name", exact: true })
    ).toBeVisible();
    await page.keyboard.press("Escape");
    const guide = inspector
      .locator("main .message")
      .filter({ hasText: "Drop questions about the new template here." });
    await guide.hover({ position: { x: 105, y: 12 } });
    await guide.getByRole("button", { name: "Add a reaction" }).click();
    const reactions = inspector.getByRole("dialog", { name: "Reactions" });
    const options = reactions.locator('[data-slot="reaction-options"]');
    await expect(options).toHaveCSS("display", "grid");
    const [firstOption, secondOption] = await options
      .getByRole("button")
      .evaluateAll((buttons) =>
        buttons.slice(0, 2).map((button) => button.getBoundingClientRect().y)
      );
    expect(firstOption).toBeDefined();
    expect(firstOption).toBe(secondOption);
    await snapshotPreview("Board reaction picker grid");
    await page.keyboard.press("Escape");
    await expect(reactions).toBeHidden();
    await guide.hover({ position: { x: 105, y: 12 } });
    await guide.getByRole("button", { name: "Labels", exact: true }).click();
    const labels = inspector.getByRole("dialog", { name: "Labels" });
    await expect(labels).toHaveAttribute("data-slot", "popover-content");
    await snapshotPreview("Board message labels popover");
    await page.keyboard.press("Escape");
    await expect(labels).toBeHidden();
    await guide.getByRole("button", { name: /1 reply/u }).click();
    const thread = inspector.getByRole("complementary", { name: "Thread" });
    await expect(thread).toContainText(
      "Can we add an example for posts without a cover?"
    );
    const composer = thread.locator('[data-slot="board-composer"]');
    const reply = "Include a fallback example in the guide.";
    const replySend = composer.getByRole("button", {
      name: "Send",
      exact: true,
    });
    await expect(replySend).toBeDisabled();
    await composer.getByRole("textbox").fill(reply);
    await expectStyledSend(replySend);
    await snapshotPreview("Board thread reply composer with a draft");
    const saved = installed
      ? page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === "/board/board/messages" &&
            response.request().method() === "POST"
        )
      : undefined;
    await replySend.click();
    const postedReply = thread.locator(".message").filter({ hasText: reply });
    await expect(postedReply).toBeVisible();
    if (saved) {
      const response = await saved;
      expect(response.ok()).toBe(true);
      await expect(postedReply).toContainText("Dev User");
    }
    await expect(thread.getByRole("button", { name: "Retry" })).toBeHidden();
    await thread.getByRole("button", { name: "Close (Esc)" }).click();
    await expect(thread).toBeHidden();

    await sidebar.getByRole("link", { name: /^Tasks/u }).click();
    const task = "Add the publishing guide example";
    const tasks = inspector.locator("main");
    await tasks
      .getByPlaceholder("Channel", { exact: true })
      .fill("project-factory/docs");
    await inspector
      .getByRole("option", { name: /project-factory\/docs/u })
      .click();
    const taskEditor = tasks.getByPlaceholder("Start a task…");
    await expect(taskEditor).toHaveAttribute(
      "data-slot",
      "input-group-control"
    );
    await taskEditor.fill(task);
    await tasks
      .getByRole("button", { name: "Start task", exact: true })
      .click();
    const row = tasks.getByRole("link", { name: new RegExp(task, "u") });
    await expect(row).toContainText("Ready");
    await row.click();
    await expect(
      thread.getByRole("heading", { name: task, exact: true })
    ).toBeVisible();
    expect(failures).toEqual([]);
    if (installed) {
      await footer.getByRole("button", { name: "Account: Dev User" }).click();
      await page.getByText("Sign out", { exact: true }).click();
      await expect(page).toHaveURL(/\/login/u);
      const me = await page.request.get(
        new URL("/board/board/me", page.url()).href,
        { headers: { "x-inspect-token": "page" } }
      );
      expect(me.status()).toBe(401);
    }
  });
}

test("fixture responses drive the account, permission and error states", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  const preview = "/create/preview?item=preview-board-thread";
  await page.setViewportSize({ width: 1100, height: 850 });
  await page.goto(preview);
  await expect(
    page.getByRole("navigation", { name: "Board workspace" })
  ).toBeVisible();
  await expect(page.locator('[data-slot="board-account"]')).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "Who's posting?" })
  ).toHaveCount(0);
  await uiVerify.snapshot("Board opens under the signed-in account");

  const thread = page.getByRole("complementary", { name: "Thread" });
  const makeTask = thread.getByRole("button", {
    name: "Make this thread a task",
  });
  await page.goto(`${preview}&board-fixture=read-only`);
  await expect(
    thread.getByRole("heading", { name: "Publishing guide", exact: true })
  ).toBeVisible();
  await expect(makeTask).toBeHidden();

  await page.goto(`${preview}&board-fixture=reply-error`);
  await expect(makeTask).toBeVisible();
  await thread
    .getByRole("textbox", { name: "Reply to thread…" })
    .fill("Keep this reply.");
  await thread.getByRole("button", { name: "Send", exact: true }).click();
  await expect(thread.getByText("Keep this reply.")).toBeVisible();
  await expect(
    thread.getByText(/the board could not save this reply/iu)
  ).toBeVisible();
  await expect(thread.getByRole("button", { name: "Retry" })).toBeVisible();
  await uiVerify.snapshot("Board preserves a failed reply");
  await thread.getByRole("button", { name: "Discard" }).click();
  await expect(thread.getByText("Keep this reply.")).toBeHidden();
});
