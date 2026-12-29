import type { Locator, Page } from "playwright";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import { mkdir } from "node:fs/promises";

// Run through `bun test:visual:site` with `bun dev:site` already running.
// Frozen time and reduced motion make stream states and captures repeatable.
const browser = await chromium.launch();
const output = fileURLToPath(
  new URL("../uiverify-screenshots/", import.meta.url)
);
await mkdir(output, { recursive: true });
const errors: string[] = [];

const capture = async (
  page: Readonly<Pick<Page, "getByTestId">>,
  name: string
): Promise<void> => {
  await page.getByTestId("thread-playground").screenshot({
    animations: "disabled",
    path: `${output}${name}.png`,
    style:
      "header:has(> nav), nextjs-portal { visibility: hidden !important; }",
  });
};

try {
  const page = await browser.newPage({
    reducedMotion: "reduce",
    colorScheme: "dark",
    viewport: { height: 1200, width: 1440 },
  });
  page.on("pageerror", (error: Readonly<Pick<Error, "message">>): number =>
    errors.push(error.message)
  );
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await page.goto(`http://localhost:${process.env.PORT}/threads`);
  await page.getByTestId("thread-playground").waitFor();
  await page.evaluate(async () => await document.fonts.ready);
  await page.clock.pauseAt(new Date("2026-01-01T00:01:00Z"));
  await page
    .locator("header")
    .filter({
      has: page.getByRole("link", { name: "ChatJS home", exact: true }),
    })
    .screenshot({
      animations: "disabled",
      path: `${output}threads-header.png`,
    });
  await page.getByRole("contentinfo").screenshot({
    animations: "disabled",
    path: `${output}threads-footer.png`,
    style: "nextjs-portal { visibility: hidden !important; }",
  });
  assert.equal(
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: /thread/iu })
      .count(),
    0
  );
  await page.setViewportSize({ width: 320, height: 568 });
  const header = page.locator("header.carbon-nav");
  const fits = await header.evaluate((element) => {
    const { left, right } = element.getBoundingClientRect();
    const controls = [...element.querySelectorAll("a, button")].filter(
      (control) => !control.closest("[hidden]")
    );
    return controls.every((control) => {
      const bounds = control.getBoundingClientRect();
      return (
        bounds.width > 0 && bounds.left >= left && bounds.right <= right + 1
      );
    });
  });
  assert.ok(fits, "All navigation controls must fit the narrow header");
  await header.screenshot({ path: `${output}threads-header-mobile.png` });
  if (process.env.NEXT_PUBLIC_BOARD_DEMO_LIVE !== "0") {
    const demos = header.getByRole("button", { name: "Demos" });
    await demos.press("Enter");
    const menu = header.locator(".demo-options");
    await menu.waitFor();
    const bounds = await menu.boundingBox();
    assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 320);
    await menu.screenshot({ path: `${output}threads-demos-mobile.png` });
    await demos.press("Escape");
    await menu.waitFor({ state: "hidden" });
  }
  await page.setViewportSize({ width: 1440, height: 1200 });
  const intro = page.locator("main > section").first();
  assert.match(
    (await intro.locator("pre").textContent()) ?? "",
    /useThread\(\)/u
  );
  await intro.screenshot({
    animations: "disabled",
    path: `${output}threads-intro.png`,
  });
  const toggle = page.getByRole("button", { name: "Toggle theme" });
  await toggle.click();
  await page.locator("html.light").waitFor();
  await intro.screenshot({ path: `${output}threads-intro-light.png` });
  await capture(page, "threads-playground-light");
  await toggle.click();
  await page.locator("html.dark").waitFor();
  const docsLinks = page.getByRole("link", { name: "Read the docs" });
  assert.equal(await docsLinks.count(), 2);
  const links = await docsLinks.all();
  const hrefs = await Promise.all(
    links.map(
      async (link: Pick<Locator, "getAttribute">) =>
        await link.getAttribute("href")
    )
  );
  for (const href of hrefs) {
    assert.equal(href, "/docs/threads");
  }
  await docsLinks
    .last()
    .locator("..")
    .screenshot({
      animations: "disabled",
      path: `${output}threads-docs-link.png`,
    });
  const installCommand = page
    .getByRole("button", { name: "Copy installation command" })
    .locator("../..");
  assert.equal(
    await installCommand.locator("code").textContent(),
    "$ bun add @chat-js/thread"
  );
  await installCommand.screenshot({
    animations: "disabled",
    path: `${output}threads-install.png`,
  });
  const initialHeight = await page
    .getByTestId("thread-playground")
    .evaluate(
      (element: Pick<HTMLElement, "clientHeight">): number =>
        element.clientHeight
    );
  assert.equal(
    await page
      .locator("article")
      .filter({ hasText: "You" })
      .first()
      .evaluate(
        (
          user: Pick<HTMLElement, "getBoundingClientRect"> & {
            readonly nextElementSibling: Pick<
              Element,
              "getBoundingClientRect"
            > | null;
          }
        ): boolean => {
          const assistant = user.nextElementSibling;
          return (
            assistant !== null &&
            user.getBoundingClientRect().left >
              assistant.getBoundingClientRect().left + 40
          );
        }
      ),
    true,
    "User bubbles are visibly inset from assistant replies"
  );
  await capture(page, "threads-initial");

  await page.getByRole("button", { name: "Run 3 replies" }).click();
  const monitor = page.locator("aside");
  await page.waitForFunction(
    (): boolean =>
      document.querySelectorAll('[data-node-id][data-state="streaming"]')
        .length === 3
  );
  await page.clock.runFor(1800);
  assert.equal(
    await page
      .getByTestId("thread-playground")
      .evaluate(
        (element: Pick<HTMLElement, "clientHeight">): number =>
          element.clientHeight
      ),
    initialHeight,
    "Starting three replies does not shift the map or conversation"
  );
  const first = monitor
    .getByRole("button")
    .filter({ hasText: "Response 1 of 3" });
  const second = monitor
    .getByRole("button")
    .filter({ hasText: "Response 2 of 3" });
  const before = await second.textContent();
  await page.getByRole("button", { name: "Stop selected response" }).click();
  await page.waitForFunction(() =>
    document.querySelector('[data-node-id][data-state="stopped"]')
  );
  const stoppedText = await first.textContent();
  await page.clock.runFor(1200);
  assert.match(stoppedText ?? "", /Stopped/u);
  assert.equal(
    await first.textContent(),
    stoppedText,
    "Stopped response stops growing"
  );
  assert.notEqual(
    await second.textContent(),
    before,
    "Other responses keep growing"
  );
  assert.equal(
    await page.locator('[data-node-id][data-state="streaming"]').count(),
    2
  );
  assert.equal(
    await page.getByRole("region", { name: "Response activity" }).count(),
    0
  );
  assert.equal(
    await page
      .locator("aside")
      .evaluate(
        (
          panel: Pick<HTMLElement, "querySelector" | "querySelectorAll">
        ): boolean => {
          const viewport =
            panel.querySelector("[data-node-id]")?.parentElement?.parentElement;
          if (!viewport) {
            return false;
          }
          const bounds = viewport.getBoundingClientRect();
          return [...panel.querySelectorAll("[data-node-id]")].every(
            (node: Pick<Element, "getBoundingClientRect">): boolean => {
              const box = node.getBoundingClientRect();
              return (
                box.left >= bounds.left &&
                box.right <= bounds.right &&
                box.top >= bounds.top &&
                box.bottom <= bounds.bottom
              );
            }
          );
        }
      ),
    true,
    "Every node fits inside the map viewport"
  );
  await capture(page, "threads-live-and-stopped");

  await second.click();
  assert.equal(await second.getAttribute("aria-pressed"), "true");
  assert.match(
    (await page.locator('[data-node-id][aria-pressed="true"]').textContent()) ??
      "",
    /Response 2 of 3/u
  );
  await page.locator('[data-node-id="msg_02"]').click();
  assert.equal(
    await page.locator('[data-node-id="msg_02"]').getAttribute("aria-pressed"),
    "true"
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Stop selected response" })
      .isDisabled(),
    true
  );
  await page.clock.runFor(20_000);
  assert.equal(
    await page.locator('[data-node-id][data-state="streaming"]').count(),
    0
  );
  assert.match((await second.textContent()) ?? "", /Complete/u);
  await second.click();
  await capture(page, "threads-complete");

  // Branch creation must preserve the original branch and select the new reply.
  const originalCount = await page.locator("[data-node-id]").count();
  await page
    .getByRole("button", { exact: true, name: "Branch from here" })
    .last()
    .click();
  await page.waitForFunction(
    (count): boolean =>
      document.querySelectorAll("[data-node-id]").length === count + 2,
    originalCount
  );
  await page.getByRole("button", { name: "Stop all responses" }).click();
  await page.waitForFunction(
    (): boolean =>
      document.querySelectorAll('[data-node-id][data-state="streaming"]')
        .length === 0
  );
  assert.match(
    (await page.locator('[data-node-id][aria-pressed="true"]').textContent()) ??
      "",
    /Branch response/u
  );
  await capture(page, "threads-new-branch");

  await page.getByRole("button", { name: "Reset demo" }).click();
  assert.equal(await page.locator("[data-node-id]").count(), 7);
  await page.getByRole("button", { name: "Run 3 replies" }).click();
  await page.waitForFunction(
    (): boolean =>
      document.querySelectorAll('[data-node-id][data-state="streaming"]')
        .length === 3
  );
  await page.clock.runFor(1800);
  await capture(page, "threads-live");
  await page.setViewportSize({ height: 844, width: 390 });
  await page.locator("header.carbon-nav").screenshot({
    animations: "disabled",
    path: `${output}threads-mobile-header.png`,
  });
  await intro.screenshot({
    animations: "disabled",
    path: `${output}threads-mobile-intro.png`,
    style: "nextjs-portal { visibility: hidden !important; }",
  });
  assert.equal(
    await page.evaluate(
      (): boolean => document.documentElement.scrollWidth <= window.innerWidth
    ),
    true,
    "No page-level horizontal overflow on mobile"
  );
  const mobileBranch = monitor
    .getByRole("button")
    .filter({ hasText: "Response 3 of 3" });
  await mobileBranch.scrollIntoViewIfNeeded();
  assert.ok(
    await mobileBranch.evaluate(
      (element: Pick<HTMLElement, "getBoundingClientRect">): boolean =>
        element.getBoundingClientRect().width >= 100
    ),
    "Mobile branch targets remain readable"
  );
  await mobileBranch.click();
  assert.equal(
    await mobileBranch.getAttribute("aria-pressed"),
    "true",
    "Offscreen mobile branches remain reachable"
  );
  await capture(page, "threads-mobile-live");
  await page.setViewportSize({ width: 320, height: 780 });
  await page.addStyleTag({ content: "html { font-size: 200%; }" });
  const heading = intro.getByRole("heading", { level: 1 });
  const headingFits = await heading.evaluate(
    (element) => element.scrollWidth <= element.clientWidth
  );
  assert.ok(headingFits, "The Threads heading wraps at larger text sizes");
  await heading.screenshot({
    animations: "disabled",
    path: `${output}threads-mobile-large-text.png`,
  });
  assert.deepEqual(errors, [], "No browser runtime errors");
  console.log(
    `Threads interaction checks passed; deterministic captures in ${output}`
  );
} finally {
  await browser.close();
}
