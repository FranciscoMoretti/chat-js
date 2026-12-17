import { z } from "zod";
import { firefox, webkit, expect as check } from "playwright/test";
import type { BrowserType, Page } from "playwright/test";

const expect = check.configure({ timeout: 12_000 });
const docs = "/board/c/project-factory/docs";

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
    "x-factory-board": "1",
  };
  await Promise.all(
    ["edit", "delete"].map(async (action) => {
      const attempt = await member.request.post(
        `/api/factory-board/messages/${message.id}/${action}`,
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
  await original.getByRole("button", { name: "Edit message" }).click();
  await original.getByRole("textbox", { name: "Edit message" }).fill(after);
  await main.getByRole("button", { name: "Save", exact: true }).click();
  const updated = main.getByRole("article").filter({ hasText: after });
  await expect(updated).toHaveCount(1);
  await expect(member.getByText(after, { exact: true })).toBeVisible();
  await search(member, before, false);
  await search(member, after, true);
  await updated.getByRole("button", { name: "Delete message" }).click();
  await owner
    .getByRole("dialog")
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect(updated).toHaveCount(0);
  await expect(member.getByText(after, { exact: true })).toHaveCount(0);
  await search(member, after, false);
};

const mobile = async (type: BrowserType, member: Page) => {
  const browser = await type.launch();
  try {
    const page = await browser.newPage({
      baseURL: new URL(member.url()).origin,
      storageState: await member.context().storageState(),
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    page.setDefaultTimeout(15_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(docs);
    const main = page.getByRole("region", { name: "docs", exact: true });
    const editor = main.getByRole("textbox", { name: "Message", exact: true });
    await editor.fill("Unsent mobile draft");
    await main
      .getByRole("article")
      .filter({ has: page.getByText("Publishing guide", { exact: true }) })
      .getByRole("button", { name: /repl/iu })
      .click();
    const thread = page.getByRole("region", { name: "Thread", exact: true });
    await expect(
      thread.getByText("Member feedback", { exact: true })
    ).toBeVisible();
    await expect(main).not.toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);
    const output = process.env.BOARD_CAPTURE_DIR;
    if (output !== undefined && output !== "") {
      await page.screenshot({ path: `${output}/thread-${type.name()}.png` });
    }
    await thread.getByRole("button", { name: "Close thread" }).click();
    await expect(editor).toHaveValue("Unsent mobile draft");
    await expect(
      main
        .getByRole("article")
        .getByText("Unsent mobile draft", { exact: true })
    ).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
};

export const verifyMobile = async (member: Page) => {
  await mobile(firefox, member);
  await mobile(webkit, member);
};
