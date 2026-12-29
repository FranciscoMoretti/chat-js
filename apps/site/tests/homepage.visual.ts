import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { boardMark, chatMark } from "@chatjs/brand/identity";
import type { Page, Locator } from "playwright";
import { readInstallationInput } from "../../../packages/registry/app-preset";
import { siteLinks } from "../lib/site-config";

// Run through bun test:visual:home against the worktree's site dev server.
const url = `http://localhost:${process.env.PORT}/`;
const output = fileURLToPath(
  new URL("../uiverify-screenshots/homepage/", import.meta.url)
);
const openingSizes = [
  { width: 320, height: 568 },
  { width: 375, height: 654 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 820, height: 835 },
  { width: 844, height: 390 },
  { width: 1024, height: 768 },
  { width: 1089, height: 1193 },
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1725, height: 900 },
  { width: 1719, height: 1229 },
  { width: 2560, height: 900 },
];
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const errors: string[] = [];

const expectBoardDemo = process.env.NEXT_PUBLIC_BOARD_DEMO_LIVE !== "0";
const demoControl = (region: Locator | Page) =>
  expectBoardDemo
    ? region.getByRole("button", { name: "Demos", exact: true })
    : region.getByRole("link", { name: /^Live demo/u });

const checkNavigation = async (
  region: Locator,
  size: { width: number; height: number }
) => {
  const mobile = size.width <= 700;
  const menu = region.getByRole("button", { name: "Menu", exact: true });
  const docsLink = region.getByRole("link", { name: "Docs", exact: true });
  const repoLink = region.getByRole("link", { name: "ChatJS on GitHub" });
  assert.ok(await repoLink.locator("svg").isVisible());
  assert.equal(await repoLink.getAttribute("href"), siteLinks.github);
  if (mobile) {
    assert.equal(await docsLink.count(), 0);
    assert.ok(await region.getByRole("link", { name: "New" }).isVisible());
    await menu.click();
    await docsLink.waitFor();
    if (size.width === 390) {
      await region
        .page()
        .screenshot({ path: `${output}canopy-mobile-menu.png` });
    }
  } else {
    assert.equal(await menu.count(), 0);
  }
  const destinations = await region.getByRole("link").evaluateAll((links) =>
    links.map((link) => ({
      name: (link.getAttribute("aria-label") ?? link.textContent ?? "").trim(),
      href: link.getAttribute("href"),
      x: link.getBoundingClientRect().left,
      right: link.getBoundingClientRect().right,
    }))
  );
  const home = destinations.find((link) => link.name === "ChatJS home");
  const docs = destinations.find((link) => link.name === "Docs");
  const trigger = demoControl(region);
  const demo = await trigger.evaluate((el) => ({
    x: el.getBoundingClientRect().left,
    right: el.getBoundingClientRect().right,
  }));
  const create = destinations.find((link) => link.name === "Create");
  const newApp = destinations.find((link) => /^New\s*\+?$/u.test(link.name));
  assert.ok(docs && create && newApp, JSON.stringify(destinations));
  assert.equal(docs.href, "/docs");
  if (expectBoardDemo) {
    await trigger.press("Enter");
    const chat = region.getByRole("link", {
      name: /^Chat .*Personal AI assistant/u,
    });
    const board = region.getByRole("link", {
      name: /^Board .*Collaborative workspace/u,
    });
    await chat.waitFor();
    assert.equal(await chat.getAttribute("href"), siteLinks.demo);
    assert.equal(await board.getAttribute("href"), siteLinks.boardDemo);
    assert.equal(
      await chat.locator(".demo-app-icon path").getAttribute("d"),
      chatMark.path
    );
    assert.equal(
      await board.locator(".demo-app-icon path").getAttribute("d"),
      boardMark.path
    );
    assert.equal(await board.getAttribute("target"), "_blank");
    assert.equal(await chat.getAttribute("target"), "_blank");
    await trigger.press("Tab");
    assert.ok(await chat.evaluate((el) => el === document.activeElement));
    await chat.press("Tab");
    assert.ok(await board.evaluate((el) => el === document.activeElement));
    if (size.width === 390 || size.width === 1440) {
      await region
        .page()
        .screenshot({ path: `${output}demos-${size.width}.png` });
    }
    await board.press("Escape");
    assert.equal(await trigger.getAttribute("aria-expanded"), "false");
    assert.ok(await trigger.evaluate((el) => el === document.activeElement));
  } else {
    assert.equal(await trigger.getAttribute("href"), siteLinks.demo);
    assert.equal(await trigger.getAttribute("target"), "_blank");
    assert.equal(
      await region.getByRole("button", { name: "Demos" }).count(),
      0
    );
  }
  assert.equal(create.href, "/create");
  assert.equal(newApp.href, create.href);
  const bounds = await region.getByRole("navigation").boundingBox();
  assert.ok(
    bounds && Math.abs(newApp.right - bounds.x - bounds.width) <= 1,
    "New sits at the far right"
  );
  const gutter = size.width < 768 ? 16 : 24;
  assert.equal(newApp.right, size.width - gutter);
  assert.equal(home?.href, "/");
  assert.equal(home.x, gutter);
  if (mobile) {
    assert.ok(bounds.x >= home.right);
    const repo = destinations.find((link) => link.name === "ChatJS on GitHub");
    const menuBounds = await menu.boundingBox();
    assert.ok(repo && menuBounds && Math.abs(menuBounds.x - bounds.x) <= 1);
    assert.ok(
      menuBounds.x + menuBounds.width <= repo.x && repo.right <= newApp.x
    );
    await menu.press("Tab");
    assert.ok(
      await docsLink.evaluate((link) => link === document.activeElement)
    );
    await docsLink.press("Escape");
    assert.equal(await docsLink.count(), 0);
    assert.ok(
      await menu.evaluate((button) => button === document.activeElement)
    );
    await menu.click();
    await region
      .page()
      .getByRole("contentinfo")
      .click({ position: { x: 2, y: 2 } });
    assert.equal(await docsLink.count(), 0);
  } else {
    assert.ok(
      docs.right <= create.x &&
        create.right <= demo.x &&
        demo.right <= newApp.x,
      "Navigation links must fit side by side"
    );
  }
  assert.ok(destinations.every((link) => link.href !== "/threads"));
};

const inspectOpening = async (page: Page) =>
  await page.evaluate(() => {
    const field = document
      .querySelector("[data-canopy-field]")
      ?.getBoundingClientRect();
    const command = document
      .querySelector(".canopy-command")
      ?.getBoundingClientRect();
    if (!field || !command) {
      throw new Error("Missing Canopy or command");
    }
    const tiles = [
      ...document.querySelectorAll<HTMLElement>("button[data-block-id]"),
    ].map((tile) => ({
      id: tile.dataset.blockId,
      priority: Number(tile.dataset.priority),
      box: tile.getBoundingClientRect(),
    }));
    const bottom = Math.min(innerHeight, field.bottom);
    const visible = tiles.filter(
      ({ box }) =>
        box.bottom > field.top &&
        box.top < bottom &&
        box.right > 0 &&
        box.left < innerWidth
    );
    // Count complete tiles below the quickstart.
    const readable = visible.filter(
      ({ box }) =>
        box.top >= command.bottom &&
        box.bottom <= bottom + 0.5 &&
        box.left >= -0.5 &&
        box.right <= innerWidth + 0.5
    );
    return {
      visible: visible.map((tile) => tile.id),
      readable: readable.map((tile) => tile.priority).toSorted((a, b) => a - b),
      readableIds: readable.map((tile) => tile.id),
      columns: document.querySelectorAll('[data-cell$=":0"]').length,
    };
  });

const checkOpening = async (
  page: Page,
  size: { width: number; height: number }
) => {
  await page.setViewportSize(size);
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.locator('button[data-priority="1"]').first().waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.addStyleTag({
    content: "nextjs-portal { visibility: hidden !important; }",
  });
  const header = page.getByRole("banner");
  const heading = page.getByRole("heading", { level: 1 });
  const headerBounds = await header.boundingBox();
  const headingBounds = await heading.boundingBox();
  assert.ok(
    headerBounds &&
      headingBounds &&
      headingBounds.y >= headerBounds.y + headerBounds.height &&
      headingBounds.y + headingBounds.height <= size.height,
    "The complete heading should fit below the header on first load"
  );
  const footer = page.getByRole("contentinfo");
  assert.equal(
    await footer
      .getByRole("link", { name: "Francisco", exact: true })
      .getAttribute("href"),
    "https://x.com/franmoretti_"
  );
  if (size.height >= 568) {
    const bounds = await footer.boundingBox();
    assert.ok(
      bounds && Math.abs(bounds.y + bounds.height - size.height) <= 1,
      "The footer should sit at the bottom of the opening viewport"
    );
  }
  // Both palettes must resolve to opaque surfaces, including after CSS compilation.
  const pageColor = async () =>
    await page
      .getByTestId("homepage")
      .evaluate((el) => getComputedStyle(el).backgroundColor);
  assert.equal(await pageColor(), "rgb(12, 12, 12)");
  await checkNavigation(header, size);
  assert.equal(
    await page
      .getByRole("contentinfo")
      .getByRole("link", { name: "GitHub", exact: true })
      .getAttribute("href"),
    siteLinks.github
  );
  assert.equal(
    await page.getByRole("contentinfo").getByRole("navigation").count(),
    0
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    ),
    true
  );
  if (size.height === 654 || [390, 1089, 1440].includes(size.width)) {
    const mobile = size.width <= 700;
    const menu = header.getByRole("button", { name: "Menu", exact: true });
    if (mobile) {
      await menu.click();
    }
    const toggle = header.getByRole("button", { name: "Toggle theme" });
    assert.ok(await toggle.locator(".lucide-moon").isVisible());
    assert.ok(await toggle.locator(".lucide-sun").isHidden());
    await toggle.click();
    await page.locator("html.light").waitFor();
    assert.ok(await toggle.locator(".lucide-sun").isVisible());
    assert.ok(await toggle.locator(".lucide-moon").isHidden());
    await page.reload();
    await page.locator("html.light button[data-block-id]").first().waitFor();
    assert.equal(await pageColor(), "rgb(248, 247, 244)");
    await page.screenshot({
      animations: "disabled",
      style: "nextjs-portal { visibility: hidden !important; }",
      path: `${output}canopy-light-${size.width}.png`,
    });
    if (mobile) {
      await menu.click();
    }
    await toggle.click();
    await page.locator("html.dark").waitFor();
    if (mobile) {
      await menu.click();
    }
  }
  const opening = await inspectOpening(page);
  assert.equal(
    new Set(opening.visible).size,
    opening.visible.length,
    "Every visible tile must have a unique capability"
  );
  assert.deepEqual(
    opening.readable.slice(0, opening.columns),
    Array.from({ length: opening.columns }, (_, index) => index + 1),
    `The full leading row must fit below the quickstart at ${size.width}×${size.height}`
  );
  const attachment = page.locator('button[data-block-id="attachment-uploads"]');
  const [icon, preview, label] = await Promise.all(
    [".canopy-tile-icon", ".canopy-tile-preview", ".canopy-tile-name"].map(
      async (selector) => await attachment.locator(selector).boundingBox()
    )
  );
  assert.ok(icon && preview && label);
  assert.ok(
    Math.abs(icon.x - label.x) <= 1 && Math.abs(preview.x - label.x) <= 1,
    "The icon, preview, and label should share a left edge"
  );
  console.log(
    `${size.width}×${size.height}: ${opening.visible.length} intersecting, ${opening.readable.length} whole below the command, IDs: ${opening.readableIds.join(", ")}`
  );
  await page.screenshot({
    animations: "disabled",
    path: `${output}canopy-${size.width}x${size.height}.png`,
  });
};

const checkBuild = async (page: Page) => {
  const projects = page.locator('button[data-block-id="projects"]');
  const build = page.getByRole("link", { name: "Build your app", exact: true });
  const original = await projects.getAttribute("aria-pressed");
  const initialHref = await build.getAttribute("href");
  await page.mouse.move(0, 0);
  await projects.locator(".canopy-tile-preview").waitFor();
  await projects.screenshot({
    animations: "disabled",
    path: `${output}canopy-projects-preview.png`,
  });
  await page.locator('button[data-block-id="mcp"]').screenshot({
    animations: "disabled",
    path: `${output}canopy-mcp-preview.png`,
  });
  const research = page.locator('button[data-block-id="deep-research"]');
  await research.screenshot({
    path: `${output}canopy-deep-research-preview.png`,
  });
  // Bring the second row out from under the hero fade for its detail capture.
  await projects.press("ArrowUp");
  const subagents = page.locator('button[data-block-id="tool/agent"]');
  await subagents.screenshot({ path: `${output}canopy-subagents-preview.png` });
  await page.keyboard.press("ArrowDown");
  await projects.click();
  await page.mouse.move(0, 0);
  const updated = await projects.getAttribute("aria-pressed");
  assert.equal(updated, String(original !== "true"));
  const href = await build.getAttribute("href");
  assert.ok(href !== null && href !== initialHref);
  const app = new URL(href, url).searchParams.get("app");
  assert.ok(app !== null);
  assert.equal(
    readInstallationInput(app).plugins.includes("projects"),
    updated === "true"
  );
  await page.screenshot({
    animations: "disabled",
    path: `${output}canopy-toggle.png`,
  });
  // Drag a tile horizontally. The field should follow the pointer without changing the build.
  const startBox = await projects.boundingBox();
  assert.ok(startBox);
  const startX = startBox.x + startBox.width / 2;
  const startY = startBox.y + startBox.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 116, startY, { steps: 10 });
  await page.mouse.up();
  await page.waitForFunction((previousX) => {
    const tile = document.querySelector('button[data-block-id="projects"]');
    return tile && Math.abs(tile.getBoundingClientRect().x - previousX) > 80;
  }, startBox.x);
  assert.equal(await build.getAttribute("href"), href);
  const panned = await inspectOpening(page);
  assert.equal(new Set(panned.visible).size, panned.visible.length);
  await build.click();
  await page.waitForURL("**/create?**");
  await page
    .getByRole("tab", { name: "Features", exact: true })
    .first()
    .click();
  assert.equal(
    await page
      .getByRole("checkbox", { name: "Projects", exact: true })
      .isChecked(),
    updated === "true"
  );
};

try {
  const page = await browser.newPage({
    reducedMotion: "reduce",
    colorScheme: "dark",
  });
  page.on("pageerror", (error) => {
    errors.push(error.message);
  });
  for (const size of openingSizes) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- Inspect each fresh landing before changing the viewport.
    await checkOpening(page, size);
  }
  const logo = page.getByRole("link", { name: "ChatJS home", exact: true });
  await logo.hover();
  assert.equal(
    await logo.evaluate((link) => getComputedStyle(link).backgroundColor),
    "rgba(0, 0, 0, 0)"
  );
  await page.getByRole("banner").screenshot({
    path: `${output}canopy-header-logo-hover.png`,
  });
  const demo = demoControl(page);
  const restingBounds = await demo.boundingBox();
  await demo.hover();
  assert.ok(await demo.locator("svg").isVisible());
  assert.deepEqual(await demo.boundingBox(), restingBounds);
  await page.getByRole("banner").screenshot({
    path: `${output}canopy-header-demo-hover.png`,
  });
  const skip = page.getByRole("link", { name: "Skip to content", exact: true });
  await skip.focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "main");
  const footer = page.getByRole("contentinfo");
  await page.mouse.move(80, 850);
  await page.mouse.wheel(0, 900);
  await page.waitForFunction(
    () =>
      (document.querySelector("footer")?.getBoundingClientRect().bottom ??
        Infinity) <=
      innerHeight + 1
  );
  await footer.screenshot({ path: `${output}canopy-footer.png` });
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  const homeMark = page.getByRole("link", { name: "ChatJS home", exact: true });
  const transitionName = async () =>
    await homeMark.evaluate(
      (link) => getComputedStyle(link).viewTransitionName
    );
  assert.equal(await transitionName(), "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  assert.equal(await transitionName(), "chatjs-home-mark");
  await checkBuild(page);
  assert.equal(await transitionName(), "chatjs-home-mark");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator("html.dark").waitFor();
  await page.getByRole("button", { name: "Toggle theme" }).click();
  await page.getByRole("link", { name: "ChatJS home", exact: true }).click();
  await page.locator("html.light .canopy-page").waitFor();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
