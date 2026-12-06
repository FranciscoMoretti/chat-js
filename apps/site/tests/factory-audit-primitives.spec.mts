import { expect, test } from "@uiverify/playwright";
import type { Locator } from "playwright/test";
import { uiBases } from "../../../packages/registry/ui-bases";

const expectUsableLabelFields = async (form: Locator) => {
  const key = form.getByPlaceholder("Key", { exact: true });
  const value = form.getByPlaceholder(/Value|Any \(or a\|b\)/u);
  const [keyWidth = 0, valueWidth = 0] = await key
    .or(value)
    .evaluateAll((fields) =>
      fields.map((field) => field.getBoundingClientRect().width)
    );
  expect(keyWidth).toBeGreaterThan(60);
  expect(valueWidth).toBeGreaterThan(60);
  expect(Math.abs(keyWidth - valueWidth)).toBeLessThan(2);
};

for (const library of uiBases) {
  test(`Factory ${library} menus and label fields work at phone width`, async ({
    page,
    uiVerify,
  }) => {
    uiVerify.disableAutoSnapshot();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(
      `/create/preview?base=${library}&item=preview-board-channel`
    );
    const composer = page.locator('form[data-slot="board-composer"]');
    await composer
      .getByRole("button", { name: "Labels for this message" })
      .click();
    const labels = page.getByRole("dialog", { name: "Labels" });
    await expect(labels).toBeVisible();
    await expectUsableLabelFields(labels);
    await labels.getByPlaceholder("Key", { exact: true }).fill("scaffold");
    await labels.getByPlaceholder("Key", { exact: true }).press("Enter");
    await expect(
      labels.getByPlaceholder("Value", { exact: true })
    ).toBeFocused();
    await labels.getByPlaceholder("Value", { exact: true }).fill("test");
    await labels.getByRole("button", { name: "Set", exact: true }).click();
    await expect(labels.getByText("test", { exact: true })).toBeVisible();
    await uiVerify.snapshot(`Factory ${library} label fields on mobile`);
    await page.keyboard.press("Escape");
    await expect(labels).toBeHidden();

    await page.getByRole("button", { name: "Filter messages" }).click();
    const filters = page.getByRole("dialog", { name: "Filters" });
    await expect(filters).toBeVisible();
    await expectUsableLabelFields(filters);
    await page.keyboard.press("Escape");
    await expect(filters).toBeHidden();

    const messageText = "Drop questions about the new template here.";
    const message = page
      .locator("main .message")
      .filter({ hasText: messageText });
    const more = message.getByRole("button", { name: "More actions" });
    await more.click();
    const menu = page.getByRole("menu");
    const copy = menu.getByRole("menuitem", { name: "Copy text" });
    await expect(copy).toBeVisible();
    if (library === "ui-sdk") {
      await expect(menu).toHaveAttribute("data-slot", "menu-content");
    } else {
      const [attribute, value] =
        library === "radix" ? ["data-state", "open"] : ["data-open", ""];
      await expect(menu).toHaveAttribute(attribute, value);
    }
    await page.keyboard.press("Escape");
    await expect(more).toBeFocused();
    await more.click();
    await copy.press("Enter");
    await expect
      .poll(
        async () =>
          await page.evaluate(async () => await navigator.clipboard.readText())
      )
      .toContain(messageText);

    await expect(menu).toBeHidden();
    await page.evaluate(async () => {
      await navigator.clipboard.writeText("");
    });
    await message.locator(".gutter").click({ button: "right" });
    await expect(copy).toBeVisible();
    await copy.press("Enter");
    await expect
      .poll(
        async () =>
          await page.evaluate(async () => await navigator.clipboard.readText())
      )
      .toContain(messageText);
  });
}
