import { expect, test } from "@playwright/test";
import type { TestInfo } from "@playwright/test";
import { z } from "zod";

import { conversationBinding } from "../lib/conversations/contracts";
import { readLogicalChatId } from "./eve-test-chat-identity";
import { assertEveTestDatabase } from "./eve-test-database";

assertEveTestDatabase(process.env.DATABASE_URL ?? "http://invalid");

test("Image tool selection survives native history and edits while later turns reset to automatic", async ({
  page,
}, testInfo: Readonly<Pick<TestInfo, "outputPath">>) => {
  await page.route("https://unpkg.com/react-scan/**", async (route) => {
    await route.abort();
  });
  await page.goto("/api/dev-login");
  const { origin } = new URL(page.url());
  const intended = {
    message: "Describe a simple illustration of a fox. Reply in text only.",
    modelId: "google/gemini-2.5-flash",
    selectedTool: "generateImage",
  };
  await page.request.post("/api/chat-model", {
    data: { model: intended.modelId },
  });
  await page.goto("/");
  await page
    .getByRole("button", { exact: true, name: "Composer options" })
    .click();
  await page
    .getByRole("menuitemcheckbox", { exact: true, name: "Create an image" })
    .click();
  await page
    .getByRole("textbox", { exact: true, name: "Message" })
    .fill(intended.message);
  let operation:
    | {
        operationId: string;
        modelId: string;
        selectedTool: string;
        message: string;
      }
    | undefined;
  let binding: ReturnType<typeof conversationBinding.parse> | undefined;
  await page.route(
    "**/api/agent-conversations",
    async (route) => {
      operation = z
        .looseObject({
          operationId: z.string(),
          modelId: z.string(),
          selectedTool: z.string(),
          message: z.string(),
        })
        .parse(route.request().postDataJSON());
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      binding = conversationBinding.parse(await response.json());
      await route.fulfill({ response });
    },
    { times: 1 }
  );
  await page.getByRole("button", { exact: true, name: "Send" }).click();
  await expect.poll(() => binding).toBeDefined();
  if (!(binding && operation)) {
    throw new Error("Missing creation response");
  }
  expect(operation).toMatchObject(intended);
  const chatId = await readLogicalChatId(page.request, binding.id);
  await expect(page).toHaveURL(new URL(`/chat/${chatId}`, origin).href);
  await expect(
    page.getByRole("button", { exact: true, name: "Composer options" })
  ).not.toContainText("Create an image");
  await expect(page.getByText("Ready", { exact: true })).toBeVisible({
    timeout: 90_000,
  });
  const { selectedTool: _selected, ...automatic } = operation;
  const conflict = await page.request.post("/api/agent-conversations", {
    data: automatic,
    headers: { origin },
  });
  expect(conflict.status()).toBe(409);
  const replay = await page.request.post("/api/agent-conversations", {
    data: operation,
    headers: { origin },
  });
  expect(replay.status()).toBe(200);
  expect(conversationBinding.parse(await replay.json())).toEqual(binding);
  await page.reload();
  await expect(
    page.getByRole("log").getByText(intended.message, { exact: true })
  ).toBeVisible();
  const composer = page.getByRole("group", {
    exact: true,
    name: "Message composer",
  });
  await composer
    .getByRole("textbox", { exact: true, name: "Message" })
    .fill(
      'Reply briefly with "Automatic follow-up received". Do not use tools.'
    );
  await composer.getByRole("button", { exact: true, name: "Send" }).click();
  await expect(
    composer.getByRole("textbox", { exact: true, name: "Message" })
  ).toHaveValue("");
  await expect(page.getByRole("log").locator('[data-role="user"]')).toHaveCount(
    2
  );
  await expect(
    page.getByRole("log").locator('[data-role="assistant"]')
  ).toHaveCount(2);
  await expect(page.getByText("Ready", { exact: true })).toBeVisible({
    timeout: 90_000,
  });
  await page.reload();
  await page
    .getByRole("button", {
      exact: true,
      name: "Edit message",
    })
    .first()
    .click();
  const editor = page
    .getByRole("log")
    .getByRole("group", { name: "Message composer" });
  await expect(
    editor.getByRole("button", { exact: true, name: "Clear Image tool" })
  ).toBeVisible();
  await editor.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("tool-selection-edit.png"),
  });
  await page.setViewportSize({ height: 844, width: 390 });
  const clearTool = editor.getByRole("button", {
    exact: true,
    name: "Clear Image tool",
  });
  await clearTool.click({ trial: true });
  await editor.screenshot({
    animations: "disabled",
    path: testInfo.outputPath("tool-selection-edit-mobile.png"),
  });
});
