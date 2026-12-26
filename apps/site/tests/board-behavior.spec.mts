import { exerciseBoard } from "./board-journey.mts";
import { expect, test } from "@uiverify/playwright";
import { board } from "@vercel/board";
import { local } from "@vercel/board/backend-local";
import {
  channelPage,
  channelPageSize,
} from "../../board/lib/board/client/channel-page";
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
  await page.goto(`${boardChannel}&board-fixture=without-plugins`);
  await expect(page.getByTestId("board")).toBeVisible();
  await expect(page.getByRole("button", { name: "Search Board" })).toHaveCount(
    0
  );
  await page.keyboard.press("ControlOrMeta+k");
  const dialog = page.getByRole("dialog", { name: "Search Board" });
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByText("Publishing guide", { exact: true }).first()
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Add reaction" })).toHaveCount(
    0
  );
  await uiVerify.snapshot("Board without plugins");
  const jump = page.getByRole("dialog", { name: "Jump to" });
  await expect(jump).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(jump).toBeHidden();
  // The native agent action still opens an addressed draft without any plugins.
  await page
    .getByRole("button", { name: "Ask agent", exact: true })
    .first()
    .click();
  const reply = page.getByRole("textbox", { name: "Reply", exact: true });
  await expect(reply).toHaveValue("@agent ");
  await uiVerify.snapshot("Board agent draft without plugins");
  await reply.fill("@agent:status");
  await page
    .getByRole("button", { name: "Ask agent", exact: true })
    .first()
    .click();
  await expect(reply).toHaveValue("@agent @agent:status");
  await reply.fill("~~~md\n@agent\n~~~");
  await page
    .getByRole("button", { name: "Ask agent", exact: true })
    .first()
    .click();
  await expect(reply).toHaveValue("@agent\n~~~md\n@agent\n~~~");

  await page.goto(`${boardChannel}&board-fixture=search-pages`);
  await page.getByRole("button", { name: "Search Board" }).click();
  const channel = dialog.getByLabel("Channel", { exact: true });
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
  await expect(
    page.getByRole("button", { name: /Syncing to|Board only/u })
  ).toHaveCount(0);
  await page.evaluate(() => {
    window.postMessage(
      {
        type: "chatjs:create-installation",
        installation: {
          app: { kind: "board", backend: "managed" },
          gateway: "vercel",
          plugins: [
            "search",
            "attachment-uploads",
            "image-viewer",
            "video-viewer",
          ],
          eve: ["integration/board-slack"],
        },
      },
      window.location.origin
    );
  });
  await thread.getByRole("button", { name: "Syncing to #engineering" }).click();
  await page.keyboard.press("Escape");
  await expect(thread).toHaveCount(0);
  await page.getByRole("button", { name: "rsi", exact: true }).click();
  await expect(message).toHaveValue("");
  await expect(
    page.getByRole("button", { name: /Syncing to|Board only/u })
  ).toHaveCount(0);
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
      .getByRole("button", { name: "Syncing to #engineering" })
  ).toHaveAttribute("aria-pressed", "false");
  await uiVerify.snapshot("Board restored drafts");
  await page.screenshot({ path: testInfo.outputPath("board-drafts.png") });
  await thread.getByRole("button", { name: "Send", exact: true }).click();
  await expect(reply).toHaveValue("");
  await expect(
    thread.getByRole("button", { name: "Syncing to #engineering" })
  ).toBeVisible();
  await expect(message).toHaveValue("A draft for everyone in docs");
  await page.keyboard.press("Escape");
  await page
    .getByRole("article")
    .filter({ hasText: "Document social image defaults" })
    .getByRole("button", { name: "Reply", exact: true })
    .click();
  await expect(
    thread.getByRole("textbox", { name: "Reply", exact: true })
  ).toBeVisible();
  await expect(
    thread.getByRole("button", { name: /Syncing to|Board only/u })
  ).toHaveCount(0);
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
  await expect(
    channel.getByRole("button", { name: /Syncing to|Board only/u })
  ).toHaveCount(0);
  await channel.getByRole("button", { name: "Send", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Download costs.csv" })
  ).toBeVisible();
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
  await reply.press("Backspace");
  await reply.pressSequentially("(today) about release notes");
  await page.keyboard.press("Enter");
  await expect(
    page.getByText("Ask @ada(today) about release notes", { exact: true })
  ).toBeVisible();
  const sent = page
    .getByRole("article")
    .filter({ hasText: "Ask @ada(today) about release notes" })
    .last();
  const actions = sent.getByRole("button", { name: "Message actions" });
  await actions.click();
  await page.getByRole("menuitem", { name: "Copy text" }).click();
  await expect
    .poll(
      async () =>
        await page.evaluate(async () => await navigator.clipboard.readText())
    )
    .toBe("Ask @ada(today) about release notes");
  await actions.click();
  await page.getByRole("menuitem", { name: "Edit message" }).click();
  const edit = sent.getByRole("textbox", { name: "Edit message" });
  await expect(edit).toHaveValue("Ask @ada(today) about release notes");
  await uiVerify.snapshot("Board edits public mentions");
  await edit.fill("Ask @ada(today) about release notes please");
  await sent.getByRole("button", { name: "Save", exact: true }).click();
  await expect(sent).toContainText(
    "Ask @ada(today) about release notes please"
  );
  await reply.fill("Email ada@example.com");
  await expect(menu).toHaveCount(0);
  await page.getByRole("button", { name: "Search Board" }).click();
  const search = page.getByRole("dialog", { name: "Search Board" });
  await search
    .getByRole("combobox", { name: "Search Board messages" })
    .fill("@ada");
  await expect(search).toContainText("Ask @ada(today) about release notes");
  await expect(search).not.toContainText("board:client:");
  await uiVerify.snapshot("Board searches public mentions");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  await page.getByPlaceholder("Find in threads").fill("@ada");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(
    page.getByRole("button", {
      name: "Matching reply · Ask @ada(today) about release notes",
    })
  ).toBeVisible();
  await uiVerify.snapshot("Board filters by mention");
});

test("Board preserves a former member mention when editing nearby text", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.clock.setFixedTime(new Date(fixtures.time));
  await page.goto(boardThread);
  const reply = page.getByRole("textbox", { name: "Reply", exact: true });
  await reply.fill("Ask @[workspace+m-fran-0123456789abcdef] for notes");
  await reply.press("Enter");
  const sent = page
    .getByRole("article")
    .filter({ hasText: "Ask Former member for notes" })
    .last();
  await sent.getByRole("button", { name: "Message actions" }).click();
  await page.getByRole("menuitem", { name: "Edit message" }).click();
  const editor = page.getByRole("textbox", { name: "Edit message" });
  await expect(editor).toHaveValue("Ask @[Member 1] for notes");
  await uiVerify.snapshot("Board edits an unavailable mention");
  await editor.screenshot({ path: testInfo.outputPath("former-mention.png") });
  await editor.fill("Ask @[Member 1] for release notes");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const updated = page
    .getByRole("article")
    .filter({ hasText: "Ask Former member for release notes" })
    .last();
  await updated.getByRole("button", { name: "Message actions" }).click();
  await page.getByRole("menuitem", { name: "Edit message" }).click();
  await expect(editor).toHaveValue("Ask @[Member 1] for release notes");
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
  const details = page.getByRole("button", { name: /^Channel details for #/u });
  await details.click();
  const dialog = page.getByRole("dialog", { name: /^# /u });
  await expect(dialog.getByRole("textbox")).toHaveCount(0);
  await expect(dialog.getByText("No topic yet")).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: /pin|sidebar|follow/iu })
  ).toHaveCount(0);
  await uiVerify.snapshot("Board channel details");
  await page.screenshot({ path: testInfo.outputPath("board-channel.png") });
  await dialog.getByRole("button", { name: "Edit channel name" }).click();
  await dialog.getByLabel("Channel name").fill("Documentation");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("heading")).toContainText("Documentation");
  await dialog.getByRole("button", { name: "Edit topic" }).click();
  await dialog.getByLabel("Topic").fill("Publishing guides and release notes");
  await uiVerify.snapshot("Board edits one channel field");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(
    dialog.getByText("Publishing guides and release notes")
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("heading", { name: "Documentation", exact: true })
  ).toBeVisible();
  await expect(
    page.getByText("Publishing guides and release notes", { exact: true })
  ).toBeVisible();
  await expect(
    page.getByPlaceholder("Message #Documentation or mention @agent…")
  ).toBeVisible();
  await page.getByRole("button", { name: "Search Board" }).click();
  const filter = page
    .getByRole("dialog", { name: "Search Board" })
    .getByLabel("Channel", { exact: true });
  await expect(filter).toHaveValue("workspace/docs");
  await expect(filter.locator("option:checked")).toHaveText("#Documentation");
  await uiVerify.snapshot("Search in a renamed Board channel");
  await page.screenshot({
    path: testInfo.outputPath("board-channel-search.png"),
  });
  await page.keyboard.press("Escape");
  const link = page.getByRole("button", { name: "Documentation", exact: true });
  const actions = page.getByRole("button", {
    name: "Actions for #Documentation",
  });
  await actions.click();
  await page.getByRole("menuitem", { name: "Pin to top", exact: true }).click();
  await expect(link.locator("svg")).toBeVisible();
  await link.click({ button: "right" });
  await expect(
    page.getByRole("menuitem", { name: "Unpin from top" })
  ).toBeVisible();
  await uiVerify.snapshot("Board sidebar channel actions");
  await page.getByRole("menuitem", { name: "Hide from sidebar" }).click();
  await expect(link).not.toBeVisible();
  await page.getByText("Hidden channels (1)").click();
  await expect(link).toBeVisible();
  await actions.click();
  await page.getByRole("menuitem", { name: "Show in sidebar" }).click();
  await expect(page.getByText("Hidden channels (1)")).toHaveCount(0);
  await actions.click();
  await page.getByRole("menuitem", { name: "Follow in Inbox" }).click();
  await expect(
    page.getByRole("button", { name: "Following", exact: true })
  ).toBeVisible();
  await actions.click();
  await page.getByRole("menuitem", { name: "View channel details" }).click();
  await expect(
    dialog.getByText("Publishing guides and release notes")
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await dialog.getByRole("button", { name: "Edit topic" }).click();
  await dialog.getByLabel("Topic").fill("Discard me");
  await uiVerify.snapshot("Board mobile channel edit");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(
    dialog.getByText("Publishing guides and release notes")
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Following", exact: true })
  ).toBeVisible();
});

test("Board queue filters, creation and dependency navigation work on a phone", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/create/preview?item=preview-board-tasks");
  const queue = page.getByRole("region", { name: "Tasks", exact: true });
  await queue.getByRole("button", { name: "Filter", exact: true }).click();
  await page.getByRole("menuitem", { name: "Status", exact: true }).click();
  await page.getByRole("menuitem", { name: /^waiting$/iu }).click();
  await queue.getByRole("button", { name: "New task" }).click();
  const dialog = page.getByRole("dialog", { name: "New task" });
  await dialog.getByLabel("Task prerequisite").selectOption("4");
  await dialog.getByLabel("Task assignee").selectOption({ index: 1 });
  await dialog.getByLabel("Task title").fill("Review launch draft");
  await dialog
    .getByLabel("Task description")
    .fill("Confirm the final headline");
  await expect(dialog.getByLabel("Task prerequisite")).toBeInViewport({
    ratio: 0.95,
  });
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("mobile-dialog.png"),
  });
  await uiVerify.snapshot("Board mobile task creation");
  await dialog
    .getByRole("button", { name: "Create task", exact: true })
    .click();
  const row = queue.getByRole("button", { name: /Review launch draft/u });
  await expect(row).toContainText("Needs #4");
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("mobile-list.png"),
  });
  await uiVerify.snapshot("Board mobile waiting tasks and creation");
  await row.click();
  const panel = page.getByRole("region", { name: "Thread", exact: true });
  const dependency = panel.getByRole("button", {
    name: /Choose a title wrapping rule/u,
  });
  await expect(dependency).toContainText("blocked");
  await dependency.click();
  await expect(
    panel.getByRole("group", { name: "Task", exact: true })
  ).toContainText("blocked");
  await uiVerify.snapshot("Board mobile blocked task");
  await panel.getByRole("button", { name: "Close thread" }).click();
  await expect(
    queue.getByRole("button", { name: "Remove Status filter" })
  ).toHaveText(/waiting/iu);
});

test("Board jump works without plugins and Inbox wakes snoozed messages", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.goto(`${boardChannel}&board-fixture=without-plugins`);
  await page.getByRole("button", { name: /Jump to/u }).click();
  await page.getByRole("option", { name: "Inbox", exact: true }).click();
  const list = page.getByRole("region", { name: "Inbox", exact: true });
  await list.getByRole("button", { name: "unread", exact: true }).click();
  const row = list.getByRole("button", { name: /Choose a title/u });
  await expect(row).toBeVisible();
  await page.clock.install();
  await list.getByLabel("Inbox actions").selectOption("1");
  await expect(row).toHaveCount(0);
  await list.getByRole("button", { name: "snoozed", exact: true }).click();
  await expect(row).toContainText("Until");
  await page.clock.fastForward(3_601_000);
  await list.getByRole("button", { name: "all", exact: true }).click();
  await expect(row).toContainText("1 unread");
  await row.click();
  await page.getByRole("button", { name: "Keep unread" }).click();
  await expect(row).toContainText("1 unread");
});

test("Board search targets the matching reply and follows stay scoped", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.goto(boardChannel);
  const follow = page.getByRole("button", { name: "Follow", exact: true });
  await expect(follow).toHaveAccessibleDescription(/channel.*Inbox/u);
  await follow.click();
  await expect(
    page.getByRole("button", { name: "Following", exact: true })
  ).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({
    path: testInfo.outputPath("following.png"),
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Search Board" }).click();
  const dialog = page.getByRole("dialog", { name: "Search Board" });
  await expect(dialog.getByText("Jump to", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Channels", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Recent threads")).toHaveCount(0);
  const input = dialog.getByRole("combobox", { name: "Search Board messages" });
  await expect(input).toBeFocused();
  await input.fill("new template");
  await expect(dialog.locator("mark")).toHaveText("new template");
  await dialog
    .getByLabel("Channel", { exact: true })
    .selectOption("workspace/");
  await input.fill("guide");
  await expect(dialog.locator("mark")).toHaveCount(2);
  await uiVerify.snapshot("Board highlighted message matches");
  await page.screenshot({
    path: testInfo.outputPath("search.png"),
    animations: "disabled",
  });
  await dialog.getByRole("button", { name: "Clear" }).click();
  await expect(input).toBeFocused();
  await input.fill("WITHOUT A COVER");
  const result = page.getByRole("option", { name: /Publishing guide/u });
  await expect(result.locator("mark")).toHaveText("without a cover");
  await expect(result).toContainText("Reply in #docs");
  await page.setViewportSize({ width: 390, height: 844 });
  await uiVerify.snapshot("Board mobile reply search");
  await page.screenshot({
    path: testInfo.outputPath("search-mobile.png"),
    animations: "disabled",
  });
  await input.press("Enter");
  await page.setViewportSize({ width: 1440, height: 920 });
  const reader = page.getByRole("region", { name: "Thread", exact: true });
  await expect(reader.locator("article.bg-accent")).toContainText(
    "without a cover"
  );
  await expect(
    reader.getByRole("button", { name: "Follow", exact: true })
  ).toBeEnabled();
  await uiVerify.snapshot("Board matched reply and channel follow");
});

test("Scheduled overview cancels a recurring post and message actions edit labels", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.goto(boardChannel);
  const draft = page.getByRole("textbox", { name: "Message", exact: true });
  const scheduled = page.getByRole("button", {
    name: "Scheduled",
    exact: true,
  });
  await expect(draft).toBeVisible();
  await expect(scheduled).toHaveCount(0);
  await draft.fill("Review daily notes");
  await page.getByRole("button", { name: "Schedule message" }).click();
  await page.getByRole("button", { name: "In 1 hour", exact: true }).click();
  await page.getByLabel("Repeat").selectOption("24h");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Scheduled messages (1)")).toBeVisible();
  await scheduled.click();
  await expect(page.getByText("Review daily notes")).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByText("No scheduled messages.")).toBeVisible();
  await expect(scheduled).toHaveCount(0);
  await page.getByRole("button", { name: "Show history" }).click();
  await expect(page.getByText("Review daily notes")).toBeVisible();
  await expect(scheduled).toHaveCount(0);
  await uiVerify.snapshot("Board scheduled history without pending messages");
  await page.getByRole("button", { name: "docs", exact: true }).click();
  await draft.fill("Update release notes");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  const post = page
    .getByRole("article")
    .filter({ hasText: "Update release notes" });
  await post.getByRole("button", { name: "Message actions" }).click();
  await page.getByRole("menuitem", { name: "Edit labels" }).click();
  await post.getByLabel("Labels").fill("team=docs");
  await post.getByRole("button", { name: "Save labels" }).click();
  await expect(post.getByText("team=docs")).toBeVisible();
});

test("Board anchors older channel pages and jumps back to the latest post", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1250, height: 760 });
  await page.goto(`${boardChannel}&board-fixture=long-channel`);
  const latest = page.getByText("Channel update 50", { exact: true });
  const anchor = page.getByText("Channel update 11", { exact: true });
  await expect(latest).toBeInViewport();
  await expect(anchor).not.toBeInViewport();
  const earlier = page.getByRole("button", { name: "Load earlier threads" });
  await earlier.scrollIntoViewIfNeeded();
  const jump = page.getByRole("button", { name: "Jump to latest" });
  await expect(jump).toBeVisible();
  const offset = async () =>
    await anchor.evaluate((node) => node.getBoundingClientRect().top);
  const before = await offset();
  await earlier.click();
  await expect(
    page.getByText("Channel update 1", { exact: true })
  ).toBeAttached();
  await expect
    .poll(async () => Math.abs((await offset()) - before))
    .toBeLessThan(2);
  await expect(latest).not.toBeInViewport();
  await jump.click();
  await expect(latest).toBeInViewport();
  await expect(jump).toBeHidden();
});

test("Tasks keeps one draft while changing channels and filters by status", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 1024, height: 810 });
  await page.goto("/create/preview?item=preview-board-tasks");
  const queue = page.getByRole("region", { name: "Tasks", exact: true });
  const task = queue.getByRole("button", {
    name: /Choose a title wrapping rule/u,
  });
  await expect(task).toBeVisible();
  await expect(queue.getByRole("textbox")).toHaveCount(0);
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("desktop-queue.png"),
  });
  await page.keyboard.press("c");
  const dialog = page.getByRole("dialog", { name: "New task" });
  const title = dialog.getByLabel("Task title");
  await title.fill("Check launch docs");
  await dialog.getByLabel("Destination channel").selectOption("workspace/web");
  await expect(title).toHaveValue("Check launch docs");
  await page.keyboard.press("Escape");
  await queue.getByRole("button", { name: "New task" }).click();
  await expect(title).toHaveValue("Check launch docs");
  await expect(dialog.getByLabel("Destination channel")).toHaveValue(
    "workspace/web"
  );
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("desktop-dialog.png"),
  });
  await uiVerify.snapshot("Board new task with a restored draft");
  await title.press("Control+Enter");
  await expect(dialog).toHaveCount(0);
  await expect(
    queue.getByRole("button", { name: /Check launch docs/u })
  ).toBeVisible();
  await queue.getByRole("button", { name: "Filter", exact: true }).click();
  await page.getByRole("menuitem", { name: "Status", exact: true }).hover();
  const blocked = page.getByRole("menuitem", { name: /^blocked$/iu });
  await expect(blocked).toBeVisible();
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("desktop-filter.png"),
  });
  await uiVerify.snapshot("Board task status filter");
  await blocked.click();
  await expect(task).toBeVisible();
  await expect(queue.getByText("Check launch docs")).toHaveCount(0);
  await queue.getByRole("button", { name: "Remove Status filter" }).click();
  await expect(queue.getByText("Check launch docs")).toBeVisible();
});
test("Activity opens the channel thread and keeps replies in the side pane", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(boardChannel);
  await page.getByRole("button", { name: "Activity", exact: true }).click();
  const feed = page.getByRole("region", { name: "Activity", exact: true });
  const row = feed.getByRole("button", { name: /Publishing guide/u });
  await expect(row).toBeVisible();
  await expect(feed.getByRole("textbox")).toHaveCount(0);
  await expect(feed.getByLabel("Destination channel")).toHaveCount(0);
  await row.click();
  const thread = page.getByRole("region", { name: "Thread", exact: true });
  const reply = thread.getByRole("textbox", { name: "Reply", exact: true });
  await reply.fill("Use the fallback cover");
  await expect(feed).toBeVisible();
  await page.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("activity.png"),
  });
  await uiVerify.snapshot("Board activity beside the shared thread");
  await thread.getByRole("button", { name: "Send", exact: true }).click();
  await expect(feed.getByText("Use the fallback cover")).toBeVisible();
  await thread.getByRole("button", { name: "Close thread" }).click();
  await page.getByRole("button", { name: "docs", exact: true }).click();
  const post = page
    .getByRole("article")
    .filter({ hasText: "Publishing guide" });
  await post.getByRole("button", { name: /replies/u }).click();
  await expect(thread.getByText("Use the fallback cover")).toBeVisible();
});
