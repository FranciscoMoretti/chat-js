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
  await expect(page).toHaveURL(/\/chat\/pending\//u);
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
  await expect(page).toHaveURL(/\/chat\/pending\//u);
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

test("New Chat isolates consecutive failures across Back and Forward without reload", async ({
  page,
}) => {
  const attempts: string[] = [];
  const failedReads: string[] = [];
  page.on("response", (response) => {
    if (response.url().includes("/api/trpc/") && response.status() >= 400) {
      failedReads.push(response.url());
    }
  });
  await page.route("**/api/agent-conversations", async (route) => {
    attempts.push(route.request().postData() ?? "");
    await route.fulfill({ status: 503, json: { error: "Unavailable" } });
  });
  await page.goto("/api/dev-login");
  const composer = page.getByTestId("multimodal-input");
  const send = page.getByRole("button", { name: "Send", exact: true });
  const retry = page.getByRole("button", { name: "Try again" });
  await composer.fill("Attempt one");
  await send.click();
  await expect(retry).toBeVisible();
  const first = page.url();
  await page.getByRole("link", { name: /New Chat/u }).click();
  await expect(page).toHaveURL("/");
  await expect(composer).toHaveValue("");
  await composer.fill("Attempt two");
  await send.click();
  await expect(retry).toBeVisible();
  const second = page.url();
  expect(first).not.toBe(second);
  await page.goBack();
  await expect(page).toHaveURL(first);
  await expect(page.getByText("Attempt one", { exact: true })).toBeVisible({
    timeout: 5000,
  });
  await expect(retry).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(second);
  await expect(page.getByText("Attempt two", { exact: true })).toBeVisible({
    timeout: 5000,
  });
  expect(attempts).toHaveLength(2);
  expect(failedReads).toEqual([]);
});

test("a definitive rejection returns to an editable composer with a fresh operation on resubmit", async ({
  page,
}) => {
  const attempts: string[] = [];
  await page.route("**/api/agent-conversations", async (route) => {
    attempts.push(route.request().postData() ?? "");
    await route.fulfill({
      status: 400,
      json: { error: "Edit your message", creationRejected: true },
    });
  });
  await page.goto("/api/dev-login");
  const composer = page.getByTestId("multimodal-input");
  await composer.fill("Rejected draft");
  const send = page.getByRole("button", { name: "Send", exact: true });
  await send.click();
  await expect(page.getByText("Edit your message")).toBeAttached();
  await expect(page).toHaveURL("/");
  await expect(composer).toBeEditable();
  await expect(composer).toHaveValue("Rejected draft");
  await send.click();
  await expect.poll(() => attempts.length).toBe(2);
  expect(attempts[0]).not.toBe(attempts[1]);
});
