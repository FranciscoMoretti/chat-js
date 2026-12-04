import { expect, test } from "@uiverify/playwright";

const threadPreview = "/create/preview?item=preview-board-thread";

test("Board explains read-only access everywhere it normally offers a composer", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1280, height: 880 });
  await page.goto(`${threadPreview}&board-fixture=read-only`);

  const thread = page.getByRole("complementary", { name: "Thread" });
  await expect(
    thread.getByRole("heading", { name: "Publishing guide", exact: true })
  ).toBeVisible();
  await expect(thread.locator("header")).toContainText("#project-factory/docs");
  await expect(thread.getByRole("alert")).toContainText(
    "Posting requires permission in its channel."
  );
  await expect(
    thread.getByRole("textbox", { name: "Reply to thread…" })
  ).toHaveCount(0);
  await expect(
    thread.getByRole("button", { name: "Send", exact: true })
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: "New channel" })).toHaveCount(
    0
  );
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "You can read this channel. Posting requires permission."
  );
  await uiVerify.snapshot("Read-only channel and thread with a named header");

  await page.getByRole("link", { name: "Activity", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "You can read this Board. Posting requires permission in a channel."
  );
  await page.getByRole("link", { name: /^Tasks\b/u }).click();
  await expect(
    page.getByRole("main").getByRole("textbox", { name: "Start a task…" })
  ).toHaveCount(0);
});

test.describe("Board icon controls", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("the thread keeps its subject and uses reachable icon hit areas", async ({
    page,
    uiVerify,
  }) => {
    uiVerify.disableAutoSnapshot();
    await page.goto(threadPreview);
    const thread = page.getByRole("complementary", { name: "Thread" });
    await expect(
      thread.getByRole("heading", { name: "Publishing guide" })
    ).toBeVisible();
    const close = thread.getByRole("button", { name: "Close (Esc)" });
    await expect(close).toHaveCSS("min-width", "44px");
    await expect(close).toHaveCSS("min-height", "44px");
    await close.focus();
    await expect(
      page.getByRole("tooltip", { name: "Close (Esc)" })
    ).toBeVisible();
    await uiVerify.snapshot("Mobile thread header with keyboard icon hint");
    await close.tap();
    await expect(thread).toBeHidden();
  });
});
