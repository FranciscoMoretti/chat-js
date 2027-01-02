import {
  applicationIds,
  supportsDesktop,
  webApplicationIds,
  applications,
} from "../../../packages/registry/applications";
import sitePackage from "../package.json" with { type: "json" };
import { boardMark, chatMark } from "@chatjs/brand/identity";
import { expect, test } from "@uiverify/playwright";
import type { Locator, Page } from "playwright/test";
import { readFile } from "node:fs/promises";
import {
  parseEveCatalog,
  parseSkillsCatalog,
} from "../../../packages/registry/eve-catalog";
import catalogFixture from "./eve-catalog.fixture.json" with { type: "json" };
import {
  decodePreset,
  DEFAULT_PRESET_CONFIG,
  encodePreset,
} from "shadcn/preset";
import {
  decodeAppPreset,
  encodeAppPreset,
} from "../../../packages/registry/app-preset";
import fixtures from "../components/create-preview/board-preview-fixtures.mts";

const publishedCli = `chat-js@${sitePackage.config.publishedCliVersion}`;

const createPreview = (page: Page) =>
  page.frameLocator('iframe[title="Preview"]');

// Both previews share the Site origin, where /icon.svg belongs to the framework.
const expectAppIcon = async (header: Locator, app: "chat" | "board") => {
  const icon = header.locator("img");
  await expect(icon).toBeVisible();
  const expected = await readFile(
    new URL(`../../${app}/app/icon.svg`, import.meta.url),
    "utf-8"
  );
  await expect
    .poll(
      async () =>
        await icon.evaluate((image: HTMLImageElement) => image.naturalWidth)
    )
    .toBeGreaterThan(0);
  const source = await icon.evaluate(async (image: HTMLImageElement) => {
    const response = await fetch(image.currentSrc);
    return await response.text();
  });
  expect(source).toBe(expected);
};

const showExample = async (page: Page, title: string) => {
  await page
    .getByRole("button", { name: `Show ${title} in preview`, exact: true })
    .click();
};

const commandSelection = (command: string | null) =>
  decodeAppPreset(
    /--app-preset (?<code>agent1_[A-Za-z0-9_-]+)/u.exec(command ?? "")?.groups
      ?.code ?? ""
  );

const configurationUrl = async (page: Page, expectedState: string) => {
  await expect.poll(() => page.url()).toContain(expectedState);
  return page.url();
};

for (const id of webApplicationIds) {
  test(`${id} exports its own app selection`, async ({
    page,
    uiVerify,
  }, testInfo) => {
    uiVerify.disableAutoSnapshot();
    await page.setViewportSize({ width: 1440, height: 920 });
    await page.goto(`/create?ui=${id}`);
    await expect(
      page.getByRole("radio", { name: applications[id].label, exact: true })
    ).toBeChecked();
    if (id === "chat" || id === "board") {
      await expect(
        page.locator(`label[for="app-ui-${id}"] svg path`).first()
      ).toHaveAttribute("d", id === "chat" ? chatMark.path : boardMark.path);
    }
    const desktop = page.getByRole("checkbox", {
      name: "Electron desktop app",
    });
    const signIn = page.getByRole("region", { name: "Authentication" });
    await expect(signIn).toHaveCount(0);
    await uiVerify.snapshot(`${id} web interface and platform choices`);
    const canUseDesktop = supportsDesktop(applications[id]);
    if (canUseDesktop) {
      await expect(
        page
          .getByRole("region", { name: "Platforms" })
          .getByRole("checkbox", { name: "Electron desktop app" })
      ).toHaveCount(1);
      await expect(desktop).not.toBeChecked();
      await desktop.check();
      await expect(desktop).toBeChecked();
      if (id === "board") {
        await expect(page.getByLabel("Desktop window preview")).toBeVisible();
      }
      await desktop.scrollIntoViewIfNeeded();
      await uiVerify.snapshot(`${id} desktop feature`);
      await page.screenshot({
        path: testInfo.outputPath("desktop-platform.png"),
      });
    } else {
      await expect(desktop).toHaveCount(0);
    }
    await page.getByRole("tab", { name: "Features", exact: true }).click();
    await expect(desktop).toHaveCount(0);
    await expect(signIn).toHaveCount(0);
    await expect(
      page.getByRole("group", { name: "Sign-in methods" })
    ).toHaveCount(0);
    if (!["chat", "board"].includes(id)) {
      await uiVerify.snapshot(`${id} configuration`);
      await page.screenshot({ path: testInfo.outputPath("starter.png") });
    }
    await page.getByRole("tab", { name: "Setup", exact: true }).click();
    await page.getByRole("link", { name: "Authentication" }).click();
    await expect(
      signIn.getByRole("checkbox", { name: "GitHub OAuth" })
    ).toBeChecked();
    await uiVerify.snapshot(`${id} authentication in Setup`);
    await page.getByRole("button", { name: "Get Code", exact: true }).click();
    const command = page.getByTestId("create-command");
    await expect(command).toContainText(`${publishedCli} create my-${id}`);
    await expect(command).toContainText("--app-preset");
    const selection = commandSelection(await command.textContent());
    expect(selection.app?.kind ?? "chat").toBe(id);
    expect(selection.targets).toEqual(canUseDesktop ? ["electron"] : undefined);
    expect(selection.plugins).not.toContain("desktop");
  });
}

test("Chat app controls use the selected icon library", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  const preset = encodePreset({
    ...DEFAULT_PRESET_CONFIG,
    iconLibrary: "tabler",
  });
  await page.goto(`/create/preview?item=preview-02&preset=${preset}`);
  const chat = page.getByTestId("chat-preview");
  await expect(chat.getByText("Chat", { exact: true }).first()).toBeVisible();
  await expectAppIcon(chat.locator('[data-slot="sidebar-header"]'), "chat");
  await expect(
    chat.getByRole("link", { name: /^New Chat/u }).locator("svg")
  ).toHaveClass(/tabler-icon-plus/u);
  await expect(
    chat.getByRole("button", { name: "Send", exact: true }).locator("svg")
  ).toHaveClass(/tabler-icon-arrow-up/u);
  await uiVerify.snapshot("Chat app icons use Tabler");
});

test("Create appends messages to the bottom of the Board channel", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.clock.setFixedTime(new Date(fixtures.time));
  await page.goto("/create?tab=appearance&ui=board&item=preview-board-channel");

  const preview = createPreview(page);
  await expectAppIcon(preview.locator('[data-slot="sidebar-header"]'), "board");
  await preview.getByRole("button", { name: "rsi", exact: true }).click();
  const channel = preview.getByRole("region", {
    name: "rsi",
    exact: true,
  });
  const messages = channel.getByRole("article");
  const composer = channel.getByRole("textbox", {
    name: "Message",
    exact: true,
  });
  const send = channel.getByRole("button", { name: "Send", exact: true });

  await composer.fill("First new channel message");
  await send.click();
  await expect(channel.getByText("First new channel message")).toBeVisible();
  await composer.fill("Second new channel message");
  await send.click();
  await expect(messages).toHaveText([
    /Welcome to Board/u,
    /First new channel message/u,
    /Second new channel message/u,
  ]);
  await uiVerify.snapshot("Create Board channel with newly appended messages");
});

test("Board applies and exports the ChatJS appearance preset", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  const preset = encodePreset({
    ...DEFAULT_PRESET_CONFIG,
    style: "vega",
    theme: "blue",
  });
  await page.goto(`/create?ui=board&preset=${preset}`);
  const preview = createPreview(page);
  await expect(
    preview.getByRole("region", { name: "Thread", exact: true })
  ).toContainText("Publishing guide");
  await expect(page.getByText("Board preview", { exact: true })).toBeVisible();

  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  const scenes = page.getByRole("tablist", { name: "Preview scene" });
  await scenes.getByRole("tab", { name: "Tasks", exact: true }).click();
  await expect(
    preview.getByRole("heading", { name: "Tasks", exact: true })
  ).toBeVisible();
  await uiVerify.snapshot("Create appearance settings with Board tasks");
  await scenes.getByRole("tab", { name: "Thread", exact: true }).click();

  const composer = preview
    .getByTestId("reply-composer")
    .locator('[data-slot="input-group"]');
  const radius = await composer.evaluate(
    (element) => getComputedStyle(element).borderRadius
  );
  expect(radius).not.toBe("0px");
  await page.getByRole("button", { name: /radius/iu }).click();
  await page.getByRole("menuitemradio", { name: "None", exact: true }).click();
  const selectedPreset = encodePreset({
    ...DEFAULT_PRESET_CONFIG,
    style: "vega",
    theme: "blue",
    radius: "none",
  });
  await expect
    .poll(() => new URL(page.url()).searchParams.get("preset"))
    .toBe(selectedPreset);
  await expect(composer).toHaveCSS("border-radius", "0px");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  await expect(page.getByTestId("appearance-preset-code")).toHaveText(
    selectedPreset
  );
  const code = await page.getByTestId("appearance-preset-code").textContent();
  expect(decodePreset(code ?? "")).toMatchObject({
    style: "vega",
    theme: "blue",
    radius: "none",
  });
  await page.keyboard.press("Escape");
  const shared = await configurationUrl(page, `preset=${code}`);
  expect(new URL(shared).searchParams.get("ui")).toBe("board");
});

test("Board preserves UI SDK through preview, search, and export", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.goto("/create?base=ui-sdk&tab=app");
  const picker = page.getByRole("radiogroup", { name: "Web interface" });
  await picker.getByText("Board", { exact: true }).click();
  expect(new URL(page.url()).searchParams.get("base")).toBe("ui-sdk");
  const preview = createPreview(page);
  await preview
    .getByRole("button", { name: "Search Board", exact: true })
    .click();
  const search = preview.getByRole("dialog", { name: "Search Board" });
  const input = search.getByRole("combobox", { name: "Search Board messages" });
  await expect(input).toBeFocused();
  await input.fill("Publishing");
  const hits = search.getByRole("option", { name: /publishing guide/iu });
  await expect(hits).toHaveCount(2);
  await expect(hits.locator("mark")).toHaveText(["Publishing", "publishing"]);
  await expect(hits.last()).toContainText("Add the fallback rules");
  await uiVerify.snapshot("Board search in UI SDK");
  await input.press("Escape");
  await expect(search).toBeHidden();
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  await expect(page.getByTestId("create-command")).toContainText(
    "--base ui-sdk"
  );
});

test("Create selects one primary UI and exports the matching setup", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.clock.setFixedTime(new Date(fixtures.time));
  const boardRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/workspace/board/")) {
      boardRequests.push(request.url());
    }
  });
  await page.goto("/create");
  await page.getByRole("tab", { name: "App", exact: true }).click();
  const picker = page.getByRole("radiogroup", { name: "Web interface" });
  const chat = picker.getByRole("radio", { name: "Chat", exact: true });
  const board = picker.getByRole("radio", { name: "Board", exact: true });
  await expect(picker.getByRole("radio")).toHaveCount(applicationIds.length);
  await expect(chat).toBeChecked();
  await picker.getByText("Board", { exact: true }).click();
  await expect(board).toBeChecked();
  await expect(chat).not.toBeChecked();
  await expect(
    page.getByRole("tab", { name: "Appearance", exact: true })
  ).toBeVisible();
  const pluginsTab = page.getByRole("tab", { name: "Features", exact: true });
  const agentTab = page.getByRole("tab", { name: "Agent", exact: true });
  const setupTab = page.getByRole("tab", { name: "Setup", exact: true });
  await expect(pluginsTab).toBeVisible();
  const preview = createPreview(page);
  const thread = preview.getByRole("region", { name: "Thread", exact: true });
  await expect(thread).toContainText("Publishing guide");
  await expect(
    preview.getByRole("button", { name: "docs", exact: true })
  ).toBeVisible();
  await expect(
    preview.getByRole("button", { name: "Search Board", exact: true })
  ).toBeVisible();
  await uiVerify.snapshot("Board configuration and open thread");
  await page.screenshot({
    path: testInfo.outputPath("app-picker-desktop.png"),
  });

  await setupTab.click();
  const setup = page.getByTestId("setup-scroll");
  await expect(setup).toContainText("DATABASE_URL");
  await page.getByRole("button", { name: "Requirements" }).click();
  await expect(
    page.getByRole("dialog", { name: "Requirements" })
  ).toContainText("BOARD_SECRET");
  await page.keyboard.press("Escape");
  await expect(
    setup.getByRole("region", { name: "Authentication" })
  ).toBeVisible();
  await expect(
    setup.getByRole("radiogroup", { name: "Board backend" })
  ).toBeVisible();
  await uiVerify.snapshot("Board Setup choices");

  await page.getByRole("tab", { name: "App", exact: true }).click();
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  await expect(thread).toContainText("Publishing guide");
  expect(boardRequests).toEqual([]);
  await agentTab.click();
  await expect(page.getByRole("switch", { name: "Factory agent" })).toHaveCount(
    0
  );
  await expect(page.getByRole("textbox", { name: "Model ID" })).toBeVisible();

  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  const command = page.getByTestId("create-command");
  await expect(command).toContainText(`${publishedCli} create my-board`);
  expect(commandSelection(await command.textContent())).toMatchObject({
    app: { kind: "board", backend: "managed" },
    plugins: [
      "search",
      "image-viewer",
      "video-viewer",
      "attachment-uploads",
      "reactions",
      "device-notifications",
    ],
  });
  await uiVerify.snapshot("Board-only install command");
  await page.keyboard.press("Escape");

  const shared = await configurationUrl(page, "ui=board");
  const params = new URL(shared).searchParams;
  expect(params.get("ui")).toBe("board");
  const preset = params.get("preset") ?? "b0";
  expect(params.has("factory")).toBe(false);
  expect(params.get("tab")).toBe("agent");
  await page.goto(shared);
  expect(new URL(page.url()).searchParams.get("preset") ?? "b0").toBe(preset);
  await expect(agentTab).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "App", exact: true }).click();
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  await expect(
    preview.getByRole("button", { name: "Search Board", exact: true })
  ).toBeVisible();
  await pluginsTab.click();
  const imageViewer = page.getByRole("checkbox", {
    name: "Image viewer",
    exact: true,
  });
  const videoViewer = page.getByRole("checkbox", {
    name: "Video viewer",
    exact: true,
  });
  const spreadsheet = page.getByRole("checkbox", {
    name: "Spreadsheet viewer",
    exact: true,
  });
  await expect(
    page.getByRole("checkbox", { name: "Image Gallery", exact: true })
  ).toHaveCount(0);
  await expect(imageViewer).toBeChecked();
  await expect(videoViewer).toBeChecked();
  await expect(spreadsheet).not.toBeChecked();
  const theme = page.getByRole("button", { name: "Toggle theme", exact: true });
  await theme.click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/u);
  await uiVerify.snapshot("Board plugin choices in dark mode");
  await theme.click();
  await expect(page.locator("html")).toHaveClass(/\blight\b/u);
  const image = thread.getByRole("button", { name: "Preview Social card.jpg" });
  const video = thread.getByRole("button", {
    name: "Preview Example video.mp4",
  });
  await image.click();
  const imageDialog = preview.getByRole("dialog", { name: "Social card.jpg" });
  await expect(imageDialog.getByRole("img")).toBeVisible();
  await expect(imageDialog.getByRole("img")).toHaveJSProperty("complete", true);
  await uiVerify.snapshot("Board image viewer");
  await page.screenshot({
    path: testInfo.outputPath("board-image-viewer.png"),
  });
  await page.keyboard.press("Escape");
  await expect(imageDialog).toBeHidden();
  await imageViewer.uncheck();
  await expect(image).toHaveCount(0);
  await expect(
    thread.getByRole("img", { name: "Social card.jpg" })
  ).toBeVisible();
  await expect(
    thread.getByRole("link", { name: "Download Social card.jpg" })
  ).toBeVisible();
  await video.click();
  const videoDialog = preview.getByRole("dialog", { name: "Video preview" });
  await expect(videoDialog.getByText("Example video.mp4")).toBeVisible();
  await expect(videoDialog.locator("video")).toBeVisible();
  await uiVerify.snapshot("Board video viewer");
  await page.screenshot({
    path: testInfo.outputPath("board-video-viewer.png"),
  });
  await page.keyboard.press("Escape");
  await expect(videoDialog).toBeHidden();
  await videoViewer.uncheck();
  await expect(video).toHaveCount(0);
  await expect(
    thread.getByRole("link", { name: "Download Example video.mp4" })
  ).toBeVisible();
  await imageViewer.check();
  await expect(imageDialog).toBeHidden();
  await showExample(page, "Image viewer");
  // The sidebar opens the dialog in another frame. Wait for keyboard focus
  // to follow it before sending Escape to the active frame.
  await expect(imageDialog.and(preview.locator(":focus-within"))).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(imageDialog).toBeHidden();
  await showExample(page, "Image viewer");
  await expect(imageDialog).toBeVisible();
  await imageViewer.uncheck();
  await expect(imageDialog).toBeHidden();
  await videoViewer.check();
  await expect(videoDialog).toBeHidden();
  await showExample(page, "Video viewer");
  await expect(videoDialog).toBeVisible();
  await videoViewer.uncheck();
  await expect(videoDialog).toBeHidden();
  await spreadsheet.check();
  await showExample(page, "Spreadsheet viewer");
  const grid = preview.getByRole("dialog", { name: "Launch budget.csv" });
  await expect(grid.getByRole("grid")).toBeVisible();
  await uiVerify.snapshot("Board spreadsheet example");
  await spreadsheet.uncheck();
  await expect(grid).toBeHidden();
  const search = page.getByRole("checkbox", { name: "Search", exact: true });
  await expect(search).toBeChecked();
  await search.click();
  const searchButton = preview.getByRole("button", {
    name: "Search Board",
    exact: true,
  });
  await expect(searchButton).toHaveCount(0);
  await expect(thread).toContainText("Publishing guide");
  await uiVerify.snapshot("Board Features with Search disabled");
  const addReaction = thread.getByRole("button", { name: "Add reaction" });
  await expect(addReaction.first()).toBeVisible();
  const disable = async (name: string) => {
    await page.getByRole("checkbox", { name, exact: true }).uncheck();
  };
  await disable("Message reactions");
  await disable("Device notifications");
  await disable("Attachment uploads");
  await expect(addReaction).toHaveCount(0);
  const sharedWithoutPlugins = await configurationUrl(page, "app=");
  await page.goto(sharedWithoutPlugins);
  await expect(thread).toContainText("Publishing guide");
  await expect(addReaction).toHaveCount(0);
  await expect(search).not.toBeChecked();
  await expect(searchButton).toHaveCount(0);
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  expect(commandSelection(await command.textContent())).toMatchObject({
    app: { kind: "board", backend: "managed" },
    plugins: [],
  });
  await page.keyboard.press("Escape");
  await search.click();
  await expect(searchButton).toBeVisible();

  await page.getByRole("tab", { name: "Interface", exact: true }).click();
  await chat.check();
  await expect(board).not.toBeChecked();
  await expect(createPreview(page).getByTestId("board")).toHaveCount(0);
  await expect(page.locator("iframe")).toBeVisible();
  await expect(page.getByRole("switch", { name: "Factory agent" })).toHaveCount(
    0
  );
  await expect(
    page.getByRole("tab", { name: "Appearance", exact: true })
  ).toBeVisible();
  await uiVerify.snapshot("Chat is the primary UI");

  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  await expect(command).toContainText("create my-chat");
  expect(
    commandSelection(await command.textContent()).app?.kind ?? "chat"
  ).toBe("chat");
});

test("Board Setup shares and exports the chosen backend", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/create?ui=board");
  const setup = page.getByRole("tab", { name: "Setup", exact: true });
  await setup.click();
  const navigation = page.getByRole("navigation", { name: "Setup sections" });
  await navigation.getByRole("link", { name: "Board backend" }).click();
  const backend = page.getByRole("radiogroup", { name: "Board backend" });
  const managed = backend.getByRole("radio", { name: "Vercel-managed" });
  const postgres = backend.getByRole("radio", {
    name: "Bring your own Postgres",
  });
  await expect(managed).toBeChecked();
  await navigation.getByRole("link", { name: "Authentication" }).click();
  const authentication = page.getByRole("region", { name: "Authentication" });
  await expect(authentication).toContainText(
    "Choose at least one sign-in provider."
  );
  await expect(
    authentication
      .getByRole("group", { name: "Sign-in methods" })
      .getByRole("checkbox")
  ).toHaveCount(3);
  await authentication.getByText("Google", { exact: true }).click();
  await expect(
    authentication.getByRole("checkbox", { name: "Google OAuth" })
  ).toBeChecked();
  await uiVerify.snapshot("Board authentication with two providers selected");
  await authentication.screenshot({
    path: testInfo.outputPath("authentication.png"),
  });
  await authentication
    .getByRole("checkbox", { name: "GitHub OAuth" })
    .uncheck();
  await navigation.getByRole("link", { name: "Board backend" }).click();
  const storage = page.getByRole("radiogroup", {
    name: "File storage",
  });
  await expect(storage).toHaveCount(0);
  const infrastructure = page.getByTestId("setup-scroll");
  await infrastructure.scrollIntoViewIfNeeded();
  await expect(infrastructure.locator("#setup-database h2")).toBeVisible();
  await expect(infrastructure).toContainText("DATABASE_URL");
  await expect(infrastructure).toContainText("Included with Vercel Board.");
  await uiVerify.snapshot("Board Setup with a Vercel-managed backend");
  await page.screenshot({ path: testInfo.outputPath("managed.png") });

  await postgres.check();
  await expect(page.getByTestId("setup-scroll")).toContainText(
    "Board uses DATABASE_URL for app data and workspace storage by default."
  );
  await expect(page).toHaveURL(/[?&]app=agent1_/u);
  await expect(
    storage.getByRole("radio", { name: "Vercel Blob" })
  ).toBeChecked();
  await uiVerify.snapshot("Board Setup with a Postgres backend");
  await page.screenshot({ path: testInfo.outputPath("postgres.png") });

  await page.getByRole("button", { name: /Show all .* providers/u }).click();
  const search = page.getByRole("textbox", {
    name: "Search storage providers",
  });
  await search.fill("Azure Blob");
  await expect(
    storage.getByRole("radio", { name: "Azure Blob Storage" })
  ).toBeVisible();
  await uiVerify.snapshot("Board searches the shared file storage catalog");
  await page.getByRole("button", { name: "Show fewer providers" }).click();

  const memory = storage.getByRole("radio", { name: "No persistent storage" });
  await memory.check();
  await expect(memory).toBeChecked();
  await page.getByRole("button", { name: "Requirements" }).click();
  await expect(
    page.getByRole("dialog", { name: "Requirements" })
  ).toContainText("Files are held in memory");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/[?&]app=agent1_/u);
  await page.reload();
  await expect(postgres).toBeChecked();
  await expect(memory).toBeChecked();

  const r2 = storage.getByRole("radio", { name: "Cloudflare R2" });
  await r2.check();
  const bucket = page.getByLabel("Storage bucket", { exact: true });
  await expect(bucket).toBeVisible();
  await bucket.fill("board-fixtures");
  await expect(page).toHaveURL(/[?&]app=agent1_/u);
  await bucket.scrollIntoViewIfNeeded();
  await uiVerify.snapshot("Board Postgres with Cloudflare R2");

  await expect(
    page.getByRole("button", { name: /^Review setup/u })
  ).toHaveCount(0);

  const shared = await configurationUrl(page, "app=");
  expect(
    decodeAppPreset(new URL(shared).searchParams.get("app") ?? "").app
  ).toEqual({ kind: "board", backend: "postgres" });
  expect(
    decodeAppPreset(new URL(shared).searchParams.get("app") ?? "").auth
  ).toEqual(["google"]);
  await page.goto(shared);
  await setup.click();
  await expect(postgres).toBeChecked();
  await expect(r2).toBeChecked();
  await expect(bucket).toHaveValue("board-fixtures");
  await navigation.getByRole("link", { name: "Authentication" }).click();
  await expect(
    authentication.getByRole("checkbox", { name: "Google OAuth" })
  ).toBeChecked();
  const getCode = page.getByRole("button", { name: "Get Code", exact: true });
  await getCode.click();
  await expect(
    page.getByRole("region", { name: "Selection summary" })
  ).toContainText("Bring your own Postgres");
  const command = await page.getByTestId("create-command").textContent();
  const preset = /--app-preset (?<value>agent1_[A-Za-z0-9_-]+)/u.exec(
    command ?? ""
  )?.groups?.value;
  const exported = decodeAppPreset(preset ?? "");
  expect(exported.app).toMatchObject({ kind: "board", backend: "postgres" });
  expect(exported.auth).toEqual(["google"]);
  expect(exported.storage).toEqual({
    source: "r2",
    options: { bucket: "board-fixtures" },
  });
  const requirements = page
    .getByRole("dialog", { name: "Create your ChatJS app" })
    .getByText("After installation", { exact: true });
  await requirements.click();
  const checklist = page
    .getByRole("dialog")
    .getByLabel("Environment and access");
  await expect(
    checklist.getByRole("heading", { name: "Database" })
  ).toBeVisible();
  await expect(
    checklist.getByRole("heading", { name: "File storage" })
  ).toBeVisible();
  await expect(checklist).toContainText(
    "Set BOARD_DATABASE_URL to store workspaces in a separate database."
  );
  await expect(checklist).toContainText("Cloudflare R2");
  await expect(checklist).toContainText("R2_ACCOUNT_ID");
  await expect(
    checklist.getByText("DATABASE_URL", { exact: true })
  ).toHaveCount(1);
  await expect(
    checklist.getByText("BOARD_DATABASE_URL", { exact: true })
  ).toHaveCount(0);
  await checklist
    .getByRole("heading", { name: "File storage" })
    .scrollIntoViewIfNeeded();
  await expect(
    checklist.getByText("AUTH_GOOGLE_ID", { exact: true })
  ).toHaveCount(1);
  await uiVerify.snapshot("Board requirements after installation");
  await page.screenshot({ path: testInfo.outputPath("installation.png") });
  await page.keyboard.press("Escape");
  await setup.click();
  await managed.check();
  await getCode.click();
  expect(
    commandSelection(await page.getByTestId("create-command").textContent()).app
  ).toMatchObject({
    kind: "board",
    backend: "managed",
  });
  await requirements.click();
  await expect(
    checklist.getByRole("heading", { name: "File storage" })
  ).toHaveCount(1);
  await expect(checklist).toContainText("Included with Vercel Board.");
  await expect(
    checklist.getByText("DATABASE_URL", { exact: true })
  ).toHaveCount(1);
  await expect(checklist).not.toContainText("R2_ACCOUNT_ID");
  await expect(
    checklist.getByRole("heading", { name: "Hosted access" })
  ).toHaveCount(1);
});

test("Imported Board backend edits persist with compatible storage", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  const portable = [
    "skill/code-review",
    "extension/agent-browser",
    "instrumentation/otel",
  ];
  const app = encodeAppPreset({
    app: { kind: "board", backend: "managed" },
    plugins: [],
    eve: [
      ...portable,
      "integration/board-github",
      "integration/board-repository",
      "instructions/board-workflow",
    ],
    tools: [],
  });
  const open = async (preset: string) => {
    await page.goto(`/create?ui=board&tab=setup&app=${preset}`);
  };
  const saved = () =>
    decodeAppPreset(new URL(page.url()).searchParams.get("app") ?? "");
  const provider = (name: string) =>
    page.getByRole("radio", { name, exact: true });
  await open(app);
  await provider("Bring your own Postgres").check();
  await expect(provider("Vercel Blob")).toBeChecked();
  await provider("Cloudflare R2").check();
  await expect.poll(saved).toMatchObject({
    app: { kind: "board", backend: "postgres" },
    storage: { source: "r2" },
  });
  await open(encodeAppPreset(saved()));
  await expect(provider("Bring your own Postgres")).toBeChecked();
  await expect(provider("Cloudflare R2")).toBeChecked();
  await provider("Vercel-managed").check();
  await expect
    .poll(() => saved().app)
    .toEqual({
      kind: "board",
      backend: "managed",
    });
  expect(saved().storage).toBeUndefined();

  await page.getByRole("tab", { name: "App", exact: true }).click();
  await page.getByRole("radio", { name: "Chat", exact: true }).check();
  await page.getByRole("tab", { name: "Setup", exact: true }).click();
  await page.getByRole("button", { name: "Setup presets" }).click();
  await page.getByRole("menuitem", { name: "Vercel", exact: true }).click();
  await expect.poll(saved).toMatchObject({
    app: { kind: "chat" },
    storage: { source: "vercel-blob" },
  });
  await expect(provider("Vercel Blob")).toBeChecked();
  expect(saved().eve).toEqual(portable);
  expect(saved().plugins).not.toContain("search");
  await uiVerify.snapshot(
    "Chat storage after switching from an imported Board"
  );
  await page.reload();
  await page.getByRole("tab", { name: "App", exact: true }).click();
  await provider("Board").check();
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  const board = commandSelection(
    await page.getByTestId("create-command").textContent()
  );
  expect(board.eve).toEqual(
    expect.arrayContaining([
      ...portable,
      "integration/board-github",
      "integration/board-repository",
      "instructions/board-workflow",
    ])
  );
  expect(board.plugins).not.toContain("search");

  await page.goto(`/create?ui=none&app=${app}`);
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  const standalone = commandSelection(
    await page.getByTestId("agent-command").textContent()
  );
  expect(standalone.eve).toEqual(portable);
});

test("Board shares Chat's gateway catalog and exports the selected adapter", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.emulateMedia({ colorScheme: "light" });
  const agent = page.getByRole("tab", { name: "Agent", exact: true });
  const gateway = page.getByRole("radiogroup", { name: "Model gateway" });
  await page.goto("/create");
  await agent.click();
  await expect(
    gateway.getByRole("radio", { name: "OpenAI Compatible" })
  ).toBeVisible();
  const chatLabels = await gateway
    .getByRole("radio")
    .evaluateAll((radios) =>
      radios.map((radio) => radio.getAttribute("aria-label"))
    );
  expect(chatLabels).toContain("OpenAI");

  await page.goto("/create?ui=board");
  await agent.click();
  await expect(gateway.getByRole("radio")).toHaveCount(chatLabels.length);
  expect(
    await gateway
      .getByRole("radio")
      .evaluateAll((radios) =>
        radios.map((radio) => radio.getAttribute("aria-label"))
      )
  ).toEqual(chatLabels);
  await gateway.getByRole("radio", { name: "OpenAI", exact: true }).check();
  const gatewaySection = page.locator("#agent-gateway");
  await expect(gatewaySection).not.toContainText(
    /OPENAI_API_KEY|AI_GATEWAY_API_KEY/u
  );
  await uiVerify.snapshot("Board setup with the shared gateway catalog");
  await page.screenshot({ path: testInfo.outputPath("board-gateways.png") });

  await agent.click();
  const model = page.getByRole("textbox", { name: "Model ID" });
  await expect(model).toHaveValue("gpt-5-mini");
  await model.fill("gpt-5-nano");
  await expect(model).toHaveAttribute("aria-invalid", "false");

  const shared = await configurationUrl(page, "app=");
  expect(
    decodeAppPreset(new URL(shared).searchParams.get("app") ?? "").gateway
  ).toBe("openai");
  await page.goto(shared);
  await agent.click();
  await expect(model).toHaveValue("gpt-5-nano");
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  const command = await page.getByTestId("create-command").textContent();
  const preset = /--app-preset (?<value>agent1_[A-Za-z0-9_-]+)/u.exec(
    command ?? ""
  )?.groups?.value;
  expect(decodeAppPreset(preset ?? "").gateway).toBe("openai");
  expect(commandSelection(command)).toMatchObject({
    app: { kind: "board" },
    agent: { model: "gpt-5-nano" },
  });
  await page
    .getByRole("dialog", { name: "Create your ChatJS app" })
    .getByText("After installation", { exact: true })
    .click();
  const checklist = page
    .getByRole("dialog")
    .getByLabel("Environment and access");
  await expect(
    checklist.getByText("OPENAI_API_KEY", { exact: true })
  ).toBeVisible();
  await expect(checklist).not.toContainText("AI_GATEWAY_API_KEY");
});

test("Factory template edits survive sharing and configure the generated worker", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.route("**/api/eve-catalog", async (route) => {
    await route.fulfill({
      json: parseEveCatalog({
        items: [
          ...catalogFixture.items,
          {
            name: "tool/edit_file",
            title: "Edit File",
            meta: { eve: { requires: ">=1.0.0" } },
          },
        ],
      }),
    });
  });
  await page.route("**/api/skills-catalog?*", async (route) => {
    await route.fulfill({
      json: parseSkillsCatalog({
        items: [
          {
            name: "vercel-labs/agent-skills/vercel-react-best-practices",
            title: "React best practices",
          },
        ],
      }),
    });
  });
  await page.goto("/create?ui=board");
  const agent = page.getByRole("tab", { name: "Agent", exact: true });
  await agent.click();
  await expect(
    page.getByRole("heading", { name: "Build your agent" })
  ).toBeVisible();
  const repository = page
    .getByTestId("eve-integration/board-repository")
    .getByRole("checkbox");
  const github = page
    .getByTestId("eve-integration/board-github")
    .getByRole("checkbox");
  const mirror = page
    .getByTestId("eve-integration/board-slack")
    .getByRole("checkbox");
  await expect(mirror).not.toBeChecked();
  await expect(github).not.toBeChecked();
  await expect(repository).toBeDisabled();
  await github.click();
  await expect(github).toBeChecked();
  await expect(repository).toBeEnabled();
  await repository.click();
  await expect(repository).toBeChecked();
  const workflow = page
    .getByTestId("eve-instructions/board-workflow")
    .getByRole("checkbox");
  await workflow.click();
  await expect(workflow).toBeChecked();
  await github.click();
  await expect(github).not.toBeChecked();
  await expect(repository).not.toBeChecked();
  await expect(workflow).not.toBeChecked();
  await expect(workflow).toBeDisabled();
  await page.getByRole("button", { name: "Agent presets" }).click();
  await page.getByRole("menuitem", { name: "Coding", exact: true }).click();
  await expect(
    page.getByTestId("eve-skill/code-review").getByRole("checkbox")
  ).toBeChecked();
  await expect(repository).not.toBeChecked();
  await uiVerify.snapshot("Board with portable Coding preset");
  await page.getByRole("button", { name: "Agent presets" }).click();
  await page.getByRole("menuitem", { name: "Apply Factory template" }).click();
  await expect(mirror).not.toBeChecked();
  await expect(github).toBeChecked();
  await expect(repository).toBeChecked();
  const model = page.getByRole("textbox", { name: "Model ID" });
  const reasoning = page.getByLabel("Reasoning effort");
  const webFetch = page.getByTestId("eve-tool/web_fetch").getByRole("checkbox");
  const glob = page.getByTestId("eve-tool/glob").getByRole("checkbox");
  const browser = page
    .getByTestId("eve-extension/agent-browser")
    .getByRole("checkbox");
  const editFile = page.getByTestId("eve-tool/edit_file");
  await expect(editFile.getByRole("checkbox")).toBeChecked();
  await expect(editFile.getByRole("checkbox")).toBeEnabled();
  const narrate = page.getByTestId("eve-tool/narrate");
  await expect(narrate.getByRole("checkbox")).toBeChecked();
  await expect(narrate.getByRole("checkbox")).toBeEnabled();

  await narrate.getByRole("button", { name: "About Narrate" }).click();
  const narrateDetails = page
    .getByRole("dialog")
    .filter({ hasText: "Narrate" });
  await expect(narrateDetails).toContainText("Requires Chromium and FFmpeg");

  await uiVerify.snapshot("Factory optional Narrate tool");
  await page.keyboard.press("Escape");
  await expect(narrateDetails).toBeHidden();
  await expect(model).toHaveValue("anthropic/claude-opus-5.5");
  await expect(webFetch).toBeChecked();
  await expect(browser).toBeChecked();
  await model.fill("openai/gpt-4.1-mini");
  await reasoning.selectOption("low");
  await expect
    .poll(
      () =>
        decodeAppPreset(new URL(page.url()).searchParams.get("app") ?? "").agent
          ?.reasoning
    )
    .toBe("low");
  await webFetch.click();
  await expect(webFetch).not.toBeChecked();
  await narrate.getByRole("checkbox").uncheck();
  await expect(glob).toBeChecked();
  await browser.click();
  await expect(browser).not.toBeChecked();
  const memory = page.getByTestId("eve-memory/file").getByRole("checkbox");
  await memory.check();
  await page.getByTestId("eve-connection/linear").getByRole("checkbox").check();
  await page.getByRole("button", { name: "Channels", exact: true }).click();
  const boardTools = page.getByRole("checkbox", {
    name: /Board tools and triggers/u,
  });
  await expect(boardTools).toBeChecked();
  await expect(boardTools).toBeDisabled();
  const channelStep = page.getByRole("button", {
    name: "Channels",
    exact: true,
  });
  const direct = page.getByTestId("eve-channel/slack").getByRole("checkbox");
  await direct.click();
  await expect(direct).toBeChecked();
  await page.getByRole("button", { name: "Back to Agent" }).click();
  await expect(mirror).toBeDisabled();
  await channelStep.click();
  await direct.click();
  await expect(direct).not.toBeChecked();
  await page.getByRole("button", { name: "Back to Agent" }).click();
  await mirror.click();
  await expect(mirror).toBeChecked();
  await channelStep.click();
  await expect(direct).toBeDisabled();
  await expect(channelStep).toContainText("1 selected");
  await page.getByTestId("eve-channel/discord").getByRole("checkbox").check();
  await expect(channelStep).toContainText("2 selected");
  await boardTools.scrollIntoViewIfNeeded();
  await uiVerify.snapshot("Board agent extension and channel");
  await page.getByRole("button", { name: "Back to Agent" }).click();
  await page
    .getByTestId("eve-instrumentation/braintrust")
    .getByRole("checkbox")
    .check();
  await expect(
    page.getByTestId("eve-instrumentation/otel").getByRole("checkbox")
  ).toBeChecked();
  await expect(repository).toBeChecked();
  await page.getByRole("textbox", { name: "Search skills.sh" }).fill("react");
  await page
    .getByRole("button", { name: "Search skills", exact: true })
    .click();
  await page.getByRole("checkbox", { name: /React best practices/u }).check();
  await model.scrollIntoViewIfNeeded();
  await uiVerify.snapshot("Board agent configuration");

  const getCode = page.getByRole("button", { name: "Get Code", exact: true });
  const command = page.getByTestId("create-command");
  await getCode.click();
  const selection = commandSelection(await command.textContent());
  expect(selection).toMatchObject({
    app: { kind: "board" },
    agent: { model: "openai/gpt-4.1-mini", reasoning: "low" },
  });
  expect(selection.eve).toEqual(
    expect.arrayContaining([
      "integration/board-github",
      "integration/board-repository",
      "instructions/board-workflow",
      "integration/board-slack",
      "tool/glob",
      "memory/file",
      "connection/linear",
      "channel/discord",
      "instrumentation/braintrust",
      "@skills/vercel-labs/agent-skills/vercel-react-best-practices",
    ])
  );
  for (const omitted of [
    "tool/web_fetch",
    "extension/agent-browser",
    "tool/narrate",
  ]) {
    expect(selection.eve).not.toContain(omitted);
  }
  await page.keyboard.press("Escape");

  const shared = await configurationUrl(page, "app=");
  await page.goto(shared);
  await agent.click();
  await expect(model).toHaveValue("openai/gpt-4.1-mini");
  await expect(reasoning).toHaveValue("low");
  await expect(webFetch).not.toBeChecked();
  await expect(browser).not.toBeChecked();
  await expect(glob).toBeChecked();
  await expect(memory).toBeChecked();
  await expect(mirror).toBeChecked();
  await expect(repository).toBeChecked();

  await page.getByRole("tab", { name: "App", exact: true }).click();
  await page.getByRole("radio", { name: "No web app" }).click();
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  const standalone = page.getByTestId("agent-command");
  await expect
    .poll(async () => commandSelection(await standalone.textContent()).agent)
    .toEqual(selection.agent);
  const portable = commandSelection(await standalone.textContent()).eve;
  expect(portable).toContain("skill/code-review");
  expect(portable).not.toContain("integration/board-slack");
  expect(portable).not.toContain("integration/board-github");
  expect(portable).not.toContain("integration/board-repository");
  expect(portable).not.toContain("instructions/board-workflow");
  expect(portable).not.toContain("skill/open-pr");
  await page.keyboard.press("Escape");
  const agentUrl = await configurationUrl(page, "ui=none");
  await page.goto(agentUrl);
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  expect(commandSelection(await standalone.textContent()).eve).toEqual(
    portable
  );
  await page.keyboard.press("Escape");
  await page.getByRole("radio", { name: "Board", exact: true }).click();
  await agent.click();
  await expect(model).toHaveValue("openai/gpt-4.1-mini");
  await expect(reasoning).toHaveValue("low");
  await expect(memory).toBeChecked();
  await model.fill("invalid model ID");
  // Committing the Board link must not replace the editor under the cursor.
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("ui") === "board" &&
      url.searchParams.get("tab") === "agent"
  );
  await expect(model).toBeFocused();
  await expect(model).toHaveAttribute("aria-invalid", "true");
  await page.getByRole("button", { name: /^Selected ·/u }).click();
  await expect(model).toHaveCount(0);
  await getCode.click();
  await expect(
    page.getByRole("button", { name: "Copy Command", exact: true })
  ).toBeDisabled();
  await page.getByRole("button", { name: "Edit model", exact: true }).click();
  await expect(model).toBeFocused();
  await expect(model).toHaveValue("invalid model ID");
  await expect(model).toHaveAttribute("aria-invalid", "true");
  await uiVerify.snapshot(
    "Board agent with an invalid model after switching apps"
  );

  await expect(page.getByRole("switch", { name: "Factory agent" })).toHaveCount(
    0
  );
});

test("Board mobile preview keeps task and thread navigation reachable", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 390, height: 880 });
  await page.goto("/create?ui=board&size=390");
  await page.clock.setFixedTime(new Date(fixtures.time));
  const preview = createPreview(page);
  const thread = preview.getByRole("region", { name: "Thread", exact: true });
  const channel = preview.getByRole("region", { name: "docs", exact: true });
  await expect(
    thread.getByRole("article").getByText("Publishing guide", { exact: true })
  ).toBeVisible();
  await expect(channel).toBeHidden();
  await thread
    .getByRole("button", { name: "Close thread", exact: true })
    .click();
  await expect(channel).toBeVisible();
  await preview
    .getByRole("button", { name: "Toggle Sidebar", exact: true })
    .click();
  await uiVerify.snapshot("Board mobile sidebar");
  await preview.getByRole("button", { name: "Tasks", exact: true }).click();
  await preview
    .getByRole("button", { name: /Choose a title wrapping rule/u })
    .click();
  await expect(
    thread.getByRole("textbox", { name: "Reply", exact: true })
  ).toBeVisible();
  await uiVerify.snapshot("Board mobile task thread");

  await page.getByRole("tab", { name: "App", exact: true }).click();
  const picker = page.getByRole("radiogroup", { name: "Web interface" });
  const board = picker.getByRole("radio", { name: "Board", exact: true });
  const chat = picker.getByRole("radio", { name: "Chat", exact: true });
  await expect(board).toBeChecked();
  await expect(picker).toBeInViewport();
  const cardSizes = await picker.locator("label").evaluateAll((cards) =>
    cards.map((card) => {
      const { width, height } = card.getBoundingClientRect();
      return { width, height };
    })
  );
  expect(cardSizes).toHaveLength(3);
  expect(cardSizes).toEqual([cardSizes[0], cardSizes[0], cardSizes[0]]);
  await uiVerify.snapshot("Equal-size mobile app interface cards");
  await page.screenshot({ path: testInfo.outputPath("app-picker-mobile.png") });
  await board.press("ArrowUp");
  await expect(chat).toBeChecked();
  await expect(board).not.toBeChecked();
});

test("Board Setup exports self-hosted Factory and keeps hosting in shared links", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/create?ui=board&tab=setup");
  const infrastructure = page.getByTestId("setup-scroll");
  const hosting = infrastructure.getByRole("radiogroup", { name: "Hosting" });
  await expect(hosting.getByRole("radio", { name: "Vercel" })).toBeChecked();
  await hosting.getByText("Self-hosted", { exact: true }).click();
  const backend = infrastructure.getByRole("radiogroup", {
    name: "Board backend",
  });
  await expect(
    backend.getByRole("radio", { name: "Bring your own Postgres" })
  ).toBeChecked();
  await expect(
    backend.getByRole("radio", { name: "Vercel-managed" })
  ).toBeDisabled();
  await expect(
    infrastructure.getByRole("radio", { name: "Private disk" })
  ).toBeChecked();
  await expect(page).toHaveURL(/app=agent1_/u);
  await infrastructure.scrollIntoViewIfNeeded();
  await uiVerify.snapshot("Self-hosted Board infrastructure");
  await infrastructure.screenshot({
    path: testInfo.outputPath("self-hosted-infrastructure.png"),
  });

  await page.getByRole("tab", { name: "Agent", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Model ID" })
    .fill("test/self-hosted");
  await page.getByRole("tab", { name: "Setup", exact: true }).click();
  await expect(
    infrastructure.getByRole("radio", { name: "Private disk" })
  ).toBeChecked();
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  const command = page.getByTestId("create-command");
  const selection = commandSelection(await command.textContent());
  expect(selection.storage?.source).toBe("fs");
  expect(selection.hosting?.target).toBe("self-hosted");
  expect(selection.app).toMatchObject({
    kind: "board",
    backend: "postgres",
  });
  await page.keyboard.press("Escape");

  await expect(page).toHaveURL((url) => {
    const app = url.searchParams.get("app");
    return (
      url.searchParams.get("tab") === "setup" &&
      app !== null &&
      decodeAppPreset(app).agent?.model === "test/self-hosted"
    );
  });
  const url = page.url();
  await page.goto(url);
  await expect(
    hosting.getByRole("radio", { name: "Self-hosted" })
  ).toBeChecked();
});

test("Create exports a Slack-only agent without an application", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  const app = encodeAppPreset({
    agent: {
      model: "test/custom-model",
      defaultTools: true,
      reasoning: "provider-default",
      approval: "never",
    },
    eve: ["skill/research"],
    plugins: [],
    tools: [],
  });
  await page.goto(`/create?tab=app&app=${app}`);
  await page.getByRole("radio", { name: "No web app" }).click();
  // Commit the tab change on the frozen clock. The next URL write is then
  // throttled, even if the browser runs zero-delay timers immediately.
  const openChannels = async (name: string, time: string) => {
    await page.clock.pauseAt(new Date(time));
    await page.getByRole("button", { name }).click();
    await page.clock.runFor(1);
    return await configurationUrl(page, "tab=channels");
  };
  const workerUrl = await openChannels(
    "Choose messaging channels",
    "2026-01-01T00:05:00Z"
  );
  await page.getByRole("checkbox", { name: "Slack", exact: true }).check();
  await page.getByRole("tab", { name: "App", exact: true }).click();
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  const command = page.getByTestId("agent-command");
  expect(page.url()).toBe(workerUrl);
  await expect(command).toHaveCount(0);
  await page.clock.resume();
  await expect(command).toContainText(`${publishedCli} create my-agent`);
  await expect
    .poll(async () => commandSelection(await command.textContent()).channels)
    .toEqual(["slack"]);
  expect(commandSelection(await command.textContent()).app).toEqual({
    kind: "none",
  });
  await expect(command).not.toContainText("--base");
  await expect(page.locator('iframe[title="Preview"]')).toHaveCount(0);
  const url = new URL(page.url());
  expect(url.searchParams.get("ui")).toBe("none");
  expect(decodeAppPreset(url.searchParams.get("app") ?? "").channels).toEqual([
    "slack",
  ]);
  await page.keyboard.press("Escape");
  await page.goto(url.href);
  await expect(
    page.getByRole("region", { name: "Selected channels" })
  ).toContainText("Slack");
  await uiVerify.snapshot("Agent-only project with Slack");
  const chat = page.getByRole("radio", { name: "Chat", exact: true });
  await chat.click();
  await expect(chat).toBeChecked();
  await expect(page.getByTestId("agent-command")).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Selected channels" })
  ).toContainText("Slack");
  const beforeRemoval = await openChannels(
    "Edit channels",
    "2026-01-01T00:10:00Z"
  );
  await page.getByRole("checkbox", { name: "Slack", exact: true }).uncheck();
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  const chatCommand = page.getByTestId("create-command");
  expect(page.url()).toBe(beforeRemoval);
  await expect(chatCommand).toHaveCount(0);
  await page.clock.resume();
  await expect(chatCommand).toContainText(`${publishedCli} create my-chat`);
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/[?&]channels=slack/u);
  const chatUrl = await configurationUrl(page, "tab=channels");
  expect(new URL(chatUrl).searchParams.get("tab")).toBe("channels");
  await page.goto(chatUrl);
  await expect(
    page.getByRole("button", { name: "Back to Agent" })
  ).toBeVisible();
  const selection = decodeAppPreset(
    new URL(chatUrl).searchParams.get("app") ?? ""
  );
  expect(selection.app?.kind ?? "chat").toBe("chat");
  expect(selection.channels ?? []).toEqual([]);
  expect(selection.agent?.model).toBe("test/custom-model");
  expect(selection.eve).toEqual(["skill/research"]);
});

test("Agent only reports an invalid shared preset", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.goto("/create?ui=none&app=bad");
  await expect(page.getByText("Invalid installation options")).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy command" })).toHaveCount(
    0
  );
});

test("One project carries its agent through Chat, Board and standalone", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.route("**/api/eve-catalog", async (route) => {
    await route.fulfill({ json: parseEveCatalog(catalogFixture) });
  });
  const agent = {
    model: "test/portable",
    reasoning: "high",
    approval: "never",
    defaultTools: true,
    disabledDefaultTools: ["tool/web_fetch"],
    compaction: { threshold: 0.7 },
    limits: { sessionTimeoutMs: 60_000 },
  } as const;
  const project = {
    plugins: ["model-picker"],
    tools: [],
    channels: ["slack" as const],
    eve: ["memory/file", "connection/linear"],
    gateway: "vercel",
  };
  const app = encodeAppPreset({
    ...project,
    agent: { ...agent, disabledDefaultTools: ["tool/web_fetch"] },
  });
  await page.goto(`/create?tab=app&app=${app}`);
  const board = page.getByRole("radio", { name: "Board", exact: true });
  await board.click();
  await page.getByRole("tab", { name: "Agent", exact: true }).click();
  const model = page.getByRole("textbox", { name: "Model ID" });
  await expect(model).toHaveValue(agent.model);
  await expect(page.getByLabel("Reasoning effort")).toHaveValue("high");
  await expect(
    page.getByTestId("eve-tool/web_fetch").getByRole("checkbox")
  ).not.toBeChecked();
  await expect(
    page.getByTestId("eve-memory/file").getByRole("checkbox")
  ).toBeChecked();
  await model.fill("test/updated");
  const code = page.getByRole("button", { name: "Get Code", exact: true });
  await code.click();
  const selection = commandSelection(
    await page.getByTestId("create-command").textContent()
  );
  expect(selection.agent).toMatchObject({
    model: "test/updated",
    limits: agent.limits,
    compaction: agent.compaction,
  });
  expect(selection.eve).toEqual(expect.arrayContaining(project.eve));
  expect(selection.eve).not.toContain("tool/web_fetch");
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "App", exact: true }).click();
  await page.getByRole("radio", { name: "No web app" }).click();
  await code.click();
  const worker = commandSelection(
    await page.getByTestId("agent-command").textContent()
  );
  expect(worker.agent).toEqual({ ...agent, model: "test/updated" });
  expect(worker.channels).toEqual(project.channels);
  expect(worker.eve).toEqual(project.eve);
  await page.keyboard.press("Escape");
  const chat = page.getByRole("radio", { name: "Chat", exact: true });
  await chat.click();
  const url = await configurationUrl(page, "ui=chat");
  const restored = decodeAppPreset(new URL(url).searchParams.get("app") ?? "");
  expect(restored).toMatchObject({ ...project, agent: worker.agent });
  const guarded = encodeAppPreset({
    ...restored,
    agent: {
      ...agent,
      disabledDefaultTools: ["tool/web_fetch"],
      approval: "always",
    },
  });
  await page.goto(`/create?tab=app&app=${guarded}`);
  await board.click();
  await expect(chat).toBeChecked();
  await expect(page.getByText(/Board runs unattended/u)).toBeVisible();
  await uiVerify.snapshot("Board respects interactive approval policy");
});

test("Switching to Board preserves standalone registry items for the return trip", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  const eve = ["https://example.com/r/tool.json", "@acme/helper", "tool/bash"];
  const app = encodeAppPreset({
    app: { kind: "none" },
    tools: [],
    plugins: [],
    eve,
    eveRegistries: { "@acme": "https://example.com/r/{name}.json" },
  });
  await page.goto(`/create?ui=none&app=${app}`);
  await page.getByRole("radio", { name: "Board", exact: true }).click();
  const notification = page
    .locator("[data-sonner-toast]")
    .filter({ hasText: "Some agent items are unavailable in Board" });
  await expect(notification).toContainText("@acme/helper");
  await expect(notification).not.toContainText("tool/bash");
  await expect(
    page.getByRole("radio", { name: "Board", exact: true })
  ).toBeChecked();
  await expect(page.getByTestId("agent-command")).toHaveCount(0);
  await page.getByRole("radio", { name: "No web app", exact: true }).click();
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  await expect
    .poll(
      async () =>
        commandSelection(await page.getByTestId("agent-command").textContent())
          .eve
    )
    .toEqual(eve);
});

test("Board keeps its settings when applying a preset exceeds the EVE item limit", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  const app = encodeAppPreset({
    app: { kind: "board", backend: "managed" },
    gateway: "vercel",
    tools: [],
    plugins: [],
    eve: Array.from({ length: 200 }, (_, i) => `skill/extra-${i}`),
  });
  const params = new URLSearchParams({ ui: "board", tab: "agent", app });
  await page.goto(`/create?${params}`);
  await page.getByRole("button", { name: "Agent presets" }).click();
  await page.getByRole("menuitem", { name: "Apply Factory template" }).click();
  await expect(
    page.getByText("Could not update project settings")
  ).toBeVisible();
  await expect(
    page.getByTestId("eve-integration/board-repository").getByRole("checkbox")
  ).not.toBeChecked();
  expect(new URL(page.url()).searchParams.get("app")).toBe(app);
});

test("Standalone worker setup, model, and sample message on a narrow screen", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 390, height: 844 });
  const app = encodeAppPreset({
    app: { kind: "none" },
    plugins: [],
    tools: [],
    eve: ["channel/discord"],
  });
  await page.goto(`/create?ui=none&tab=channels&preset=random&app=${app}`);
  await expect(
    page.getByRole("button", { name: "Back to Agent" })
  ).toBeVisible();
  await page.getByRole("button", { name: "Back to Agent" }).click();
  await expect(page.getByLabel("Model ID")).toBeVisible();
  await uiVerify.snapshot("Standalone worker agent on mobile");
  await page.getByRole("tab", { name: "Setup", exact: true }).click();
  await page.getByRole("button", { name: "Requirements" }).click();
  await expect(page.getByText("chatjs/eve-setup.md")).toBeVisible();
  await uiVerify.snapshot("Standalone worker setup on mobile");
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "App", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "EVE Web Chat" })
  ).toHaveAttribute("href", "https://eve.dev/integrations/eve");
  await expect(
    page.getByRole("link", { name: "assistant-ui" })
  ).toHaveAttribute("href", "https://eve.dev/integrations/assistant-ui");
  await page.getByRole("button", { name: "Run sample message" }).click();
  await expect(page.getByRole("log")).toContainText("Sample 1 · discord");
  await uiVerify.snapshot("Standalone worker sample on mobile");
});

test("Imported channel adapters can be removed on a short screen", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 500, height: 300 });
  const app = encodeAppPreset({
    plugins: [],
    tools: [],
    eve: ["channel/web", "channel/chat-sdk-whatsapp"],
  });
  await page.goto(`/create?app=${app}`);
  await page.getByRole("button", { name: "Edit channels" }).click();
  const removeAdapter = async (id: string) => {
    const row = page.getByTestId(`eve-channel/${id}`);
    await expect(row.getByRole("checkbox")).toBeChecked();
    await row.getByRole("checkbox").click();
    await expect(row).toHaveCount(0);
  };
  await removeAdapter("web");
  await removeAdapter("chat-sdk-whatsapp");
});

test("Hosting follows the project while native workflows stay with the worker", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.goto("/create?tab=setup");
  const tab = async (name: string) => {
    await page.getByRole("tab", { name, exact: true }).click();
  };
  const provider = (name: string) =>
    page.getByRole("radio", { name, exact: true });
  await expect(provider("Private disk")).toHaveCount(0);
  await provider("Self-hosted").check();
  await expect(provider("Private disk")).toBeChecked();
  await provider("Neon").check();
  await provider("No persistent storage").check();
  await tab("App");
  await provider("Board").check();
  await tab("Setup");
  await expect(provider("Bring your own Postgres")).toBeChecked();
  await expect(provider("Neon")).toBeChecked();
  await expect(provider("No persistent storage")).toBeChecked();
  await tab("App");
  await provider("No web app").check();
  await expect(page.getByRole("region", { name: "Platforms" })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Features" })).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Authentication" })
  ).toHaveCount(0);
  await tab("Setup");
  await expect(
    page.getByRole("region", { name: "Authentication" })
  ).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Authentication" })).toHaveCount(
    0
  );
  await expect(provider("Local disk")).toBeChecked();
  await expect(provider("Neon")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "File storage" })).toHaveCount(
    0
  );
  await provider("PostgreSQL").check();
  await expect(provider("Neon")).toBeChecked();
  await provider("Railway").check();
  await expect(
    page.getByText("WORKFLOW_POSTGRES_URL", { exact: true }).first()
  ).toBeVisible();
  await uiVerify.snapshot(
    "Standalone worker with durable PostgreSQL workflows"
  );
  await page.reload();
  await expect(provider("Railway")).toBeChecked();
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  const selection = commandSelection(
    await page.getByTestId("agent-command").textContent()
  );
  expect(selection.hosting).toEqual({
    target: "self-hosted",
    database: "railway",
    workflows: "postgres",
  });
  expect(selection.auth).toBeUndefined();
  expect(selection.storage).toBeUndefined();
  expect(selection.gateway).toBeUndefined();
  await page.goto(`/create?tab=setup&app=${encodeAppPreset(selection)}`);
  await expect(provider("Railway")).toBeChecked();
  await provider("Vercel").check();
  await expect(provider("Railway")).toHaveCount(0);
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  expect(
    commandSelection(await page.getByTestId("agent-command").textContent())
      .hosting
  ).toEqual({ target: "vercel" });
});

for (const ui of ["chat", "board", "none"] as const) {
  test(`${ui} Setup presets expand into editable installation choices`, async ({
    page,
    uiVerify,
  }) => {
    uiVerify.disableAutoSnapshot();
    await page.setViewportSize({
      width: ui === "none" ? 390 : 1200,
      height: 760,
    });
    await page.route("**/api/eve-catalog", async (route) => {
      await route.fulfill({ json: parseEveCatalog(catalogFixture) });
    });
    await page.goto(`/create?tab=setup&ui=${ui}`);
    const trigger = page
      .getByRole("navigation", { name: "Setup sections" })
      .getByRole("button", { name: "Setup presets" });
    const presets = page.getByRole("menu", { name: "Setup presets" });
    const item = (name: string) =>
      presets.getByRole("menuitem", { name, exact: true });
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    await expect(trigger).toHaveText("Preset");
    await trigger.click();
    await item("Self-hosted").hover();
    await expect(presets).toContainText("Hosting Vercel → Self-hosted");
    await expect(
      page.getByRole("radio", { name: "Vercel", exact: true })
    ).toBeChecked();
    expect(new URL(page.url()).searchParams.get("app")).toBeNull();
    await uiVerify.snapshot(`${ui} infrastructure preset preview`);
    const provider = (name: string) =>
      page.getByRole("radio", { name, exact: true });
    await item("Vercel").click();
    await expect(presets).toBeHidden();
    await expect(provider("Vercel")).toBeChecked();
    if (ui === "board") {
      await expect(provider("Vercel-managed")).toBeChecked();
    }
    if (ui !== "none") {
      await expect(provider("Neon")).toBeChecked();
    }
    await trigger.click();
    await item("Local development").click();
    await expect(provider("Self-hosted")).toBeChecked();
    await expect(
      provider(ui === "none" ? "Local disk" : "No persistent storage")
    ).toBeChecked();
    await undo.click();
    await expect(provider("Vercel")).toBeChecked();
    if (ui === "board") {
      await expect(provider("Vercel-managed")).toBeChecked();
    }
    await trigger.click();
    await item("Self-hosted").click();
    await expect(
      provider(ui === "none" ? "PostgreSQL" : "Private disk")
    ).toBeChecked();
    await provider("Supabase").check();
    await expect
      .poll(() => {
        const app = new URL(page.url()).searchParams.get("app");
        return app === null
          ? undefined
          : decodeAppPreset(app).hosting?.database;
      })
      .toBe("supabase");
    await page.reload();
    await expect(provider("Supabase")).toBeChecked();
    await expect(undo).toHaveCount(0);
    await page.getByRole("button", { name: "Requirements" }).click();
    const panel = page.getByRole("dialog", { name: "Requirements" });
    await expect(panel).toContainText("Database · Supabase");
    await expect(panel).toContainText(
      ui === "none" ? "WORKFLOW_POSTGRES_URL" : "CHATJS_FILES_DIR"
    );
    await uiVerify.snapshot(`${ui} self-hosted requirements`);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Get Code", exact: true }).click();
    const exported = commandSelection(
      await page
        .getByTestId(ui === "none" ? "agent-command" : "create-command")
        .textContent()
    );
    expect(exported.hosting).toEqual({
      target: "self-hosted",
      database: "supabase",
      ...(ui === "none" && { workflows: "postgres" }),
    });
    expect(exported.storage?.source).toBe(ui === "none" ? undefined : "fs");
    if (ui === "board") {
      expect(exported.app).toEqual({ kind: "board", backend: "postgres" });
    }
  });
}

test("Board renders optional Markdown extensions independently in a thread", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.clock.setFixedTime(new Date(fixtures.time));
  await page.goto("/create?ui=board");
  await page.getByRole("tab", { name: "Features", exact: true }).click();
  const preview = createPreview(page);
  const thread = preview.getByRole("region", { name: "Thread", exact: true });
  const math = page.getByRole("checkbox", {
    name: "Math equations",
    exact: true,
  });
  const mermaid = page.getByRole("checkbox", {
    name: "Mermaid diagrams",
    exact: true,
  });
  const equation = thread.locator(".katex-html");
  const graph = thread.getByRole("img", { name: "Mermaid chart" });
  await expect(math).not.toBeChecked();
  await expect(mermaid).not.toBeChecked();
  await thread
    .getByRole("textbox", { name: "Reply", exact: true })
    .fill(
      [
        "$$",
        "a^2 + b^2 = c^2",
        "$$",
        "",
        "```mermaid",
        "graph LR",
        "Review --> Publish",
        "```",
      ].join("\n")
    );
  await thread.getByRole("button", { name: "Send", exact: true }).click();
  await expect(
    thread.getByText("Review --> Publish", { exact: false }).first()
  ).toBeVisible();
  await expect(equation).toHaveCount(0);
  await expect(graph).toHaveCount(0);
  await math.check();
  await expect(thread).toContainText("Publishing guide");
  await showExample(page, "Math equations");
  await expect(thread).toContainText("Release health");
  await expect(equation).toBeVisible();
  await expect(graph).toHaveCount(0);
  await uiVerify.snapshot("Board equation example");
  await mermaid.check();
  await expect(thread).toContainText("Release health");
  await showExample(page, "Mermaid diagrams");
  await expect(thread).toContainText("Publishing workflow");
  await expect(graph).toContainText("Publish");
  await uiVerify.snapshot("Board diagram example");
  await preview.getByRole("button", { name: "2 replies", exact: true }).click();
  await expect(equation).toBeVisible();
  await thread
    .getByRole("button", { name: "Download diagram" })
    .scrollIntoViewIfNeeded();
  await expect(graph).toContainText("Publish");
  await graph.scrollIntoViewIfNeeded();
  await uiVerify.snapshot("Board reply with math and diagram");
  await page.screenshot({ path: testInfo.outputPath("board-markdown.png") });
  await math.uncheck();
  await expect(equation).toHaveCount(0);
  await expect(graph).toBeVisible();
  await mermaid.uncheck();
  await expect(graph).toHaveCount(0);
});

test("Board Feedback rates only agent replies without contacting a server in Create", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.clock.setFixedTime(new Date(fixtures.time));
  const requests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/feedback") {
      requests.push(request.url());
    }
  });
  await page.goto("/create?ui=board");
  await page.getByRole("tab", { name: "Features", exact: true }).click();
  const feedback = page.getByRole("checkbox", {
    name: "Feedback",
    exact: true,
  });
  const preview = createPreview(page);
  const up = preview.getByTestId("message-upvote");
  await expect(
    preview.getByText("Can we add an example for posts without a cover?", {
      exact: true,
    })
  ).toBeVisible();
  await expect(up).toHaveCount(0);
  const draft = preview.getByRole("textbox", { name: "Reply", exact: true });
  await draft.fill("Keep this draft");
  const cardPositions = async () =>
    await page.locator(".create-plugin-choice").evaluateAll((cards) =>
      cards.map((card) => {
        const { top, height } = card.getBoundingClientRect();
        return [top, height];
      })
    );
  const before = await cardPositions();
  await feedback.check();
  await expect(
    page.getByRole("button", { name: "Show Feedback in preview" })
  ).toBeVisible();
  expect(await cardPositions()).toEqual(before);
  await expect(draft).toHaveValue("Keep this draft");
  await expect(up).toHaveCount(0);
  await uiVerify.snapshot("Board Feedback enabled before opening the example");
  const highlighted = preview.locator("[data-preview-highlight]");
  await expect(highlighted).toHaveCount(0);
  await showExample(page, "Feedback");
  await expect(highlighted.getByTestId("message-upvote")).toBeInViewport();
  await uiVerify.snapshot("Show Feedback highlights both rating controls");
  await expect(highlighted).toHaveCount(0);
  await showExample(page, "Feedback");
  await expect(highlighted.getByTestId("message-downvote")).toBeInViewport();
  await up.click();
  await expect(up).toHaveAttribute("aria-pressed", "true");
  await expect(highlighted).toHaveCount(0);
  await uiVerify.snapshot("Board Feedback on an agent reply");
  await page.screenshot({ path: testInfo.outputPath("board-feedback.png") });
  await feedback.uncheck();
  expect(await cardPositions()).toEqual(before);
  await expect(up).toHaveCount(0);
  await expect(preview.getByText(/At 320 px/u).first()).toBeVisible();
  await page.getByRole("tab", { name: "Channel", exact: true }).click();
  // The channel's reply button is clickable even while the thread is open.
  // Wait for the preview to close the thread before asking it to reopen.
  await expect(
    preview.getByRole("region", { name: "Thread", exact: true })
  ).toHaveCount(0);
  await preview.getByRole("button", { name: "1 reply", exact: true }).click();
  await expect(draft).toHaveValue("Keep this draft");
  expect(requests).toEqual([]);
});

test("Board AI plugins use example data in Create and preserve draft text", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.clock.setFixedTime(new Date(fixtures.time));
  const requests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/board-ai/")) {
      requests.push(request.url());
    }
  });
  await page.goto("/create?ui=board");
  await page.getByRole("tab", { name: "Features", exact: true }).click();
  const preview = createPreview(page);
  const thread = preview.getByRole("region", { name: "Thread", exact: true });
  await expect(thread).toContainText("Publishing guide");
  await page.getByRole("checkbox", { name: /^AI titles$/iu }).check();
  await showExample(page, "AI titles");
  await expect(
    thread.getByText("Social Card Rollout", { exact: true })
  ).toBeVisible();
  await uiVerify.snapshot("Board generated thread title");
  await page
    .getByRole("checkbox", { name: /^Follow-up suggestions$/iu })
    .check();
  await page.getByRole("checkbox", { name: "Feedback", exact: true }).check();
  await showExample(page, "Follow-up suggestions");
  await expect(
    thread.getByRole("button", { name: "Suggest replies" })
  ).toBeInViewport();
  const draft = thread.getByRole("textbox", { name: "Reply", exact: true });
  await draft.fill("One more thing");
  const reply = thread.getByRole("article").filter({ hasText: "At 320 px" });
  const trigger = reply.getByRole("button", { name: "Suggest replies" });
  await expect(reply.getByTestId("message-upvote")).toBeVisible();
  await expect(
    reply.getByRole("button", { name: "Message actions" })
  ).toBeVisible();
  const suggestions = preview.getByRole("dialog", {
    name: "Suggested replies",
  });
  await expect(suggestions).toBeHidden();
  await trigger.click();
  await expect(suggestions).toBeVisible();
  await uiVerify.snapshot("Board suggested replies from the agent action row");
  await suggestions
    .getByRole("button", { name: "What should I check next?" })
    .click();
  await expect(suggestions).toBeHidden();
  await expect(draft).toHaveValue("One more thing\nWhat should I check next?");
  await uiVerify.snapshot("Board follow-up suggestions and draft");
  await page.screenshot({ path: testInfo.outputPath("board-ai.png") });
  expect(requests).toEqual([]);
});

test("Show in preview expands a folded Board and reveals the reply actions", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(fixtures.time));
  await page.goto("/create?ui=board&tab=plugins&item=preview-board-tasks");
  const preview = createPreview(page);
  await expect(preview.getByRole("heading", { name: "Tasks" })).toBeVisible();
  await page.getByRole("button", { name: "Collapse preview" }).click();
  await page.getByRole("checkbox", { name: "Feedback", exact: true }).check();
  await expect(page.getByTestId("preview-viewport")).toBeHidden();
  await showExample(page, "Feedback");
  await expect(page.getByTestId("preview-viewport")).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "Thread", exact: true })
  ).toHaveAttribute("aria-selected", "true");
  await expect(preview.getByTestId("message-upvote")).toBeInViewport({
    ratio: 1,
  });
  await uiVerify.snapshot("Board Feedback example on a phone");
});

test("Board shows a local notification example only on request", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.clock.setFixedTime(new Date(fixtures.time));
  await page.goto("/create?ui=board&tab=plugins");
  const preview = createPreview(page);
  const notifications = page.getByRole("checkbox", {
    name: "Device notifications",
  });
  const sample = preview.getByRole("status", { name: "Sample notification" });
  await expect(
    preview.getByText("Publishing guide", { exact: true }).first()
  ).toBeVisible();
  await expect(sample).toHaveCount(0);
  await notifications.uncheck();
  await notifications.check();
  await expect(sample).toHaveCount(0);
  await uiVerify.snapshot(
    "Board plugin controls with and without a preview action"
  );
  await showExample(page, "Device notifications");
  await expect(sample).toBeVisible();
  await uiVerify.snapshot("Board sample notification");
  await page.getByRole("tab", { name: "Tasks", exact: true }).click();
  const tasks = preview.getByRole("heading", { name: "Tasks", exact: true });
  await expect(tasks).toBeVisible();
  await expect(sample).toHaveCount(0);
  await notifications.uncheck();
  await notifications.check();
  await expect(sample).toHaveCount(0);
  await showExample(page, "Device notifications");
  await expect(sample).toBeVisible();
  await expect(tasks).toBeVisible();
  await uiVerify.snapshot("Board sample notification over Tasks");
  await sample.getByText("Thread reply").click();
  await expect(sample).toHaveCount(0);
  await expect(
    page.getByRole("tab", { name: "Thread", exact: true })
  ).toHaveAttribute("aria-selected", "true");
  await expect(
    preview.getByRole("region", { name: "Thread", exact: true })
  ).toContainText("At 320 px");
});

for (const id of applicationIds) {
  test(`${id} shares agent model controls and exports compatible providers`, async ({
    page,
    uiVerify,
  }, testInfo) => {
    uiVerify.disableAutoSnapshot();
    await page.setViewportSize({
      width: id === "none" ? 390 : 1320,
      height: 900,
    });
    await page.route("**/api/eve-catalog", async (route) => {
      await route.fulfill({ json: [] });
    });
    await page.goto(`/create?ui=${id}&tab=agent`);
    await expect(page.locator(".chatjs-create-shell")).toHaveAttribute(
      "aria-busy",
      "false"
    );
    const model = page.getByRole("textbox", { name: "Model ID", exact: true });
    const reasoning = page.getByLabel("Reasoning effort");
    const gateway = page.locator("#agent-gateway");
    const { web } = applications[id];
    await expect(model).toBeVisible();
    await expect(gateway).toHaveCount(web ? 1 : 0);
    if (id === "none") {
      await expect(model).toHaveValue("openai/gpt-5-mini");
      await uiVerify.snapshot("Standalone inherited model");
      await page.screenshot({
        path: testInfo.outputPath("standalone-default.png"),
      });
      await model.fill("test/temporary");
      await model.clear();
      await model.blur();
      await expect(model).toHaveValue("openai/gpt-5-mini");
    }
    await model.fill("test/model");
    await reasoning.selectOption("high");
    if (web) {
      await gateway.getByRole("radio", { name: "OpenAI", exact: true }).check();
      await expect(model).toHaveValue("gpt-5-mini");
      await expect(reasoning).toHaveValue("high");
    }
    await uiVerify.snapshot(`${id} Agent model and reasoning`);
    await page.screenshot({ path: testInfo.outputPath(`${id}-agent.png`) });
    await page.getByRole("button", { name: "Get Code", exact: true }).click();
    const result = commandSelection(
      await page
        .getByTestId(web ? "create-command" : "agent-command")
        .textContent()
    );
    expect(result.app?.kind ?? "chat").toBe(id);
    expect(result.gateway).toBe(web ? "openai" : undefined);
    expect(result.agent?.reasoning).toBe("high");
    expect(result.agent?.model).toBe(web ? undefined : "test/model");
    if (web) {
      await expect(
        page.getByRole("region", { name: "Selection summary" })
      ).toContainText("gpt-5-mini");
    }
  });
}

for (const name of ["Board", "No web app"]) {
  test(`Research survives switching from Chat to ${name}`, async ({
    page,
    uiVerify,
  }) => {
    uiVerify.disableAutoSnapshot();
    const app = encodeAppPreset({
      tools: ["@chatjs/deep-research"],
      plugins: [],
      gateway: "vercel",
    });
    await page.goto(`/create?tab=app&app=${app}`);
    await page.getByRole("radio", { name, exact: true }).click();
    await page.getByRole("tab", { name: "Agent", exact: true }).click();
    await page.getByRole("button", { name: "Agent presets" }).click();
    await page.getByRole("menuitem", { name: "Research", exact: true }).click();
    await expect(
      page.getByText("Research applied", { exact: true })
    ).toBeAttached();
    await page.getByRole("button", { name: "Get Code", exact: true }).click();
    const cmd = page.getByTestId(
      name === "Board" ? "create-command" : "agent-command"
    );
    const selection = commandSelection(await cmd.textContent());
    expect(selection.eve).toContain("@chatjs/deep-research");
    expect(selection.tools).toEqual([]);
  });
}

test("Standalone blocks export until an incompatible channel is removed", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  const app = encodeAppPreset({
    app: { kind: "none" },
    tools: [],
    plugins: [],
    eve: ["channel/web"],
  });
  await page.goto(`/create?app=${app}`);
  const code = page.getByRole("button", { name: "Get Code", exact: true });
  await code.click();
  await expect(page.getByRole("dialog")).toContainText("manual composition");
  await expect(page.getByTestId("agent-command")).toHaveCount(0);
  await uiVerify.snapshot("Standalone export with an incompatible channel");
  await page.screenshot({
    path: testInfo.outputPath("standalone-blocked.png"),
  });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Choose messaging channels" }).click();
  await page.getByTestId("eve-channel/web").getByRole("checkbox").click();
  await code.click();
  await expect(page.getByTestId("agent-command")).toBeVisible();
});

test("Board hosting changes survive replay of the exported selection", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.goto("/create?ui=board&tab=setup");
  const exportSelection = async () => {
    await page.getByRole("button", { name: "Get Code", exact: true }).click();
    const selection = commandSelection(
      await page.getByTestId("create-command").textContent()
    );
    await page.keyboard.press("Escape");
    return selection;
  };
  const initial = await exportSelection();
  const changeHosting = async () => {
    const group = page.getByRole("radiogroup", { name: "Hosting" });
    await group.getByText("Self-hosted", { exact: true }).click();
    await expect(
      page.getByRole("radio", { name: "Bring your own Postgres" })
    ).toBeChecked();
    await group.getByText("Vercel", { exact: true }).click();
    return await exportSelection();
  };
  const fresh = await changeHosting();
  await page.goto(`/create?tab=setup&app=${encodeAppPreset(initial)}`);
  expect(await changeHosting()).toEqual(fresh);
  expect(fresh.app).toEqual(initial.app);
  expect(fresh.storage).toBeUndefined();
  const postgres = {
    ...initial,
    app: { kind: "board", backend: "postgres" } as const,
    storage: { source: "vercel-blob", options: {} },
  };
  await page.goto(`/create?tab=setup&app=${encodeAppPreset(postgres)}`);
  const restored = await changeHosting();
  expect(restored.app).toEqual(postgres.app);
  expect(restored.storage).toEqual(postgres.storage);
});

test("Create restores provider options across apps and exports only active settings", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  const storage = {
    source: "s3",
    options: { bucket: "example", region: "us-east-1" },
  };
  const app = encodeAppPreset({
    app: { kind: "chat" },
    gateway: "vercel",
    storage,
    plugins: [],
    tools: [],
  });
  const radio = (name: string) =>
    page.getByRole("radio", { name, exact: true });
  const tab = async (name: string) => {
    await page.getByRole("tab", { name, exact: true }).click();
  };
  await page.goto(`/create?app=${app}`);
  await radio("Board").check();
  await tab("Setup");
  await radio("Bring your own Postgres").check();
  await expect(radio("S3")).toBeChecked();
  await radio("Vercel-managed").check();
  await tab("App");
  await radio("Chat").check();
  await page.getByRole("button", { name: "Get Code" }).click();
  expect(
    commandSelection(await page.getByTestId("create-command").textContent())
      .storage
  ).toEqual(storage);
});

test("gateway round trips isolate the exported picker and worker models", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  const model = "anthropic/claude-opus-5.5";
  const agent = {
    model,
    compaction: { model, threshold: 0.75 },
    reasoning: "provider-default" as const,
    defaultTools: true,
    approval: "never" as const,
  };
  const app = encodeAppPreset({
    gateway: "vercel",
    app: { kind: "chat", modelIds: [model] },
    agent,
    plugins: ["model-picker"],
    tools: [],
  });
  await page.goto(`/create?tab=agent&app=${app}`);
  const gateway = page.getByRole("radiogroup", { name: "Model gateway" });
  await gateway.getByRole("radio", { name: "OpenAI", exact: true }).check();
  await expect(page.getByRole("textbox", { name: "Model ID" })).toHaveValue(
    "gpt-5-mini"
  );
  const notice = page.getByText("Saved the previous gateway’s model settings");
  await expect(notice).toBeVisible();
  await uiVerify.snapshot("Create saves model choices by gateway");
  await page.screenshot({ path: testInfo.outputPath("gateway.png") });
  await page.getByRole("button", { name: "Get Code" }).click();
  const exported = commandSelection(
    await page.getByTestId("create-command").textContent()
  );
  expect(exported.gateway).toBe("openai");
  expect(exported.app).not.toHaveProperty("modelIds");
  expect(exported.agent?.compaction).toEqual({ threshold: 0.75 });
  await page.keyboard.press("Escape");
  await page.reload();
  await gateway
    .getByRole("radio", { name: "Vercel AI Gateway", exact: true })
    .check();
  await expect
    .poll(() =>
      decodeAppPreset(new URL(page.url()).searchParams.get("app") ?? "")
    )
    .toMatchObject({ app: { kind: "chat", modelIds: [model] }, agent });
});

test("a full preset can return from Board with overflow items inactive", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  const app = encodeAppPreset({
    app: { kind: "none" },
    plugins: [],
    tools: [],
    eve: Array.from(
      { length: 200 },
      (_, i) => `https://example.com/r/${i}.json`
    ),
  });
  await page.goto(`/create?ui=board&tab=agent&app=${app}`);
  await page.getByRole("button", { name: "Agent presets" }).click();
  await page.getByRole("menuitem", { name: "Coding", exact: true }).click();
  await page.getByRole("tab", { name: "App", exact: true }).click();
  await page.getByRole("radio", { name: "No web app", exact: true }).check();
  await expect(page.getByText("Kept 10 agent items inactive")).toBeVisible();
  await uiVerify.snapshot("Create keeps overflow agent items inactive");
  await page.screenshot({ path: testInfo.outputPath("inactive.png") });
  await page.getByRole("button", { name: "Get Code" }).click();
  const exported = commandSelection(
    await page.getByTestId("agent-command").textContent()
  );
  expect(exported.app?.kind).toBe("none");
  expect(exported.eve).toHaveLength(200);
  expect(exported.eve).toContain("instructions/coding");
});
