import { expect } from "playwright/test";
import type { Page } from "playwright/test";
import { questions, title } from "./model";

export const verifyGeneration = async (
  page: Page,
  calls: { title: number; suggestions: number }
) => {
  const thread = page.getByRole("region", { name: "Thread", exact: true });
  await expect(thread.getByText(title, { exact: true })).toBeVisible();
  const url = new URL(page.url());
  const root = url.searchParams.get("thread");
  if (root === null) {
    throw new Error("Expected thread id");
  }
  const headers = { origin: url.origin };
  const titlePath = `/api/board-ai/titles/${root}`;
  const unauthorized = await fetch(new URL(titlePath, url), {
    method: "POST",
    headers,
  });
  expect(unauthorized.status).toBe(401);
  const before = calls.title;
  const repeated = await page.request.post(titlePath, { headers });
  expect(await repeated.json()).toEqual([title]);
  expect(calls.title).toBe(before);
  const invalid = await page.request.post(
    `/api/board-ai/suggestions/${root}/${root}`,
    { headers }
  );
  expect(invalid.status()).toBe(404);
  expect(calls.suggestions).toBe(0);
  const draft = thread.getByRole("textbox", { name: "Reply", exact: true });
  await draft.fill("Existing draft");
  const request = page.waitForRequest((req) =>
    req.url().includes("/api/board-ai/suggestions/")
  );
  await thread.getByRole("button", { name: "Suggest replies" }).click();
  const submission = await request;
  const endpoint = submission.url();
  const duplicate = await page.request.post(endpoint, { headers });
  expect(duplicate.status()).toBe(200);
  expect(await duplicate.json()).toEqual(questions);
  const suggestions = page.getByRole("dialog", { name: "Suggested replies" });
  await suggestions.getByRole("button", { name: questions[0] }).click();
  await expect(suggestions).toBeHidden();
  await expect(draft).toHaveValue(`Existing draft\n${questions[0]}`);
  const cached = await page.request.post(endpoint, { headers });
  expect(await cached.json()).toEqual(questions);
  expect(calls.suggestions).toBe(1);
  await draft.fill("");
  return endpoint;
};
