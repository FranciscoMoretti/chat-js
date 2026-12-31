import path from "node:path";
import { expect as playwrightExpect } from "playwright/test";
import type { Page } from "playwright/test";
import { answer } from "./model";

const expect = playwrightExpect.configure({ timeout: 15_000 });
const sample = path.join(
  import.meta.dir,
  "../../../../apps/site/public/create/samples"
);

export const publish = async (page: Page) => {
  const main = page.getByRole("region", { name: "docs", exact: true });
  const draft = main.getByRole("textbox", { name: "Message", exact: true });
  await expect(draft).toBeEditable();
  const picker = main
    .getByTestId("channel-composer")
    .locator('input[type="file"]');
  await picker.setInputFiles({
    name: "too-big.txt",
    mimeType: "text/plain",
    buffer: Buffer.alloc(4 * 1024 * 1024 + 1),
  });
  await expect(main.getByRole("alert")).toHaveText(
    "Attachments must be between 1 byte and 4 MB."
  );
  await picker.setInputFiles(
    ["flowers.jpg", "flowers.mp4", "launch-budget.csv"].map((name) =>
      path.join(sample, name)
    )
  );
  await expect(main.getByRole("alert")).toHaveCount(0);
  await expect(main.getByText("flowers.jpg", { exact: true })).toBeVisible();
  await expect(main.getByText("flowers.mp4", { exact: true })).toBeVisible();
  await draft.fill("@agent Review flowers");
  await main.getByRole("button", { name: "Send", exact: true }).click();
  const root = main.getByRole("article").filter({ hasText: "Review flowers" });
  await expect(root).toHaveCount(1);
  await root.getByRole("button", { name: /^Reply$|^1 reply$/iu }).click();
  const thread = page.getByRole("region", { name: "Thread", exact: true });
  await expect(thread.getByText(answer, { exact: true })).toHaveCount(1, {
    timeout: 90_000,
  });
};

export const findAttachments = async (page: Page) => {
  await page.goto("/board/c/workspace/docs");
  await page.getByRole("button", { name: "Search Board", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Search Board" });
  const input = search.getByRole("combobox", { name: "Search Board messages" });
  await input.fill("flowers");
  await search.getByText("Review flowers", { exact: false }).click();
  const thread = page.getByRole("region", { name: "Thread", exact: true });
  await expect(thread.getByText(answer, { exact: true })).toHaveCount(1);
  await thread.getByRole("button", { name: "Preview flowers.jpg" }).click();
  const image = page
    .getByRole("dialog")
    .getByRole("img", { name: "flowers.jpg" });
  await expect(image).toBeVisible();
  await expect
    .poll(
      async () =>
        await image.evaluate((img) =>
          img instanceof HTMLImageElement ? img.naturalWidth : 0
        )
    )
    .toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await thread.getByRole("button", { name: "Preview flowers.mp4" }).click();
  const video = page
    .getByRole("dialog", { name: "Video preview" })
    .locator("video");
  await expect(video).toBeVisible();
  await expect
    .poll(
      async () =>
        await video.evaluate((element) =>
          element instanceof HTMLVideoElement ? element.readyState : 0
        )
    )
    .toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await thread
    .getByRole("button", { name: "Preview launch-budget.csv" })
    .click();
  const sheet = page.getByRole("dialog", { name: "launch-budget.csv" });
  await expect(sheet.getByText("Design", { exact: true })).toBeVisible();
  await expect(sheet.getByText("120", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  const href = await thread
    .getByRole("link", { name: "Download flowers.jpg" })
    .getAttribute("href");
  if (href === null) {
    throw new Error("Missing image download");
  }
  const url = new URL(href, page.url());
  const anonymous = await fetch(url);
  expect(anonymous.status).toBe(401);
  // Bun's Playwright request client can stall on a chunked response after
  // receiving HTTP 200. Read a fresh copy through the signed-in browser.
  const download = await page.evaluate(async (address) => {
    const response = await fetch(address, {
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
    return {
      status: response.status,
      bytes: [...new Uint8Array(await response.arrayBuffer())],
    };
  }, url.href);
  expect(download.status).toBe(200);
  expect(Buffer.from(download.bytes)).toEqual(
    Buffer.from(await Bun.file(path.join(sample, "flowers.jpg")).arrayBuffer())
  );
};
