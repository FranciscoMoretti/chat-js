import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseEnv } from "node:util";
import { expect, test } from "@uiverify/playwright";
import { board } from "@vercel/board";
import { local } from "@vercel/board/backend-local";
import { z } from "zod";
import {
  channelPage,
  channelPageSize,
} from "../../board/components/factory-board/channel-page";
import fixtures from "../components/create-preview/factory-preview-fixtures.mts";

const boardChannel = "/create/preview?item=preview-board-channel";
const boardThread = "/create/preview?item=preview-board-thread";
const installedUrl = process.env.FACTORY_PARITY_BASE_URL;
const installedBoardDir = process.env.FACTORY_PARITY_BOARD_DIR;
const seedAppDir = process.env.FACTORY_SEED_APP_DIR;

test.use({ actionTimeout: 8000 });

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
    await factory.post("another-project/private", "Only outside Factory");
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

const opaqueMessageId = (id: string) => `msg_${id.padStart(6, "0")}`;

test("Board keeps channel posts in place across replies and older pages", async ({
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  const backend = local({ memory: true });
  const factory = board({ backend });
  const channel = "rsi";
  const read = async (before?: string) =>
    await factory.threads({ channel, before, limit: channelPageSize });
  try {
    const welcome = await factory.post(channel, "Welcome to Factory");
    const next = await factory.post(channel, "yo");
    await factory.reply(welcome.id, "hello");
    const initial = await channelPage(read, null);
    expect(initial.threads.map(({ message }) => message.text)).toEqual([
      "Welcome to Factory",
      "yo",
    ]);
    expect(initial.threads[0]?.replies).toBe(1);

    const recent = [next.id];
    while (recent.length < channelPageSize) {
      // Post sequentially so the expected order is the actual write order.
      // oxlint-disable-next-line eslint/no-await-in-loop
      const post = await factory.post(channel, `Post ${recent.length}`);
      recent.push(post.id);
    }
    await factory.reply(welcome.id, "another reply");
    const latest = await channelPage(read, null);
    expect(latest.threads.map(({ message }) => message.id)).toEqual(recent);
    expect(latest.older).not.toBeNull();
    const earlier = await channelPage(read, latest.older);
    expect(earlier.threads).toMatchObject([
      { message: { id: welcome.id }, replies: 2 },
    ]);
    expect(earlier.older).toBeNull();

    // An edit must not promote an older root when timestamps tie at the boundary.
    await factory.edit(welcome.id, "Edited welcome");
    const tied = await channelPage(async (before) => {
      const page = await read(before);
      for (const { message, last } of page.threads) {
        message.id = opaqueMessageId(message.id);
        message.createdAt = welcome.createdAt;
        if (last !== null) {
          last.id = opaqueMessageId(last.id);
        }
      }
      return page;
    }, null);
    expect(tied.threads.map(({ message }) => message.id)).toEqual(
      recent.map(opaqueMessageId)
    );

    // Concurrent writers can timestamp a post before acquiring the append lock.
    const skewed = await channelPage(async (before) => {
      const page = await read(before);
      for (const { message } of page.threads) {
        if (message.id === welcome.id) {
          message.createdAt = new Date(
            Date.parse(welcome.createdAt) + 1000
          ).toISOString();
        }
      }
      return page;
    }, null);
    expect(skewed.threads.map(({ message }) => message.id)).toEqual(recent);
  } finally {
    await backend.close();
  }
});

for (const target of ["Create preview", "installed Board"] as const) {
  test(`${target} posts, replies and creates a task in the Factory UI`, async ({
    page,
    uiVerify,
  }) => {
    uiVerify.disableAutoSnapshot();
    await page.setViewportSize({ width: 1440, height: 920 });
    const installed = target === "installed Board";
    const failures: string[] = [];
    page.on("pageerror", ({ message }) => failures.push(message));

    if (installed) {
      test.skip(
        installedUrl === undefined || installedBoardDir === undefined,
        "Set FACTORY_PARITY_BASE_URL and FACTORY_PARITY_BOARD_DIR for a fresh local install."
      );
      if (installedUrl === undefined || installedBoardDir === undefined) {
        throw new Error("Missing installed Factory fixture.");
      }
      await seedInstalledBoard(installedBoardDir);
      const deepLink = "/board/c/project-factory/docs";
      await page.goto(new URL(deepLink, installedUrl).href);
      await expect(page).toHaveURL(/\/login\?/u);
      expect(new URL(page.url()).searchParams.get("returnTo")).toBe(deepLink);
      const proxy = new URL("/api/factory-board/", installedUrl);
      const headers = { "x-factory-board": "1" };
      const blocked = await page.request.get(new URL("me", proxy).href, {
        headers,
      });
      expect(blocked.status()).toBe(401);

      await page.goto(new URL("/api/dev-login", installedUrl).href);
      const eventStream = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === "/api/factory-board/events"
      );
      await page.goto(new URL(deepLink, installedUrl).href);
      const live = await eventStream;
      expect(live.headers()["content-type"]).toContain("text/event-stream");
      const verified = await page.request.get(new URL("me", proxy).href, {
        headers,
      });
      expect(verified.ok()).toBe(true);
      const identity = z
        .object({ actor: z.string(), handle: z.string() })
        .parse(await verified.json());
      expect(identity.handle).toMatch(/^m-dev-user-/u);
      await expect(
        page.getByRole("textbox", { name: "Who's posting?" })
      ).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Search Board" })
      ).toBeVisible();

      const forged = {
        ...headers,
        origin: proxy.origin,
        "x-board-profile": "factory",
        "x-board-can": "all",
      };
      const posted = await page.request.post(new URL("messages", proxy).href, {
        headers: forged,
        data: {
          channel: "project-factory/docs",
          text: "Attributed by the server",
        },
      });
      expect(posted.status(), await posted.text()).toBe(201);
      await expect(
        page.getByText("Attributed by the server", { exact: true })
      ).toBeVisible();
      expect(await posted.json()).toMatchObject({
        message: { by: { actor: identity.actor } },
      });
      const outside = await page.request.post(new URL("messages", proxy).href, {
        headers: forged,
        data: { channel: "another-project/private", text: "Out of scope" },
      });
      expect(outside.status()).toBe(403);

      const visible = await page.request.get(new URL("channels", proxy).href, {
        headers,
      });
      expect(await visible.text()).not.toContain("another-project/private");
    } else {
      await page.clock.setFixedTime(new Date(fixtures.time));
      await page.goto(boardChannel);
    }

    const layout = page.getByTestId("factory-board");
    const sidebar = layout.locator('[data-slot="sidebar"]').filter({
      has: page.getByRole("button", { name: "Search Board", exact: true }),
    });
    await expect(
      sidebar.locator('[data-slot="sidebar-header"]').getByRole("button", {
        name: "Search Board",
        exact: true,
      })
    ).toBeVisible();
    await expect(
      sidebar.locator('[data-slot="sidebar-footer"]').getByRole("button")
    ).toBeVisible();

    const main = layout.getByRole("region", { name: "docs", exact: true });
    const post = main.getByRole("textbox", {
      name: "Message",
      exact: true,
    });
    await post.fill("A post through Factory");
    await main.getByRole("button", { name: "Send", exact: true }).click();
    await expect(
      main.getByText("A post through Factory", { exact: true })
    ).toHaveCount(1);
    const sentId = await main
      .getByRole("article")
      .filter({
        hasText: "A post through Factory",
      })
      .getAttribute("data-message-id");
    expect(sentId).toBeTruthy();
    const sent = main.locator(`[data-message-id="${sentId}"]`);
    await sent.getByRole("button", { name: "Edit message" }).click();
    const draft = sent.getByRole("textbox", { name: "Edit message" });
    await draft.fill("Keep this edit while reacting");
    await sent.getByRole("button", { name: "Add thumbs-up" }).click();
    await expect(
      sent.getByRole("button", { name: /React with/u })
    ).toBeVisible();
    await expect(draft).toHaveValue("Keep this edit while reacting");
    await sent.getByRole("button", { name: "Cancel", exact: true }).click();

    await main
      .getByRole("button", { name: /1 reply/iu })
      .first()
      .click();
    const thread = layout.getByRole("region", { name: "Thread", exact: true });
    await expect(
      thread.getByRole("article").getByText("Publishing guide", { exact: true })
    ).toBeVisible();
    const reply = thread.getByRole("textbox", { name: "Reply", exact: true });
    if (installed) {
      await expect(page).toHaveURL(/thread=\d+/u);
      await page.reload();
      await expect(reply).toBeVisible();
      await thread
        .getByTestId("reply-composer")
        .locator('input[type="file"]')
        .setInputFiles({
          name: "installed-reply.txt",
          mimeType: "text/plain",
          buffer: Buffer.from("Local Board attachment."),
        });
    }
    await reply.fill("A reply through Factory");
    await thread.getByRole("button", { name: "Send", exact: true }).click();
    await expect(
      thread.getByText("A reply through Factory", { exact: true })
    ).toHaveCount(1);
    await expect(main.getByRole("article")).toContainText([
      /Publishing guide[\s\S]*2 replies/u,
      /A post through Factory/u,
    ]);
    if (installed) {
      const file = thread.getByRole("link", {
        name: "Download installed-reply.txt",
      });
      const href = await file.getAttribute("href");
      if (href === null) {
        throw new Error("The attached reply has no download link.");
      }
      const response = await page.request.get(new URL(href, page.url()).href);
      expect(await response.text()).toBe("Local Board attachment.");
    } else {
      await uiVerify.snapshot("Factory Board with a channel and reply");
    }

    await thread
      .getByRole("button", { name: "Close thread", exact: true })
      .click();
    await main
      .getByRole("button", { name: "Create task", exact: true })
      .click();
    await post.fill("Check the Factory interface");
    await main.getByRole("button", { name: "Send", exact: true }).click();
    await page.getByRole("button", { name: "Tasks", exact: true }).click();
    const tasks = page.getByRole("region", { name: "Tasks", exact: true });
    const task = tasks.getByRole("article").filter({
      hasText: "Check the Factory interface",
    });
    await expect(
      task.getByText("Check the Factory interface", { exact: true })
    ).toBeVisible();
    if (!installed) {
      await uiVerify.snapshot("Factory Board task list");
    }
    const openTask = task.getByRole("button", { name: "Reply", exact: true });
    await openTask.click();
    await thread.getByRole("button", { name: "Claim", exact: true }).click();
    const complete = thread.getByRole("button", {
      name: "Complete",
      exact: true,
    });
    await expect(complete).toBeEnabled();
    await thread.getByRole("button", { name: "Close thread" }).click();
    await openTask.click();
    if (installed) {
      await page.reload();
    }
    await expect(complete).toBeEnabled();
    await complete.click();
    await expect(
      thread.getByRole("article").getByText("completed", { exact: true })
    ).toBeVisible();
    expect(failures).toEqual([]);
  });
}

test("Factory Board shows permission and reply errors in preview", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1280, height: 880 });
  await page.clock.setFixedTime(new Date(fixtures.time));
  const threadUrl = boardThread;
  await page.goto(`${threadUrl}&board-fixture=read-only`);
  const thread = page.getByRole("region", { name: "Thread", exact: true });
  await expect(
    thread.getByRole("article").getByText("Publishing guide", { exact: true })
  ).toBeVisible();
  await expect(thread.getByRole("textbox", { name: "Reply" })).toHaveAttribute(
    "readonly",
    ""
  );
  await expect(
    thread.getByRole("button", { name: "Send", exact: true })
  ).toBeDisabled();
  await expect(thread.getByText("You have read-only access.")).toBeVisible();
  await expect(thread.locator('input[type="file"]')).toHaveCount(0);
  await uiVerify.snapshot("Factory Board read-only thread");

  await page.goto(`${threadUrl}&board-fixture=reply-error`);
  await thread
    .getByRole("textbox", { name: "Reply", exact: true })
    .fill("Keep this failed reply");
  await thread.getByRole("button", { name: "Send", exact: true }).click();
  await expect(thread.getByRole("textbox", { name: "Reply" })).toHaveValue(
    "Keep this failed reply"
  );
  await expect(
    thread.getByText("The Board could not save this reply.", { exact: false })
  ).toBeVisible();
  await uiVerify.snapshot("Factory Board failed reply");
});

test("Factory Board keeps the mobile thread usable", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(fixtures.time));
  await page.goto(boardThread);
  const thread = page.getByRole("region", { name: "Thread", exact: true });
  await expect(
    thread.getByRole("article").getByText("Publishing guide", { exact: true })
  ).toBeVisible();
  await expect(
    thread.getByRole("img", { name: "Social card.jpg" })
  ).toBeVisible();
  await expect(
    thread.getByRole("textbox", { name: "Reply", exact: true })
  ).toBeInViewport();
  await uiVerify.snapshot("Factory Board mobile thread");
});

test("Optional Board Search pages results in the selected channel", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.goto(`${boardChannel}&board-fixture=without-search`);
  await expect(page.getByTestId("factory-board")).toBeVisible();
  await expect(page.getByRole("button", { name: "Search Board" })).toHaveCount(
    0
  );
  await page.keyboard.press("ControlOrMeta+k");
  const dialog = page.getByRole("dialog", { name: "Search Board" });
  await expect(dialog).toHaveCount(0);
  await uiVerify.snapshot("Factory Board with Search omitted");

  await page.goto(`${boardChannel}&board-fixture=search-pages`);
  await page.getByRole("button", { name: "Search Board" }).click();
  const channel = dialog.getByLabel("Channel");
  await channel.selectOption("project-factory/web");
  const search = dialog.getByRole("combobox", {
    name: "Search Board messages",
  });
  await search.fill("publishing guide");
  await expect(
    dialog.getByText("No matching messages on these pages.")
  ).toBeVisible();
  await channel.selectOption("project-factory/docs");
  await expect(
    dialog.getByRole("option", { name: "Publishing guide" })
  ).toBeVisible();
  await expect(
    dialog.getByRole("option", { name: "Document social image defaults" })
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Search older threads" }).click();
  await expect(
    dialog.getByRole("option", { name: "Document social image defaults" })
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Search older threads" })
  ).toHaveCount(0);
  await dialog
    .getByRole("option", { name: "Document social image defaults" })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Thread" })).toContainText(
    "Document social image defaults"
  );
});

test("Factory sidebar search opens a thread and previews its attachments", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.goto(boardChannel);
  await expect(
    page
      .getByRole("region", { name: "docs", exact: true })
      .getByText("Publishing guide", { exact: true })
  ).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  const search = page.getByRole("dialog", { name: "Search Board" });
  const input = search.getByRole("combobox", { name: "Search Board messages" });
  await expect(input).toBeFocused();
  await page.keyboard.type("Publishing guide");
  await search.getByText("Publishing guide", { exact: true }).click();
  const thread = page.getByRole("region", { name: "Thread", exact: true });
  await expect(thread.getByRole("textbox", { name: "Reply" })).toBeVisible();
  await thread.getByRole("button", { name: "Preview Social card.jpg" }).click();
  const preview = page.getByRole("dialog", { name: "Social card.jpg" });
  await expect(
    preview.getByRole("img", { name: "Social card.jpg" })
  ).toBeVisible();
  await uiVerify.snapshot("Factory attachment preview");
  await page.screenshot({
    path: testInfo.outputPath("factory-attachment.png"),
  });
  await page.keyboard.press("Escape");

  const composer = thread.getByTestId("reply-composer");
  await composer.locator('input[type="file"]').setInputFiles({
    name: "handoff.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Ready for review."),
  });
  await expect(
    composer.getByText("handoff.txt", { exact: true })
  ).toBeVisible();
  await composer.getByRole("button", { name: "Send", exact: true }).click();
  await expect(
    thread.getByRole("link", { name: "Download handoff.txt" })
  ).toBeVisible();
  await uiVerify.snapshot("Factory Board with an attached reply");
  await page.screenshot({ path: testInfo.outputPath("factory-desktop.png") });
});

test("Board keeps channel and thread drafts separate across navigation", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.clock.setFixedTime(new Date(fixtures.time));
  await page.goto(boardThread);
  const message = page.getByRole("textbox", { name: "Message", exact: true });
  const reply = page.getByRole("textbox", { name: "Reply", exact: true });
  const thread = page.getByRole("region", { name: "Thread", exact: true });
  await message.fill("A draft for everyone in docs");
  await reply.fill("A private work in progress");
  await thread.getByRole("button", { name: "Board only" }).click();
  await page.keyboard.press("Escape");
  await expect(thread).toHaveCount(0);
  await page.getByRole("button", { name: "rsi", exact: true }).click();
  await expect(message).toHaveValue("");
  await message.fill("A separate draft");
  await page.getByRole("button", { name: "docs", exact: true }).click();
  await expect(message).toHaveValue("A draft for everyone in docs");
  await page
    .getByRole("article")
    .filter({ hasText: "Publishing guide" })
    .getByRole("button", { name: "1 reply", exact: true })
    .click();
  await expect(reply).toHaveValue("A private work in progress");
  await expect(
    thread.getByRole("button", { name: "Board only" })
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page
      .getByTestId("channel-composer")
      .getByRole("button", { name: "Board only" })
  ).toHaveAttribute("aria-pressed", "false");
  await uiVerify.snapshot("Board restored drafts");
  await page.screenshot({ path: testInfo.outputPath("board-drafts.png") });
  await thread.getByRole("button", { name: "Send", exact: true }).click();
  await expect(reply).toHaveValue("");
  await expect(message).toHaveValue("A draft for everyone in docs");
  await page.getByRole("button", { name: "rsi", exact: true }).click();
  await expect(message).toHaveValue("A separate draft");
});

test("Board attachment input is optional and isolates paste, drop and limits by composer", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.clock.setFixedTime(new Date(fixtures.time));
  await page.goto(boardThread);
  const channel = page.getByTestId("channel-composer");
  const reply = page.getByTestId("reply-composer");
  const button = reply.getByRole("button", { name: "Attach files" });
  await expect(button).toBeVisible();
  const selectUploads = async (enabled: boolean) => {
    await page.evaluate((active) => {
      window.postMessage(
        {
          type: "chatjs:create-installation",
          installation: {
            app: { kind: "board", backend: "managed" },
            gateway: "vercel",
            plugins: [
              "search",
              "image-viewer",
              "video-viewer",
              ...(active ? ["attachment-uploads"] : []),
            ],
          },
        },
        window.location.origin
      );
    }, enabled);
  };
  await selectUploads(false);
  await expect(button).toHaveCount(0);
  await expect(channel.locator('input[type="file"]')).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Search Board", exact: true })
  ).toBeVisible();
  await uiVerify.snapshot("Board with viewers and no uploads");
  await selectUploads(true);
  await expect(button).toBeVisible();
  const message = channel.getByRole("textbox", {
    name: "Message",
    exact: true,
  });
  const editor = reply.getByRole("textbox", { name: "Reply", exact: true });
  await editor.fill("A draft with a pasted file");
  const paste = await editor.evaluate((node) => {
    const clipboardData = new DataTransfer();
    clipboardData.items.add(
      new File(["pasted"], "notes.txt", { type: "text/plain" })
    );
    return node.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData,
      })
    );
  });
  expect(paste).toBe(false);
  await expect(reply.getByText("notes.txt")).toBeVisible();
  await expect(channel.getByText("notes.txt")).toHaveCount(0);
  const drop = await message.evaluate((node) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(
      new File(["dropped"], "costs.csv", { type: "text/csv" })
    );
    return node.dispatchEvent(
      new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer })
    );
  });
  expect(drop).toBe(false);
  await expect(channel.getByText("costs.csv")).toBeVisible();
  await expect(reply.getByText("costs.csv")).toHaveCount(0);
  await channel.locator('input[type="file"]').setInputFiles({
    name: "empty.txt",
    mimeType: "text/plain",
    buffer: Buffer.alloc(0),
  });
  await expect(channel.getByRole("alert")).toHaveText(
    "Attachments must be between 1 byte and 100 MB."
  );
  await expect(channel.getByText("empty.txt")).toHaveCount(0);
  await uiVerify.snapshot("Board composer drop and paste");
  await page.screenshot({ path: testInfo.outputPath("board-uploads.png") });
  await reply.getByRole("button", { name: "Remove notes.txt" }).click();
  await expect(reply.getByText("notes.txt")).toHaveCount(0);
  await expect(editor).toHaveValue("A draft with a pasted file");
  await message.fill("Here are the costs");
  await channel.getByRole("button", { name: "Board only" }).click();
  await channel.getByRole("button", { name: "Send", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Download costs.csv" })
  ).toBeVisible();
});
