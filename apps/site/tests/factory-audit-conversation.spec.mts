import { expect, test } from "@uiverify/playwright";

const channelPreview = "/create/preview?item=preview-board-channel";
const guideText = "Drop questions about the new template here.";

test("Board message actions work with the keyboard and emoji search", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(channelPreview);
  const guide = page.locator("main .message").filter({ hasText: guideText });
  const more = guide.getByRole("button", { name: "More actions" });
  const addReaction = guide.getByRole("button", { name: "Add a reaction" });
  await expect(more).toBeVisible();
  await expect(addReaction).toBeHidden();
  await more.focus();
  await expect(addReaction).toBeVisible();
  await more.press("Enter");
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "Copy text" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(guide.getByRole("button", { name: "Thumbs up" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(addReaction).toBeFocused();
  await page.keyboard.press("Enter");

  const picker = page.getByRole("dialog", { name: "Reactions" });
  const search = picker.getByRole("searchbox", { name: "Search emoji" });
  await expect(search).toBeFocused();
  await search.fill("nothing-matches-this");
  await expect(picker.getByRole("status")).toHaveText("No matching emoji");
  await uiVerify.snapshot("Board emoji search empty");
  await search.fill("white check");
  const check = picker.getByRole("button", { name: "Check", exact: true });
  await expect(check).toBeVisible();
  await search.press("ArrowDown");
  await expect(check).toBeFocused();
  await uiVerify.snapshot("Board emoji search with a keyboard-selected result");
  await check.press("Enter");
  await expect(picker).toBeHidden();
  const reaction = guide.getByRole("button", { name: "✅ 1", exact: true });
  await expect(reaction).toBeVisible();
  await reaction.click();
  await expect(reaction).toBeHidden();
});

test.describe("Board on touch", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("mixed attachments retain their frames and More opens emoji search", async ({
    page,
    uiVerify,
  }) => {
    uiVerify.disableAutoSnapshot();
    await page.goto(`${channelPreview}&base=radix`);
    const guide = page.locator("main .message").filter({ hasText: guideText });
    const attachments = guide.getByRole("list", { name: "Attachments" });
    const image = attachments.getByRole("button", {
      name: "Social card.jpg",
      exact: true,
    });
    const video = attachments.locator("video");
    const csv = attachments.getByRole("button", {
      name: "Download Launch budget.csv",
      exact: true,
    });
    await expect(image).toBeEnabled();
    await expect(video).toBeVisible();
    await expect(csv).toBeVisible();
    const picture = await image.boundingBox();
    const movie = await video.boundingBox();
    if (!picture || !movie) {
      throw new Error("An attachment frame is missing");
    }
    expect(picture.width).toBeCloseTo(movie.width, 0);
    expect(picture.height).toBeCloseTo(movie.height, 0);
    expect(picture.width / picture.height).toBeCloseTo(16 / 9, 1);
    await attachments.scrollIntoViewIfNeeded();
    await uiVerify.snapshot("Board mobile image, video, and CSV");
    await image.tap();
    const viewer = page.getByRole("dialog", { name: "Social card.jpg" });
    await expect(viewer.getByRole("img")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(viewer).toBeHidden();

    const more = guide.getByRole("button", { name: "More actions" });
    await expect(more).toBeVisible();
    await more.tap();
    await page
      .getByRole("menuitem", { name: "Add a reaction…", exact: true })
      .tap();
    const picker = page.getByRole("dialog", { name: "Reactions" });
    const search = picker.getByRole("searchbox", { name: "Search emoji" });
    await expect(search).toBeVisible();
    await search.fill("🚀");
    await expect(picker.getByRole("button", { name: "Rocket" })).toBeVisible();
  });
});
