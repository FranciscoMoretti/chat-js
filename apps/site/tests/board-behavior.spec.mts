import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { exerciseBoard } from "./board-journey.mts";
import { expect, test } from "@uiverify/playwright";
import { board } from "@vercel/board";
import { local } from "@vercel/board/backend-local";
import {
  channelPage,
  channelPageSize,
} from "../../board/components/board/channel-page";
import fixtures from "../components/create-preview/board-preview-fixtures.mts";

const boardChannel = "/create/preview?item=preview-board-channel";
const boardThread = "/create/preview?item=preview-board-thread";
test.use({ actionTimeout: 8000 });

const opaqueMessageId = (id: string) => `msg_${id.padStart(6, "0")}`;

test("Board keeps channel posts in place across replies and older pages", async ({
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  const backend = local({ memory: true });
  const service = board({ backend });
  const channel = "rsi";
  const read = async (before?: string) =>
    await service.threads({ channel, before, limit: channelPageSize });
  try {
    const welcome = await service.post(channel, "Welcome to Board");
    const next = await service.post(channel, "yo");
    await service.reply(welcome.id, "hello");
    const initial = await channelPage(read, null);
    expect(initial.threads.map(({ message }) => message.text)).toEqual([
      "Welcome to Board",
      "yo",
    ]);
    expect(initial.threads[0]?.replies).toBe(1);

    const recent = [next.id];
    while (recent.length < channelPageSize) {
      // Post sequentially so the expected order is the actual write order.
      // oxlint-disable-next-line eslint/no-await-in-loop
      const post = await service.post(channel, `Post ${recent.length}`);
      recent.push(post.id);
    }
    await service.reply(welcome.id, "another reply");
    const latest = await channelPage(read, null);
    expect(latest.threads.map(({ message }) => message.id)).toEqual(recent);
    expect(latest.older).not.toBeNull();
    const earlier = await channelPage(read, latest.older);
    expect(earlier.threads).toMatchObject([
      { message: { id: welcome.id }, replies: 2 },
    ]);
    expect(earlier.older).toBeNull();

    // An edit must not promote an older root when timestamps tie at the boundary.
    await service.edit(welcome.id, "Edited welcome");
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

test("Create preview posts, replies and creates a task in the Board UI", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  const failures: string[] = [];
  page.on("pageerror", ({ message }) => failures.push(message));
  await page.clock.setFixedTime(new Date(fixtures.time));
  await page.goto(boardChannel);
  await exerciseBoard(page, async (label) => {
    await uiVerify.snapshot(label);
  });
  expect(failures).toEqual([]);
});

test("Board shows permission and reply errors in preview", async ({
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
  await uiVerify.snapshot("Board read-only thread");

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
  await uiVerify.snapshot("Board failed reply");
});

test("Board keeps the mobile thread usable", async ({ page, uiVerify }) => {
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
  await uiVerify.snapshot("Board mobile thread");
});

test("Optional Board Search pages results in the selected channel", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.goto(`${boardChannel}&board-fixture=without-search`);
  await expect(page.getByTestId("board")).toBeVisible();
  await expect(page.getByRole("button", { name: "Search Board" })).toHaveCount(
    0
  );
  await page.keyboard.press("ControlOrMeta+k");
  const dialog = page.getByRole("dialog", { name: "Search Board" });
  await expect(dialog).toHaveCount(0);
  await uiVerify.snapshot("Board with Search omitted");

  await page.goto(`${boardChannel}&board-fixture=search-pages`);
  await page.getByRole("button", { name: "Search Board" }).click();
  const channel = dialog.getByLabel("Channel");
  await channel.selectOption("workspace/web");
  const search = dialog.getByRole("combobox", {
    name: "Search Board messages",
  });
  await search.fill("publishing guide");
  await expect(
    dialog.getByText("No matching messages on these pages.")
  ).toBeVisible();
  await channel.selectOption("workspace/docs");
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

test("Board sidebar search opens a thread and previews its attachments", async ({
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
  await uiVerify.snapshot("Board attachment preview");
  await page.screenshot({
    path: testInfo.outputPath("board-attachment.png"),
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
  await uiVerify.snapshot("Board with an attached reply");
  await page.screenshot({ path: testInfo.outputPath("board-desktop.png") });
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

test("Board image gallery scopes images and replies to the active channel with or without Image Viewer", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.clock.setFixedTime(new Date(fixtures.time));
  await page.goto(boardChannel);
  await expect(
    page.getByText("Publishing guide", { exact: true })
  ).toBeVisible();
  const select = async (plugins: string[]) => {
    await page.evaluate((selected) => {
      window.postMessage(
        {
          type: "chatjs:create-installation",
          installation: {
            app: { kind: "board", backend: "managed" },
            gateway: "vercel",
            plugins: selected,
          },
        },
        window.location.origin
      );
    }, plugins);
  };
  const button = page.getByRole("button", { name: "Channel images" });
  const gallery = page.getByRole("dialog", { name: "Channel images" });
  await expect(button).toHaveCount(0);
  await select(["image-gallery"]);
  await button.click();
  const download = gallery.getByRole("link", {
    name: "Download Social card.jpg",
  });
  await expect(download).toBeVisible();
  await expect(gallery.getByRole("link")).toHaveCount(1);
  await expect(gallery.getByRole("button", { name: /Preview/u })).toHaveCount(
    0
  );
  const downloading = page.waitForEvent("download");
  await download.click();
  const saved = await downloading;
  expect(saved.suggestedFilename()).toBe("Social card.jpg");
  const original = new URL(
    "../public/create/samples/flowers.jpg",
    import.meta.url
  );
  const downloaded = await readFile(await saved.path());
  expect(downloaded.equals(await readFile(original))).toBe(true);
  await gallery
    .getByRole("button", { name: "Open thread for Social card.jpg" })
    .click();
  const reply = page.getByTestId("reply-composer");
  await expect(reply).toBeVisible();
  await select(["image-gallery", "image-viewer", "attachment-uploads"]);
  await reply
    .locator('input[type="file"]')
    .setInputFiles(fileURLToPath(original));
  await reply
    .getByRole("textbox", { name: "Reply", exact: true })
    .fill("One more photo");
  await reply.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("One more photo")).toBeVisible();
  await button.click();
  await expect(
    gallery.getByRole("link", { name: "Download flowers.jpg" })
  ).toBeVisible();
  await expect(download).toBeVisible();
  await uiVerify.snapshot("Board channel images");
  await page.screenshot({ path: testInfo.outputPath("board-gallery.png") });
  await gallery
    .getByRole("button", { name: "Preview Social card.jpg" })
    .click();
  const viewer = page.getByRole("dialog", { name: "Social card.jpg" });
  await expect(
    viewer.getByRole("img", { name: "Social card.jpg" })
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(viewer).not.toBeVisible();
  await expect(gallery).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(gallery).not.toBeVisible();
  await expect(reply).toBeVisible();
  await page.getByRole("button", { name: "rsi", exact: true }).click();
  await button.click();
  await expect(
    gallery.getByText("No images in this channel yet.")
  ).toBeVisible();
  await expect(gallery.getByRole("link")).toHaveCount(0);
});

test("Board completes mentions in the current editor and keeps the thread open on Escape", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.clock.setFixedTime(new Date(fixtures.time));
  await page.goto(boardThread);
  const reply = page.getByRole("textbox", { name: "Reply", exact: true });
  await reply.fill("Ask @");
  const menu = page.getByRole("group", { name: "Mention a member" });
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(reply).toBeVisible();
  await reply.fill("Ask @ad");
  await expect(menu.getByRole("button")).toHaveCount(1);
  await uiVerify.snapshot("Board reply mentions");
  await page.screenshot({ path: testInfo.outputPath("board-mentions.png") });
  await page.keyboard.press("Enter");
  await expect(reply).toHaveValue("Ask @ada ");
  await reply.pressSequentially("about release notes");
  await page.keyboard.press("Enter");
  await expect(
    page.getByText("Ask @ada about release notes", { exact: true })
  ).toBeVisible();
  await reply.fill("Email ada@example.com");
  await expect(menu).toHaveCount(0);
});

test("Board assigns a task and schedules a thread reminder", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.clock.setFixedTime(new Date(fixtures.time));
  await page.goto(boardChannel);
  const main = page.getByRole("region", { name: "docs", exact: true });
  await main.getByRole("button", { name: "Create task", exact: true }).click();
  await main
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("Prepare release notes");
  await main.getByRole("button", { name: "Send", exact: true }).click();
  const post = main
    .getByRole("article")
    .filter({ hasText: "Prepare release notes" });
  await post.getByRole("button", { name: "Reply", exact: true }).click();
  const thread = page.getByRole("region", { name: "Thread", exact: true });
  await thread.getByRole("button", { name: "Task details" }).click();
  await thread.getByLabel("Assigned to").selectOption({ label: "Agent" });
  await expect(
    thread.getByText("Agent", { exact: true }).first()
  ).toBeVisible();
  await thread.getByRole("button", { name: "Schedule message" }).click();
  await thread.getByRole("button", { name: "Remind thread in 1 hour" }).click();
  await thread.getByRole("button", { name: "Send", exact: true }).click();
  await thread.getByText("Scheduled messages (1)").click();
  await expect(
    thread.getByText("Reminder to follow up on this thread.")
  ).toBeVisible();
  await uiVerify.snapshot(
    "Board task assignment, history and scheduled reminder"
  );
  await page.screenshot({ path: testInfo.outputPath("board-task.png") });
});

test("Board inbox tracks unread items and opens the right thread", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1320, height: 800 });
  await page.clock.setFixedTime(new Date(fixtures.time));
  await page.goto(boardChannel);
  const inbox = page.getByRole("button", { name: /Inbox/u });
  await inbox.click();
  const list = page.getByRole("region", { name: "Inbox", exact: true });
  await expect(list.getByText("1 unread")).toBeVisible();
  await uiVerify.snapshot("Board inbox with a new reply");
  await page.screenshot({ path: testInfo.outputPath("board-inbox.png") });
  await list
    .getByRole("button", { name: /Choose a title wrapping rule/u })
    .click();
  await expect(
    page.getByRole("region", { name: "Thread", exact: true })
  ).toBeVisible();
  await list.getByRole("button", { name: "Mark unread", exact: true }).click();
  await expect(list.getByText("1 unread")).toBeVisible();
});

test("Board keeps stable links and lets owners organize channel details", async ({
  page,
  uiVerify,
}, testInfo) => {
  await page.goto(boardChannel);
  const settings = page.getByRole("button", { name: "Channel settings" });
  await settings.click();
  const dialog = page.getByRole("dialog", { name: "Channel settings" });
  await dialog.getByLabel("Display name").fill("Documentation");
  await dialog.getByLabel("Topic").fill("Publishing guides and release notes");
  await dialog.getByLabel("In my sidebar").selectOption("pinned");
  await uiVerify.snapshot("Board channel settings");
  await page.screenshot({ path: testInfo.outputPath("board-channel.png") });
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(
    page.getByRole("heading", { name: "Documentation", exact: true })
  ).toBeVisible();
  await expect(
    page.getByText("Publishing guides and release notes", { exact: true })
  ).toBeVisible();
  await expect(page.getByPlaceholder("Message #Documentation…")).toBeVisible();
  await page.getByRole("button", { name: "Search Board" }).click();
  const filter = page
    .getByRole("dialog", { name: "Search Board" })
    .getByLabel("Channel");
  await expect(filter).toHaveValue("workspace/docs");
  await expect(filter.locator("option:checked")).toHaveText("#Documentation");
  await uiVerify.snapshot("Search in a renamed Board channel");
  await page.screenshot({
    path: testInfo.outputPath("board-channel-search.png"),
  });
  await page.keyboard.press("Escape");
  await settings.click();
  await dialog.getByLabel("In my sidebar").selectOption("hidden");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  const link = page.getByRole("button", { name: "Documentation", exact: true });
  await expect(link).not.toBeVisible();
  await page.getByText("Hidden channels (1)").click();
  await expect(link).toBeVisible();
});
