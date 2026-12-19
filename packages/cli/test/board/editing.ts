import { z } from "zod";
import { expect as check } from "playwright/test";
import type { Page } from "playwright/test";

const expect = check.configure({ timeout: 12_000 });
const docs = "/board/c/workspace/docs";

const search = async (page: Page, text: string, found: boolean) => {
  await page.getByRole("button", { name: "Search Board", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Search Board" });
  await dialog
    .getByRole("combobox", { name: "Search Board messages" })
    .fill(text);
  if (found) {
    await expect(dialog.getByText(text, { exact: true })).toBeVisible();
  } else {
    await expect(
      dialog.getByText("No matching messages on these pages.")
    ).toBeVisible();
    await expect(dialog.getByText(text, { exact: true })).toHaveCount(0);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
};

export const verifyEditing = async (owner: Page, member: Page) => {
  await Promise.all([owner.goto(docs), member.goto(docs)]);
  const main = owner.getByRole("region", { name: "docs", exact: true });
  const before = "orchidplanning";
  const after = "orchidcalendar";
  await main
    .getByRole("textbox", { name: "Message", exact: true })
    .fill(before);
  const posted = owner.waitForResponse(
    (reply) =>
      reply.request().method() === "POST" && reply.url().endsWith("/messages")
  );
  await main.getByRole("button", { name: "Send", exact: true }).click();
  const response = await posted;
  const { message } = z
    .object({ message: z.object({ id: z.string() }) })
    .parse(await response.json());
  const headers = {
    origin: new URL(member.url()).origin,
    "x-chatjs-board": "1",
  };
  await Promise.all(
    ["edit", "delete"].map(async (action) => {
      const attempt = await member.request.post(
        `/api/workspace/board/messages/${message.id}/${action}`,
        {
          headers,
          data: action === "edit" ? { text: "Unauthorised change" } : {},
        }
      );
      expect(attempt.status()).toBe(403);
      expect(await attempt.json()).toMatchObject({
        error: { code: "forbidden" },
      });
    })
  );
  const original = main.getByRole("article").filter({ hasText: before });
  await expect(original).toHaveCount(1);
  await search(member, before, true);
  await original.getByRole("button", { name: "Message actions" }).click();
  await owner.getByRole("menuitem", { name: "Edit message" }).click();
  await original.getByRole("textbox", { name: "Edit message" }).fill(after);
  await main.getByRole("button", { name: "Save", exact: true }).click();
  const updated = main.getByRole("article").filter({ hasText: after });
  await expect(updated).toHaveCount(1);
  await expect(member.getByText(after, { exact: true })).toBeVisible();
  await search(member, before, false);
  await search(member, after, true);
  await updated.getByRole("button", { name: "Message actions" }).click();
  await owner.getByRole("menuitem", { name: "Delete message" }).click();
  await owner
    .getByRole("dialog")
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect(updated).toHaveCount(0);
  await expect(member.getByText(after, { exact: true })).toHaveCount(0);
  await search(member, after, false);
};
