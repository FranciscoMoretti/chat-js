import { expect, test } from "@playwright/test";
import { installedPlugins } from "../chatjs/generated/installed";

test("signed-out home respects the installed guest experience", async ({
  page,
}) => {
  const hydrationErrors: string[] = [];
  page.on("pageerror", (error) => {
    if (/hydration|react error #418/iu.test(error.message)) {
      hydrationErrors.push(error.message);
    }
  });
  await page.goto("/");
  if (!installedPlugins.has("guest-chat")) {
    await expect(page).toHaveURL("/login");
    return;
  }
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("textbox")).toBeVisible();
  await expect(
    page
      .locator('[data-slot="chat-header"]')
      .getByRole("button", { name: "Sign in", exact: true })
  ).toBeVisible();
  expect(hydrationErrors).toEqual([]);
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
  const completeFirst = Promise.withResolvers<undefined>();
  const attempts: string[] = [];
  await page.route("**/api/agent-conversations", async (route) => {
    attempts.push(route.request().postData() ?? "");
    await completeFirst.promise;
    await route.fulfill({ status: 503, json: { error: "Temporary failure" } });
  });
  await page.goto("/api/dev-login");
  const composer = page.getByRole("textbox", { name: "Message", exact: true });
  const retry = page.getByRole("button", { name: "Try again" });
  await composer.fill("Synthetic draft");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/pending\//u);
  await composer.fill("Follow-up for this attempt");
  completeFirst.resolve(undefined);
  await expect(retry).toBeVisible();
  await page.reload();
  await expect(retry).toBeVisible();
  await expect(composer).toHaveValue("Follow-up for this attempt", {
    timeout: 3000,
  });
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
  await expect(composer).toHaveValue("Follow-up for this attempt");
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

test("New Chat isolates consecutive failures across Back and Forward", async ({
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
  const composer = page.getByRole("textbox", { name: "Message", exact: true });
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
  // The pending URL changes on popstate before Next loads the recovery
  // document. Start the message visibility check after that navigation.
  await Promise.all([page.waitForEvent("domcontentloaded"), page.goBack()]);
  await expect(page).toHaveURL(first);
  await expect(page.getByText("Attempt one", { exact: true })).toBeVisible({
    timeout: 5000,
  });
  await expect(retry).toBeVisible();
  await Promise.all([page.waitForEvent("domcontentloaded"), page.goForward()]);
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
  const composer = page.getByRole("textbox", { name: "Message", exact: true });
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

for (const action of ["send", "retry"]) {
  test(`New Chat navigates while a ${action} is still in flight`, async ({
    page,
  }) => {
    const started = Promise.withResolvers<undefined>();
    const release = Promise.withResolvers<undefined>();
    let attempts = 0;
    await page.route("**/api/agent-conversations", async (route) => {
      attempts += 1;
      if (action === "send" || attempts === 2) {
        started.resolve(undefined);
        await release.promise;
      }
      await route.fulfill({
        status: 503,
        json: { error: "Temporary failure" },
      });
    });
    await page.goto("/api/dev-login");
    const composer = page.getByRole("textbox", {
      name: "Message",
      exact: true,
    });
    const retry = page.getByRole("button", { name: "Try again" });
    await composer.fill("Unrelated first send");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    if (action === "retry") {
      await retry.click();
    }
    await started.promise;
    const response = page.waitForResponse("**/api/agent-conversations");
    try {
      await page.getByRole("link", { name: /New Chat/u }).click();
      await expect(page).toHaveURL("/", { timeout: 5000 });
      await expect(composer).toHaveValue("");
      await composer.fill("Keep this draft");
    } finally {
      release.resolve(undefined);
    }
    await response;
    await expect(composer).toHaveValue("Keep this draft");
    await expect(retry).toHaveCount(0);
    await page.reload();
    await expect(composer).toBeEditable();
    await expect(retry).toHaveCount(0);
    expect(attempts).toBe(action === "send" ? 1 : 2);
  });
}
