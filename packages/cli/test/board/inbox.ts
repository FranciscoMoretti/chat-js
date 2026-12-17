import { expect } from "playwright/test";
import type { Page } from "playwright/test";

export const verifyInbox = async (owner: Page, member: Page) => {
  await owner.goto("/board/c/project-factory/docs");
  const message = owner.getByRole("textbox", { name: "Message", exact: true });
  await message.fill("Notes for @team");
  const choices = owner.getByRole("group", { name: "Mention a member" });
  await choices.getByRole("button", { name: /Team Member/u }).click();
  await expect(message).toHaveValue("Notes for @team-member ");
  await owner.getByRole("button", { name: "Send", exact: true }).click();
  await expect(
    owner.getByText("Notes for @team-member", { exact: true })
  ).toBeVisible();
  await member.goto("/board/inbox");
  const inbox = member.getByRole("region", { name: "Inbox", exact: true });
  const row = inbox.getByRole("button", { name: /Notes for @team-member/u });
  await expect(row).toContainText("1 unread");
  await row.click();
  await expect(
    member.getByRole("region", { name: "Thread", exact: true })
  ).toBeVisible();
  await expect(row).not.toContainText("1 unread");
  await member.reload();
  await expect(row).toBeVisible();
  await expect(row).not.toContainText("1 unread");
};
