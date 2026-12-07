import cliPackage from "../../../packages/cli/package.json" with { type: "json" };
import { expect, test } from "@uiverify/playwright";
import type { Page } from "playwright/test";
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
import { uiBases } from "../../../packages/registry/ui-bases";

const shareUrl = async (page: Page, expectedState: string) => {
  await page.evaluate(async () => {
    await navigator.clipboard.writeText("");
  });
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const read = async () =>
    await page.evaluate(async () => await navigator.clipboard.readText());
  await expect.poll(read).toContain(expectedState);
  return await read();
};

test("Chat and Board app controls use the selected icon library", async ({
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
  await expect(
    chat.getByRole("link", { name: /^New Chat/u }).locator("svg")
  ).toHaveClass(/tabler-icon-plus/u);
  await expect(
    chat.getByRole("button", { name: "Send", exact: true }).locator("svg")
  ).toHaveClass(/tabler-icon-arrow-up/u);
  await uiVerify.snapshot("Chat app icons use Tabler");

  await page.goto(`/create/preview?item=preview-board-thread&preset=${preset}`);
  const board = page.getByRole("navigation", { name: "Board workspace" });
  await expect(
    board.getByRole("button", { name: "New channel" }).locator("svg")
  ).toHaveClass(/tabler-icon-plus/u);
  await expect(
    board.getByRole("button", { name: "Search threads" }).locator("svg")
  ).toHaveClass(/tabler-icon-search/u);
  await board.getByRole("button", { name: "Search threads" }).click();
  const closeSearch = page.getByRole("button", { name: "Close search" });
  await expect(closeSearch.locator("svg")).toHaveClass(/tabler-icon-x/u);
  await closeSearch.click();
  const thread = page.getByRole("complementary", { name: "Thread" });
  await expect(
    thread.getByRole("textbox", { name: "Reply to thread…" })
  ).toHaveAttribute("data-slot", "input-group-control");
  await thread.getByRole("button", { name: "Send later" }).click();
  const scheduling = page.getByRole("dialog", { name: "Send later" });
  await expect(scheduling).toHaveAttribute("data-slot", "popover-content");
  await uiVerify.snapshot("Board app icons and scheduling popover");
  await scheduling.getByPlaceholder("2h", { exact: true }).fill("1h");
  await scheduling.getByRole("option", { name: "1h", exact: true }).click();
  await scheduling.getByRole("button", { name: "Set", exact: true }).click();
  await expect(
    thread.getByRole("button", { name: "Schedule", exact: true })
  ).toBeVisible();
});

test("Board uses the shared appearance controls, live preview and export", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/create?ui=board");
  const frame = page.frameLocator("iframe[title=Preview]");
  const board = frame.getByTestId("factory-preview");
  await expect(board).toBeVisible();
  const thread = board.getByRole("complementary", { name: "Thread" });
  const draft = thread.getByRole("textbox", { name: "Reply to thread…" });
  await draft.fill("Keep this draft.");
  const html = frame.locator("html");
  const before = await html.evaluate((element) =>
    getComputedStyle(element).getPropertyValue("--primary")
  );
  const pick = async (label: RegExp, name: string) => {
    await page.getByRole("button", { name: label }).click();
    await page.getByRole("menuitemradio", { name, exact: true }).click();
    await page.keyboard.press("Escape");
  };
  await pick(/^Style /u, "Vega");
  await pick(/^Theme /u, "Blue");
  await pick(/^Heading /u, "Instrument Serif");
  await pick(/^Icon Library /u, "Tabler Icons");
  await expect(board).toHaveAttribute("data-style", "vega");
  await expect(html).not.toHaveCSS("--primary", before);
  await expect(html).toHaveCSS("--font-heading", /Instrument Serif/u);
  await expect(draft).toHaveValue("Keep this draft.");
  await expect(
    thread.getByRole("button", { name: "Attach files" }).locator("svg")
  ).toHaveAttribute("stroke-width", "2");
  await pick(/^Menu Default/u, "Inverted");
  await board.getByRole("link", { name: /^#docs/u }).click({ button: "right" });
  const contextMenu = frame.getByRole("menu");
  await expect(contextMenu).toHaveAttribute(
    "data-slot",
    "context-menu-content"
  );
  await expect
    .poll(
      async () =>
        await contextMenu.evaluate((menu) => {
          const root = menu.ownerDocument.documentElement;
          const foreground = getComputedStyle(root)
            .getPropertyValue("--foreground")
            .trim();
          return (
            getComputedStyle(menu)
              .getPropertyValue("--board-menu-bg")
              .trim() === foreground
          );
        })
    )
    .toBe(true);
  await page.keyboard.press("Escape");
  await thread.getByRole("button", { name: "Send later" }).click();
  await expect(frame.getByRole("dialog", { name: "Send later" })).toBeVisible();
  await expect(frame.locator("html")).toHaveAttribute(
    "data-menu-color",
    "inverted"
  );
  await uiVerify.snapshot("Board uses the common appearance editor");
  await page.keyboard.press("Escape");
  const scene = page.getByRole("group", { name: "Preview scene" });
  await scene.getByRole("button", { name: "Tasks", exact: true }).click();
  const taskDraft = board.getByRole("textbox", { name: "Start a task…" });
  await taskDraft.fill("Keep this task draft");
  const startTask = board.getByRole("button", {
    name: "Start task",
    exact: true,
  });
  await expect(startTask).not.toHaveAttribute("data-variant", "default");

  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  const code = await page.getByTestId("appearance-preset-code").textContent();
  expect(decodePreset(code ?? "")).toMatchObject({
    style: "vega",
    theme: "blue",
    fontHeading: "instrument-serif",
    menuColor: "inverted",
  });
  await page.getByRole("button", { name: "Radix UI", exact: true }).click();
  await expect(startTask).toHaveAttribute("data-variant", "default");
  await expect(taskDraft).toHaveValue("Keep this task draft");
  await page.getByRole("switch", { name: "Use pointer on buttons" }).check();
  await expect(page.getByTestId("create-command")).toContainText(
    `--preset ${code} --base radix --no-rtl --pointer`
  );
  await page.getByRole("button", { name: "Theme", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Copy Theme", exact: true })
  ).toBeEnabled();
  await expect(page.locator("pre")).toContainText("--primary:");
  await page.keyboard.press("Escape");
  const shared = await shareUrl(page, `preset=${code}`);
  const params = new URL(shared).searchParams;
  expect(params.get("preset")).toBe(code);
  expect(params.get("ui")).toBe("board");
  expect(params.get("base")).toBe("radix");
  await page.goto(shared);
  await expect(
    board.getByRole("textbox", { name: "Start a task…" })
  ).toBeVisible();
  await expect(board).toHaveAttribute("data-style", "vega");
  await expect(board).toHaveAttribute("data-base", "radix");
  await scene.getByRole("button", { name: "Thread", exact: true }).click();
  const radixReply = board.getByRole("complementary", { name: "Thread" });
  const schedule = radixReply.getByRole("button", { name: "Send later" });
  await schedule.click();
  await expect(
    frame.getByRole("dialog", { name: "Send later" })
  ).toHaveAttribute("data-state", "open");
  await page.keyboard.press("Escape");
  await expect(schedule).toBeFocused();
});

test("Create selects one primary UI and exports the matching setup", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  const boardRequests: string[] = [];
  page.on("request", (request) => {
    if (/^\/board(?:\/|$)/u.test(new URL(request.url()).pathname)) {
      boardRequests.push(request.url());
    }
  });
  await page.goto("/create");
  await page.getByRole("tab", { name: "App", exact: true }).click();
  const picker = page.getByRole("radiogroup", { name: "Primary UI" });
  const chat = picker.getByRole("radio", { name: "Chat", exact: true });
  const board = picker.getByRole("radio", { name: "Board", exact: true });
  await expect(picker.getByRole("radio")).toHaveCount(2);
  await expect(chat).toBeChecked();
  await picker.getByText("Board", { exact: true }).click();
  await expect(board).toBeChecked();
  await expect(chat).not.toBeChecked();
  await expect(
    page.getByRole("tab", { name: "Appearance", exact: true })
  ).toBeVisible();
  const pluginsTab = page.getByRole("tab", { name: "Plugins", exact: true });
  const agentTab = page.getByRole("tab", { name: "Agent", exact: true });
  const setupTab = page.getByRole("tab", { name: "Setup", exact: true });
  await expect(pluginsTab).toBeVisible();
  const frame = page.frameLocator("iframe[title=Preview]");
  const preview = frame.getByTestId("factory-preview");
  const thread = preview.getByRole("complementary", { name: "Thread" });
  await expect(thread).toBeVisible();
  const sidebar = preview.getByRole("navigation", { name: "Board workspace" });
  await expect(sidebar).toHaveAttribute("data-slot", "board-sidebar");
  await expect(sidebar.getByRole("link", { name: "Settings" })).toBeVisible();
  await expect(sidebar.locator(".brand")).toHaveText("My Factory");
  const searchButton = sidebar.getByRole("button", { name: "Search threads" });
  await expect(searchButton).toHaveCSS("font-size", "13px");
  await expect(searchButton).toHaveCSS("font-weight", "400");
  await expect(searchButton).toHaveAttribute(
    "aria-keyshortcuts",
    "Meta+K Control+K"
  );
  const composer = thread.locator('[data-slot="board-composer"]');
  await expect(
    composer.getByRole("button", { name: "Labels for this message" })
  ).toBeVisible();
  await expect(
    composer.getByRole("button", { name: "Send later" })
  ).toBeVisible();
  await uiVerify.snapshot("Board configuration and open thread");
  await page.screenshot({
    path: testInfo.outputPath("app-picker-desktop.png"),
  });

  await pluginsTab.click();
  const searchSetting = page.getByRole("switch", {
    name: "Search",
    exact: true,
  });
  const viewerSetting = page.getByRole("switch", {
    name: "Image viewer",
    exact: true,
  });
  const videoViewer = page.getByRole("switch", {
    name: "Video viewer",
    exact: true,
  });
  const spreadsheetViewer = page.getByRole("switch", {
    name: "Spreadsheet viewer",
    exact: true,
  });
  await expect(page.getByRole("switch", { name: "Guest chat" })).toHaveCount(0);
  await page.getByRole("button", { name: "About Search", exact: true }).click();
  const searchDetails = page.getByRole("heading", {
    name: "Search",
    exact: true,
  });
  await expect(searchDetails).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(searchDetails).toBeHidden();
  await expect(videoViewer).not.toBeChecked();
  await expect(spreadsheetViewer).not.toBeChecked();
  await videoViewer.click();
  await expect(videoViewer).toBeChecked();
  await spreadsheetViewer.click();
  await expect(spreadsheetViewer).toBeChecked();
  const attachments = thread.getByRole("list", { name: "Attachments" });
  const videoCard = attachments
    .getByRole("listitem")
    .filter({ hasText: "Example video.mp4" });
  const spreadsheetCard = attachments
    .getByRole("listitem")
    .filter({ hasText: "Launch budget.csv" });
  const expand = videoCard.getByRole("button", { name: "Open video" });
  await expect(attachments.getByRole("listitem")).toHaveCount(3);
  await expect(spreadsheetCard).toContainText("CSV · 41 B");
  await expect(
    spreadsheetCard.getByRole("button", { name: "Download Launch budget.csv" })
  ).toBeVisible();
  await expect(expand).toBeVisible();
  expect(
    await expand.evaluate((element) => {
      const mediaBounds = element
        .closest(".attachment-frame")
        ?.getBoundingClientRect();
      const button = element.getBoundingClientRect();
      return (
        mediaBounds !== undefined &&
        button.left >= mediaBounds.left &&
        button.right <= mediaBounds.right &&
        button.top >= mediaBounds.top &&
        button.bottom <= mediaBounds.bottom
      );
    })
  ).toBe(true);
  await expand.focus();
  await expect(videoCard).toHaveCSS("outline-style", "solid");
  await expect(spreadsheetCard).toHaveCSS("outline-style", "none");
  await uiVerify.snapshot("Board mixed attachments and video focus");
  await expand.press("Enter");
  await expect(
    frame.getByRole("dialog", { name: "Video preview" }).locator("video")
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await spreadsheetCard
    .getByRole("button", { name: "Open spreadsheet" })
    .click();
  await expect(
    frame.getByRole("dialog", { name: "Launch budget.csv" }).getByRole("grid")
  ).toContainText("Hosting");
  await page.keyboard.press("Escape");
  await expect(searchSetting).toBeChecked();
  await expect(viewerSetting).toBeChecked();
  const openImage = thread.getByRole("button", {
    name: "Social card.jpg",
    exact: true,
  });
  await openImage.click();
  await expect(
    frame.getByRole("dialog", { name: "Social card.jpg" }).getByRole("img")
  ).toBeVisible();
  await uiVerify.snapshot("Board image attachment in the shared image viewer");
  await page.keyboard.press("Escape");
  await viewerSetting.uncheck();
  const externalImage = page.waitForEvent("popup");
  await openImage.click();
  const popup = await externalImage;
  await popup.close();
  await expect(
    frame.getByRole("dialog", { name: "Social card.jpg" })
  ).toHaveCount(0);
  await searchButton.click();
  const searchDialog = frame.getByRole("dialog", {
    name: "Search Board threads",
  });
  const searchInput = searchDialog.getByRole("combobox", {
    name: "Search threads",
  });
  await expect(searchInput).toBeFocused();
  const guide = searchDialog.getByRole("option", {
    name: /^Publishing guide/u,
  });
  await expect(guide).toContainText("#project-factory/docs");
  await expect(guide).not.toContainText("**Publishing guide**");
  await uiVerify.snapshot("Board search and recent threads");
  await searchInput.fill("title wrapping");
  await searchDialog
    .getByRole("option", { name: /Choose a title wrapping rule/u })
    .click();
  await expect(thread).toContainText("Choose a title wrapping rule");

  await sidebar.getByRole("button", { name: "Hide the sidebar" }).click();
  const expandSidebar = frame.getByRole("button", { name: "Show the sidebar" });
  await expandSidebar.press("Control+k");
  await expect(searchInput).toHaveValue("");
  await expect(searchInput).toBeFocused();
  await searchInput.press("Escape");
  await expect(searchDialog).toBeHidden();
  await expandSidebar.click();
  await searchSetting.uncheck();
  await expect(searchButton).toHaveCount(0);

  await setupTab.click();
  const setup = page.getByTestId("setup-scroll");
  await expect(setup).toContainText("DATABASE_URL");
  await expect(setup).not.toContainText(
    /AI_GATEWAY_API_KEY|FACTORY_BOARD_SECRET/u
  );
  await expect(
    page
      .getByRole("region", { name: "Authentication" })
      .getByRole("checkbox", { name: "GitHub OAuth" })
  ).toBeChecked();
  await uiVerify.snapshot("Board Setup choices");

  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  await sidebar.getByRole("link", { name: /^Tasks/u }).click();
  await expect(
    preview.getByRole("textbox", { name: "Start a task…" })
  ).toBeVisible();
  await preview
    .locator(".task-rows")
    .getByRole("link", { name: /Choose a title wrapping rule/u })
    .click();
  await thread
    .getByRole("textbox", { name: "Reply to thread…" })
    .fill("Please allow two lines.");
  await thread.getByRole("button", { name: "Send", exact: true }).click();
  await expect(
    thread.getByText("Please allow two lines.", { exact: true })
  ).toHaveCount(1);
  await expect(
    thread.getByText("Please allow two lines.", { exact: true })
  ).toBeVisible();
  expect(boardRequests).toEqual([]);
  await expect(
    preview.getByText(/use your decision to update the task/u)
  ).toBeVisible();
  await agentTab.click();
  await expect(page.getByRole("switch", { name: "Factory agent" })).toHaveCount(
    0
  );
  await expect(page.getByRole("textbox", { name: "Model ID" })).toBeVisible();

  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  const command = page.getByTestId("create-command");
  await expect(command).toContainText(
    `chat-js@${cliPackage.version} create my-factory`
  );
  await expect(command).toContainText("/create/factory/factory-board.json");
  await expect(command).toContainText(
    "install-factory.mts --board-backend managed --no-image-viewer --video-viewer --spreadsheet-viewer"
  );
  const disabledPreset = /--app-preset (?<value>agent1_[A-Za-z0-9_-]+)/u.exec(
    (await command.textContent()) ?? ""
  )?.groups?.value;
  expect(decodeAppPreset(disabledPreset ?? "").plugins).toEqual([]);
  await uiVerify.snapshot("Board-only install command");
  await page.keyboard.press("Escape");

  const shared = await shareUrl(page, "boardVideo=true");
  const params = new URL(shared).searchParams;
  expect(params.get("ui")).toBe("board");
  expect(params.has("preset")).toBe(true);
  expect(params.has("factory")).toBe(false);
  expect(params.get("boardVideo")).toBe("true");
  expect(params.get("boardSpreadsheets")).toBe("true");
  expect(params.get("boardSearch")).toBe("false");
  expect(params.get("boardImages")).toBe("false");
  expect(params.get("tab")).toBe("agent");
  await page.goto(shared);
  await expect(agentTab).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  await expect(preview).toBeVisible();
  await pluginsTab.click();
  await expect(searchSetting).not.toBeChecked();
  await expect(viewerSetting).not.toBeChecked();
  await expect(videoViewer).toBeChecked();
  await expect(spreadsheetViewer).toBeChecked();
  await agentTab.click();
  await expect(page.getByRole("switch", { name: "Factory agent" })).toHaveCount(
    0
  );
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  await expect(command).toContainText(
    "install-factory.mts --board-backend managed --no-image-viewer --video-viewer --spreadsheet-viewer"
  );
  await page.keyboard.press("Escape");

  await page.getByRole("tab", { name: "App", exact: true }).click();
  await chat.check();
  await expect(board).not.toBeChecked();
  await expect(preview).toHaveCount(0);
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
  await expect(command).not.toContainText("install-factory.mts");
});

test("UI SDK keeps the Factory Board preview and export in sync", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.goto("/create?base=ui-sdk&tab=app");
  await page.getByText("Board", { exact: true }).click();
  const frame = page.frameLocator("iframe[title=Preview]");
  const board = frame.getByTestId("factory-preview");
  await expect(board).toHaveAttribute("data-base", "ui-sdk");

  const reply = board.getByRole("textbox", { name: "Reply to thread…" });
  await reply.fill("Keep this Board draft");
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  const sdk = page.getByRole("button", { name: "UI SDK Beta", exact: true });
  await expect(sdk).toHaveAttribute("aria-pressed", "true");
  const command = page.getByTestId("create-command");
  await expect(command).toContainText("create my-factory");
  await expect(command).toContainText("--base ui-sdk");
  const enabledPreset = /--app-preset (?<value>agent1_[A-Za-z0-9_-]+)/u.exec(
    (await command.textContent()) ?? ""
  )?.groups?.value;
  expect(decodeAppPreset(enabledPreset ?? "").plugins).toEqual([
    "board-search",
  ]);
  await expect(command).toContainText("factory-shared-ui.json");
  await expect(command).toContainText("install-factory.mts");
  await uiVerify.snapshot("Board Get Code UI SDK");
  await page.screenshot({
    path: testInfo.outputPath("board-get-code-ui-sdk.png"),
  });

  await page.getByRole("button", { name: "Radix UI", exact: true }).click();
  await expect(board).toHaveAttribute("data-base", "radix");
  await sdk.click();
  await expect(board).toHaveAttribute("data-base", "ui-sdk");
  await expect(reply).toHaveValue("Keep this Board draft");
  await page
    .getByRole("dialog", { name: "Create your ChatJS app" })
    .getByRole("button", { name: "Close", exact: true })
    .click();

  const shared = await shareUrl(page, "base=ui-sdk");
  expect(new URL(shared).searchParams.get("ui")).toBe("board");
  await page.goto(shared);
  await expect(board).toHaveAttribute("data-base", "ui-sdk");
  await expect(reply).toBeVisible();
  const search = board.getByRole("button", {
    name: "Search threads",
    exact: true,
  });
  await search.click();
  const dialog = frame.getByRole("dialog", { name: "Search Board threads" });
  await expect(
    dialog.getByRole("option", { name: /^Publishing guide/u })
  ).toBeVisible();
  await dialog
    .getByRole("combobox", { name: "Search threads" })
    .press("Escape");
  await expect(dialog).toBeHidden();
});

for (const base of uiBases) {
  test(`switching Chat and Board preserves the ${base} appearance and app settings`, async ({
    page,
    uiVerify,
  }) => {
    uiVerify.disableAutoSnapshot();
    const preset = encodePreset({
      ...DEFAULT_PRESET_CONFIG,
      style: "vega",
      theme: "blue",
    });
    const app = encodeAppPreset({
      gateway: "vercel",
      plugins: ["feedback", "search"],
      tools: [],
    });
    const settings = new URLSearchParams({
      tab: "app",
      preset,
      base,
      rtl: "true",
      pointer: "true",
      app,
      boardVideo: "true",
    });
    await page.goto(`/create?${settings}`);
    const picker = page.getByRole("radiogroup", { name: "Primary UI" });
    const frame = page.frameLocator("iframe[title=Preview]");
    const expectConfiguration = async (ui: "Chat" | "Board") => {
      const board = ui === "Board";
      await expect(
        picker.getByRole("radio", { name: ui, exact: true })
      ).toBeChecked();
      const preview = frame.getByTestId(
        board ? "factory-preview" : "chat-preview"
      );
      await expect(preview).toHaveAttribute("data-base", base);
      await expect(preview).toHaveAttribute("data-style", "vega");
      await expect(frame.locator("html")).toHaveAttribute("dir", "rtl");
      await page.getByRole("button", { name: "Get Code", exact: true }).click();
      const dialog = page.getByRole("dialog", {
        name: "Create your ChatJS app",
      });
      await expect(dialog.getByTestId("appearance-preset-code")).toHaveText(
        preset
      );
      const command = dialog.getByTestId("create-command");
      await expect(command).toContainText(
        `--preset ${preset} --base ${base} --rtl --pointer`
      );
      if (board) {
        await expect(command).toContainText("create my-factory");
        await expect(command).toContainText("--video-viewer");
      } else {
        await expect(command).toContainText("create my-chat");
        expect(
          decodeAppPreset(
            (await dialog.getByTestId("app-preset-code").textContent()) ?? ""
          ).plugins
        ).toContain("feedback");
      }
      await dialog.getByRole("button", { name: "Close", exact: true }).click();
    };
    await expectConfiguration("Chat");
    await picker.getByText("Board", { exact: true }).click();
    await expectConfiguration("Board");
    await picker.getByText("Chat", { exact: true }).click();
    await expectConfiguration("Chat");
    await frame.getByRole("button", { name: /Search chats/u }).click();
    const search = frame.getByRole("combobox", {
      name: "Search conversations",
    });
    await expect(search).toBeVisible();
    await search.press("Escape");
    await expect(search).toBeHidden();
  });
}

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
  await navigation.getByRole("link", { name: "Infrastructure" }).click();
  const backend = page.getByRole("radiogroup", { name: "Board backend" });
  const managed = backend.getByRole("radio", { name: "Vercel-managed" });
  const postgres = backend.getByRole("radio", {
    name: "Bring your own Postgres",
  });
  await expect(managed).toBeChecked();
  const authentication = page.getByRole("region", { name: "Authentication" });
  await expect(authentication).toContainText("Board uses your ChatJS sign-in.");
  await expect(authentication.locator("label")).toHaveCount(3);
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
  const storage = page.getByRole("radiogroup", {
    name: "File storage",
  });
  await expect(storage).toHaveCount(0);
  const infrastructure = page.getByRole("region", { name: "Infrastructure" });
  await infrastructure.scrollIntoViewIfNeeded();
  await expect(
    infrastructure.getByRole("heading", { name: "Database" })
  ).toBeVisible();
  await expect(infrastructure).toContainText("DATABASE_URL");
  await expect(infrastructure).toContainText("Included with Vercel Board.");
  await uiVerify.snapshot("Board Setup with a Vercel-managed backend");
  await page.screenshot({ path: testInfo.outputPath("managed.png") });

  await postgres.check();
  await expect(page.getByTestId("setup-scroll")).toContainText(
    "ChatJS and Board share one PostgreSQL database by default."
  );
  await expect(page).toHaveURL(/boardBackend=postgres/u);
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
  await expect(infrastructure).toContainText(
    "Use temporary storage for local development."
  );
  const sharedMemory = await shareUrl(page, "boardBackend=postgres");
  expect(
    decodeAppPreset(new URL(sharedMemory).searchParams.get("app") ?? "").storage
      ?.source
  ).toBe("memory");

  const r2 = storage.getByRole("radio", { name: "Cloudflare R2" });
  await r2.check();
  const bucket = page.getByLabel("Storage bucket", { exact: true });
  await expect(bucket).toBeVisible();
  await bucket.fill("factory-fixtures");
  await expect(page).toHaveURL(/[?&]app=agent1_/u);
  await bucket.scrollIntoViewIfNeeded();
  await uiVerify.snapshot("Board Postgres with Cloudflare R2");

  await page.getByRole("button", { name: "Your app summary" }).click();
  const summary = page.getByRole("complementary", { name: "Your app summary" });
  await expect(summary).toContainText("Bring your own Postgres");
  await summary.getByRole("button", { name: "Setup requirements" }).click();
  await expect(page.getByLabel("Environment and access")).toContainText(
    "Set FACTORY_BOARD_DATABASE_URL only if you want a separate Board database."
  );
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  const shared = await shareUrl(page, "boardBackend=postgres");
  expect(new URL(shared).searchParams.get("boardBackend")).toBe("postgres");
  expect(new URL(shared).searchParams.get("boardAuth")).toBe("google");
  await page.goto(shared);
  await setup.click();
  await expect(postgres).toBeChecked();
  await expect(r2).toBeChecked();
  await expect(bucket).toHaveValue("factory-fixtures");
  await expect(
    authentication.getByRole("checkbox", { name: "Google OAuth" })
  ).toBeChecked();
  const getCode = page.getByRole("button", { name: "Get Code", exact: true });
  await getCode.click();
  await expect(page.getByTestId("create-command")).toContainText(
    "--board-backend postgres"
  );
  const command = await page.getByTestId("create-command").textContent();
  const preset = /--app-preset (?<value>agent1_[A-Za-z0-9_-]+)/u.exec(
    command ?? ""
  )?.groups?.value;
  const exported = decodeAppPreset(preset ?? "");
  expect(exported.auth).toEqual(["google"]);
  expect(exported.storage).toEqual({
    source: "r2",
    options: { bucket: "factory-fixtures" },
  });
  const requirements = page
    .getByRole("dialog", { name: "Create your ChatJS app" })
    .getByText("After installation", { exact: true });
  await requirements.click();
  const checklist = page.getByLabel("Environment and access");
  await expect(
    checklist.getByRole("heading", { name: "Database" })
  ).toBeVisible();
  await expect(
    checklist.getByRole("heading", { name: "File storage" })
  ).toBeVisible();
  await expect(checklist).toContainText("Cloudflare R2");
  await expect(checklist).toContainText("R2_ACCOUNT_ID");
  await expect(
    checklist.getByText("DATABASE_URL", { exact: true })
  ).toHaveCount(1);
  await expect(
    checklist.getByText("FACTORY_BOARD_DATABASE_URL", { exact: true })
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
  await managed.check();
  await getCode.click();
  await expect(page.getByTestId("create-command")).toContainText(
    "--board-backend managed"
  );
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

test("Board shares Chat's gateway catalog and exports the selected adapter", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.emulateMedia({ colorScheme: "light" });
  const setup = page.getByRole("tab", { name: "Setup", exact: true });
  const gateway = page.getByRole("radiogroup", { name: "Model gateway" });
  await page.goto("/create");
  await setup.click();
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
  await setup.click();
  await expect(gateway.getByRole("radio")).toHaveCount(chatLabels.length);
  expect(
    await gateway
      .getByRole("radio")
      .evaluateAll((radios) =>
        radios.map((radio) => radio.getAttribute("aria-label"))
      )
  ).toEqual(chatLabels);
  await gateway.getByRole("radio", { name: "OpenAI", exact: true }).check();
  const gatewaySection = page.locator("#setup-gateway");
  await expect(gatewaySection).not.toContainText(
    /OPENAI_API_KEY|AI_GATEWAY_API_KEY/u
  );
  await uiVerify.snapshot("Board setup with the shared gateway catalog");
  await page.screenshot({ path: testInfo.outputPath("board-gateways.png") });
  const agent = page.getByRole("tab", { name: "Agent", exact: true });
  await agent.click();
  const model = page.getByRole("textbox", { name: "Model ID" });
  await expect(model).toHaveValue("gpt-5-mini");
  await model.fill("gpt-5-nano");
  await expect(model).toHaveAttribute("aria-invalid", "false");

  const shared = await shareUrl(page, "boardGateway=openai");
  expect(new URL(shared).searchParams.get("boardGateway")).toBe("openai");
  await page.goto(shared);
  await agent.click();
  await expect(model).toHaveValue("gpt-5-nano");
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  const command = await page.getByTestId("create-command").textContent();
  const preset = /--app-preset (?<value>agent1_[A-Za-z0-9_-]+)/u.exec(
    command ?? ""
  )?.groups?.value;
  expect(decodeAppPreset(preset ?? "").gateway).toBe("openai");
  expect(command).toContain('"model":"gpt-5-nano"');
  await page
    .getByRole("dialog", { name: "Create your ChatJS app" })
    .getByText("After installation", { exact: true })
    .click();
  const checklist = page.getByLabel("Environment and access");
  await expect(
    checklist.getByText("OPENAI_API_KEY", { exact: true })
  ).toBeVisible();
  await expect(checklist).not.toContainText("AI_GATEWAY_API_KEY");
});

test("Factory agent settings survive sharing and configure the generated worker", async ({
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
  await page.goto("/create?ui=board&factory=false");
  const agent = page.getByRole("tab", { name: "Agent", exact: true });
  await agent.click();
  await expect(
    page.getByRole("heading", { name: "Build your agent" })
  ).toBeVisible();
  const model = page.getByRole("textbox", { name: "Model ID" });
  const reasoning = page.getByLabel("Reasoning effort");
  const webFetch = page.getByTestId("eve-tool/web_fetch").getByRole("checkbox");
  const glob = page.getByTestId("eve-tool/glob").getByRole("checkbox");
  const browser = page
    .getByTestId("eve-extension/agent-browser")
    .getByRole("checkbox");
  const editFile = page.getByTestId("eve-tool/edit_file");
  await expect(editFile.getByRole("checkbox")).toBeChecked();
  await expect(editFile.getByRole("checkbox")).toBeDisabled();
  const narrate = page.getByTestId("eve-tool/narrate");
  await expect(narrate.getByRole("checkbox")).toBeChecked();
  await expect(narrate.getByRole("checkbox")).toBeDisabled();
  await expect(narrate).toContainText("Included by Factory.");
  await narrate.getByRole("button", { name: "About Narrate" }).click();
  const narrateDetails = page
    .getByRole("dialog")
    .filter({ hasText: "Narrate" });
  await expect(narrateDetails).toContainText("Requires Chromium and FFmpeg");
  await expect(narrateDetails).toContainText("Source: Factory");
  await uiVerify.snapshot("Factory bundled Narrate tool");
  await page.keyboard.press("Escape");
  await expect(narrateDetails).toBeHidden();
  await expect(model).toHaveValue("anthropic/claude-opus-5.5");
  await expect(webFetch).toBeChecked();
  await expect(browser).toBeChecked();
  await model.fill("openai/gpt-4.1-mini");
  await reasoning.selectOption("low");
  await expect
    .poll(() => new URL(page.url()).searchParams.get("factoryAgent"))
    .toContain('"reasoning":"low"');
  await webFetch.click();
  await expect(webFetch).not.toBeChecked();
  await glob.click();
  await expect(glob).toBeChecked();
  await browser.click();
  await expect(browser).not.toBeChecked();
  const boardTools = page.getByRole("checkbox", {
    name: /Board tools and triggers/u,
  });
  await expect(boardTools).toBeChecked();
  await expect(boardTools).toBeDisabled();
  const memory = page.getByTestId("eve-memory/file").getByRole("checkbox");
  await memory.check();
  await page.getByTestId("eve-connection/linear").getByRole("checkbox").check();
  await page.getByTestId("eve-channel/discord").getByRole("checkbox").check();
  await page
    .getByTestId("eve-instrumentation/braintrust")
    .getByRole("checkbox")
    .check();
  await expect(
    page.getByTestId("eve-instrumentation/otel").getByRole("checkbox")
  ).toBeChecked();
  await expect(
    page.getByRole("radio", { name: "Vercel Sandbox" })
  ).toBeChecked();
  await expect(page.getByRole("radio", { name: "Docker" })).toBeDisabled();
  await page.getByRole("textbox", { name: "Search skills.sh" }).fill("react");
  await page
    .getByRole("button", { name: "Search skills", exact: true })
    .click();
  await page.getByRole("checkbox", { name: /React best practices/u }).check();
  await boardTools.scrollIntoViewIfNeeded();
  await uiVerify.snapshot("Board agent extension and channel");
  await model.scrollIntoViewIfNeeded();
  await uiVerify.snapshot("Board agent configuration");

  const getCode = page.getByRole("button", { name: "Get Code", exact: true });
  const command = page.getByTestId("create-command");
  await getCode.click();
  await expect(command).toContainText("--agent");
  await expect(command).toContainText('"model":"openai/gpt-4.1-mini"');
  await expect(command).toContainText('"reasoning":"low"');
  await expect(command).toContainText('"tool/glob"');
  await expect(command).toContainText('"memory/file"');
  await expect(command).toContainText('"connection/linear"');
  await expect(command).toContainText('"channel/discord"');
  await expect(command).toContainText('"instrumentation/braintrust"');
  await expect(command).toContainText(
    '"@skills/vercel-labs/agent-skills/vercel-react-best-practices"'
  );
  await expect(command).not.toContainText('"tool/web_fetch"');
  await expect(command).not.toContainText('"extension/agent-browser"');
  await expect(command).not.toContainText('"tool/narrate"');
  await page.keyboard.press("Escape");

  const shared = await shareUrl(page, "factoryAgent=");
  await page.goto(shared);
  await agent.click();
  await expect(model).toHaveValue("openai/gpt-4.1-mini");
  await expect(reasoning).toHaveValue("low");
  await expect(webFetch).not.toBeChecked();
  await expect(browser).not.toBeChecked();
  await expect(glob).toBeChecked();
  await expect(memory).toBeChecked();

  await model.fill("invalid model ID");
  await getCode.click();
  await expect(
    page.getByRole("button", { name: "Copy Command", exact: true })
  ).toBeDisabled();
  await page.getByRole("button", { name: "Edit model", exact: true }).click();
  await expect(model).toBeFocused();
  await expect(model).toHaveAttribute("aria-invalid", "true");

  await expect(page.getByRole("switch", { name: "Factory agent" })).toHaveCount(
    0
  );
});

test("Factory mobile preview keeps task and thread navigation reachable", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 390, height: 880 });
  await page.goto("/create?ui=board&size=390");
  const frame = page.frameLocator("iframe[title=Preview]");
  await expect
    .poll(
      async () => await frame.locator("html").evaluate(() => window.innerWidth)
    )
    .toBeLessThan(900);
  const preview = frame.getByTestId("factory-preview");
  const thread = preview.getByRole("complementary", { name: "Thread" });
  const attachments = thread.getByRole("list", { name: "Attachments" });
  await expect(attachments.getByRole("listitem")).toHaveCount(3);
  expect(
    await attachments.getByRole("listitem").evaluateAll((items) => {
      const [image, video, sheet] = items.map((item) =>
        item.getBoundingClientRect()
      );
      return (
        image !== undefined &&
        video !== undefined &&
        sheet !== undefined &&
        image.bottom <= video.top &&
        video.bottom <= sheet.top &&
        image.width === sheet.width
      );
    })
  ).toBe(true);
  await thread.getByRole("button", { name: "Close (Esc)" }).click();
  const showSidebar = preview.getByRole("button", { name: "Show the sidebar" });
  await showSidebar.click();
  const sidebar = preview.getByRole("navigation", { name: "Board workspace" });
  await expect(
    sidebar.getByRole("button", { name: "Hide the sidebar" })
  ).toBeVisible();
  await expect(showSidebar).toHaveCount(0);
  await uiVerify.snapshot("Factory mobile sidebar open");
  await sidebar.getByRole("button", { name: "Search threads" }).click();
  const searchDialog = frame.getByRole("dialog", {
    name: "Search Board threads",
  });
  await searchDialog
    .getByRole("combobox", { name: "Search threads" })
    .fill("Publishing guide");
  await searchDialog
    .getByRole("option", { name: /^Publishing guide/u })
    .click();
  await expect(
    thread.getByRole("heading", { name: "Publishing guide", exact: true })
  ).toBeVisible();
  await expect(sidebar).toBeHidden();
  await thread.getByRole("button", { name: "Close (Esc)" }).click();
  await preview.getByRole("button", { name: "Show the sidebar" }).click();
  await preview.getByRole("link", { name: /^Tasks/u }).click();
  await preview
    .locator(".task-rows")
    .getByRole("link", { name: /Choose a title wrapping rule/u })
    .click();
  await expect(
    thread.getByRole("textbox", { name: "Reply to thread…" })
  ).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "Appearance", exact: true })
  ).toHaveAttribute("aria-selected", "true");
  await uiVerify.snapshot("Factory mobile task thread");

  await page.getByRole("tab", { name: "App", exact: true }).click();
  const picker = page.getByRole("radiogroup", { name: "Primary UI" });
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
  expect(cardSizes).toHaveLength(2);
  expect(cardSizes[0]).toEqual(cardSizes[1]);
  await uiVerify.snapshot("Equal-size mobile app interface cards");
  await page.screenshot({ path: testInfo.outputPath("app-picker-mobile.png") });
  await board.press("ArrowUp");
  await expect(chat).toBeChecked();
  await expect(board).not.toBeChecked();
});
