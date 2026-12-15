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
