import { expect } from "playwright/test";
import type { Page } from "playwright/test";

export const verifyInbox = async (owner: Page, member: Page) => {
  await owner.goto("/board/c/workspace/docs");
  const message = owner.getByRole("textbox", { name: "Message", exact: true });
  // The fixture renamed Dev User to Team Member after the first sign-in.
  // Search uses the new display name, and the original handle stays bound.
  await message.fill("Notes for @team");
  const choices = owner.getByRole("group", { name: "Mention a member" });
  await choices.getByRole("button", { name: /Team Member/u }).click();
  await expect(message).toHaveValue("Notes for @dev-user ");
  await owner.reload();
  await expect(message).toHaveValue("Notes for @dev-user ");
  await owner.getByRole("button", { name: "Send", exact: true }).click();
  await expect(
    owner.getByText("Notes for @dev-user", { exact: true })
  ).toBeVisible();
  await member.goto("/board/inbox");
  const inbox = member.getByRole("region", { name: "Inbox", exact: true });
  const row = inbox.getByRole("button", { name: /Notes for @dev-user/u });
  await expect(row).toContainText("1 unread");
  await row.click();
  await expect(
    member.getByRole("region", { name: "Thread", exact: true })
  ).toBeVisible();
  await expect(row).not.toContainText("1 unread");
  await member.reload();
  await expect(row).toBeVisible();
  await expect(row).not.toContainText("1 unread");
  await member.getByRole("button", { name: "Close thread" }).click();
  await inbox.getByRole("button", { name: "read", exact: true }).click();
  await expect(row).toBeVisible();
  const actions = row.locator("..").getByLabel("Inbox actions");
  await actions.selectOption("1");
  await expect(row).toHaveCount(0);
  await inbox.getByRole("button", { name: "snoozed", exact: true }).click();
  await expect(row).toBeVisible();
  await member.reload();
  await expect(row).toContainText("Until");
  const isolated = await owner.request.get(
    "/api/workspace/board/me/inbox?snoozed=true",
    { headers: { "x-chatjs-board": "1" } }
  );
  expect(isolated.ok()).toBe(true);
  expect(await isolated.text()).not.toContain("Notes for");
  await actions.selectOption("wake");
  await expect(row).toHaveCount(0);
  await inbox.getByRole("button", { name: "all", exact: true }).click();
  await expect(row).toBeVisible();
  await actions.selectOption("remove");
  await expect(row).toHaveCount(0);
};
