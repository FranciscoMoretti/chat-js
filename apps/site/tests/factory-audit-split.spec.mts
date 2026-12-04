import { expect, test } from "@uiverify/playwright";

const oversized =
  "/create/preview?item=preview-board-thread&board-fixture=oversize-panes";

test("a split Board enforces usable widths while restoring, resizing, and changing viewports", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1280, height: 880 });
  await page.goto(oversized);

  const sidebar = page.getByRole("navigation", { name: "Board workspace" });
  const main = page.locator("main.main");
  const thread = page.getByRole("complementary", { name: "Thread" });
  const divider = thread.getByRole("separator", { name: "Resize the thread" });
  await expect(sidebar).toHaveCSS("width", "400px");
  await expect(main).toHaveCSS("width", "400px");
  await expect(thread).toHaveCSS("width", "480px");

  await divider.press("ArrowRight");
  await expect(thread).toHaveCSS("width", "464px");
  const handle = await divider.boundingBox();
  if (!handle) {
    throw new Error("The thread resize handle is missing");
  }
  const centerY = handle.y + handle.height / 2;
  await page.mouse.move(handle.x + handle.width / 2, centerY);
  await page.mouse.down();
  await page.mouse.move(225, centerY, { steps: 8 });
  await expect(main).toHaveCSS("width", "400px");
  await expect(thread).toHaveCSS("width", "480px");
  await page.mouse.move(1268, centerY, { steps: 8 });
  await expect(thread).toHaveCSS("width", "320px");
  await page.mouse.up();
  await divider.press("ArrowLeft");
  await expect(thread).toHaveCSS("width", "336px");

  await page.setViewportSize({ width: 960, height: 880 });
  await expect(sidebar).toHaveCSS("width", "240px");
  await expect(main).toHaveCSS("width", "400px");
  await expect(thread).toHaveCSS("width", "320px");
  await expect(divider).toHaveAttribute("aria-valuenow", "320");
  expect(
    await main
      .locator(".feed")
      .evaluate((feed) => feed.scrollWidth <= feed.clientWidth)
  ).toBe(true);
  await uiVerify.snapshot("Split Board at its minimum desktop pane widths");

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(thread).toHaveCSS("width", "390px");
  await expect(divider).toHaveCount(0);
  await expect(main).toHaveAttribute("inert", "");
  expect(await page.locator("html").evaluate((root) => root.scrollWidth)).toBe(
    390
  );
  await thread.getByRole("button", { name: "Close (Esc)" }).click();
  await expect(thread).toHaveCount(0);
  await expect(main).not.toHaveAttribute("inert", "");
  expect(await page.locator("html").evaluate((root) => root.scrollWidth)).toBe(
    390
  );
});
