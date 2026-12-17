import { expect } from "playwright/test";
import type { Page } from "playwright/test";

export const verifyFeedback = async (owner: Page, member: Page) => {
  const thread = owner.getByRole("region", { name: "Thread", exact: true });
  await expect(thread.getByText("Agent finished", { exact: true })).toBeVisible(
    { timeout: 45_000 }
  );
  const up = thread.getByTestId("message-upvote");
  await expect(up).toHaveCount(1);
  await up.click();
  await expect(up).toHaveAttribute("aria-pressed", "true");
  const url = new URL(owner.url());
  const id = url.searchParams.get("thread");
  if (id === null) {
    throw new Error("Expected the agent thread URL");
  }
  const endpoint = `/api/feedback?thread=${encodeURIComponent(id)}`;
  const response = await member.request.get(endpoint);
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual([]);
  const fake = await member.request.post(endpoint, {
    headers: { origin: url.origin },
    data: { messageId: id, revision: 1, type: "up" },
  });
  expect(fake.status()).toBe(404);
  await owner.reload();
  await expect(up).toHaveAttribute("aria-pressed", "true");
  const down = thread.getByTestId("message-downvote");
  await down.click();
  await expect(down).toHaveAttribute("aria-pressed", "true");
  const saved = await owner.request.get(endpoint);
  expect(await saved.json()).toMatchObject([{ isUpvoted: false }]);
};
