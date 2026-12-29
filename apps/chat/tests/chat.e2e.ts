import { expect, test } from "@playwright/test";
import { installedPlugins } from "../chatjs/generated/installed";

test("signed-out home respects the installed guest experience", async ({
  page,
}) => {
  await page.goto("/");
  if (!installedPlugins.has("guest-chat")) {
    await expect(page).toHaveURL("/login");
    return;
  }
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("textbox")).toBeVisible();
});

test("development login tool is available on the login page", async ({
  page,
}) => {
  await page.goto("/login");

  const devLogin = page.getByRole("link", { name: "Dev login" });
  await expect(devLogin).toBeVisible();
  await expect(devLogin).toHaveAttribute("href", "/api/dev-login");
});

test("New Chat leaves a failed request recoverable through Back", async ({
  page,
}) => {
  const attempts: string[] = [];
  await page.route("**/api/agent-conversations", async (route) => {
    attempts.push(route.request().postData() ?? "");
    await route.fulfill({ status: 503, json: { error: "Temporary failure" } });
  });
  await page.goto("/api/dev-login");
  const composer = page.getByTestId("multimodal-input");
  const retry = page.getByRole("button", { name: "Try again" });
  await composer.fill("Synthetic draft");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(retry).toBeVisible();
  await page.reload();
  await expect(retry).toBeVisible();
  await page.getByRole("link", { name: /New Chat/u }).click();
  await expect(page).toHaveURL("/");
  await expect(retry).toHaveCount(0);
  await expect(composer).toBeEditable();
  await page.reload();
  await expect(composer).toBeEditable();
  await expect(composer).toHaveValue("");
  expect(attempts).toHaveLength(1);
  await page.goBack();
  await expect(page).toHaveURL(/\?draft=/u);
  await expect(retry).toBeVisible();
  await retry.click();
  await expect.poll(() => attempts.length).toBe(2);
  expect(attempts[1]).toBe(attempts[0]);
  await expect(retry).toBeEnabled();
  await page.keyboard.press("Control+Shift+O");
  await expect(page).toHaveURL("/");
  await expect(composer).toBeEditable();
  await expect(retry).toHaveCount(0);
  expect(attempts).toHaveLength(2);
});
