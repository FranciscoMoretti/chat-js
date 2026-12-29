import { channelTitle } from "./channels";
import { expect } from "playwright/test";
import type { Page } from "playwright/test";
import type { InstalledBoard } from "./runtime";
import { answer } from "./model";

export const verifyDurableWorker = async (
  board: InstalledBoard,
  owner: Page
) => {
  // Keep the signed session in the same isolated database. Only its cookie
  // namespace changes when moving from a local dev server to the built app.
  const context = owner.context();
  const cookies = await context.cookies(board.url);
  const session = cookies.find((cookie) =>
    cookie.name.endsWith(".session_token")
  );
  if (!session) {
    throw new Error("Missing development session");
  }
  await board.restart("production");
  const dev = await fetch(`${board.url}/api/dev-login`, { redirect: "manual" });
  expect(dev.status).toBe(404);
  await context.addCookies([{ ...session, name: "better-auth.session_token" }]);
  await owner.goto("/board/c/workspace/docs");
  // Next serves file-based Open Graph images on localhost during development.
  const shareImage = await owner
    .locator('meta[property="og:image"]')
    .getAttribute("content");
  expect(URL.parse(shareImage ?? "")?.origin).toBe(board.url);
  const main = owner.getByRole("region", { name: channelTitle, exact: true });
  const text = "@agent Check a deployment";
  await main.getByRole("textbox", { name: "Message", exact: true }).fill(text);
  await main.getByRole("button", { name: "Send", exact: true }).click();
  const post = main
    .getByRole("article")
    .filter({ hasText: "Check a deployment" });
  await post.getByRole("button", { name: /^Reply$|^1 reply$/iu }).click();
  const thread = owner.getByRole("region", { name: "Thread", exact: true });
  await expect(thread.getByText(answer, { exact: true })).toHaveCount(1, {
    timeout: 120_000,
  });
  await expect(thread.getByText("Agent finished", { exact: true })).toBeVisible(
    { timeout: 30_000 }
  );
};
