import { expect, test } from "@playwright/test";
import type { TestInfo } from "@playwright/test";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { getDb } from "../lib/db/client";
import { eveConversation } from "../lib/db/schema";
import { env } from "../lib/env";
import {
  conversationBinding,
  createConversationInput,
} from "../lib/conversations/contracts";
import { readLogicalChatId } from "./eve-test-chat-identity";
import { assertEveTestDatabase } from "./eve-test-database";

assertEveTestDatabase(env.DATABASE_URL);
const originalModel = "openai/gpt-5-nano";
const selectedModel = "google/gemini-2.5-flash";
const starterResponse = '[data-eve-message-id="turn_0:assistant"]';
const assistantResponse = '[data-role="assistant"][data-eve-message-id]';

test("copied responses regenerate with their original model after reload", async ({
  page,
}, testInfo: Readonly<{
  project: Readonly<{ use: Readonly<{ baseURL?: string | undefined }> }>;
  outputPath: TestInfo["outputPath"];
}>) => {
  test.setTimeout(300_000);
  page.setDefaultTimeout(20_000);
  page.setDefaultNavigationTimeout(120_000);
  await page.route("https://unpkg.com/react-scan/**", async (route) => {
    await route.abort();
  });
  await page.request.get("/api/dev-login", { maxRedirects: 0 });
  await page.request.post("/api/chat-model", {
    data: { model: originalModel },
  });
  const { origin } = new URL(z.url().parse(testInfo.project.use.baseURL));
  const created = await page.request.post("/api/agent-conversations", {
    data: {
      message: "Reply exactly provenance-ready. Do not call tools.",
      modelId: originalModel,
      operationId: crypto.randomUUID(),
    },
    headers: { origin },
  });
  expect(created.status()).toBe(200);
  const source = conversationBinding.parse(await created.json());
  await page.goto(`/chat/${source.id}`);
  const originalResponse = page.getByRole("log").locator(starterResponse);
  await expect(originalResponse).toBeVisible({ timeout: 45_000 });
  await expect(
    page.getByText("Ready", { exact: true }).filter({ visible: true })
  ).toBeVisible();
  const originalText =
    (await originalResponse.locator("p").first().textContent()) ?? "";
  expect(originalText.trim()).not.toBe("");
  await getDb()
    .update(eveConversation)
    .set({ visibility: "public" })
    .where(eq(eveConversation.id, source.id));
  const copyInput = {
    modelId: selectedModel,
    operationId: crypto.randomUUID(),
    fork: { branchId: source.id },
    message: "Continue briefly without using tools.",
  };
  let copied = await page.request.post("/api/agent-conversations", {
    data: copyInput,
    headers: { origin },
  });
  await expect
    .poll(
      async () => {
        if (copied.status() === 503) {
          copied = await page.request.post("/api/agent-conversations", {
            data: copyInput,
            headers: { origin },
          });
        }
        return copied.status();
      },
      { intervals: [1000, 2000, 4000], timeout: 45_000 }
    )
    .toBe(200);
  const destination = conversationBinding.parse(await copied.json());
  await page.request.post("/api/chat-model", {
    data: { model: selectedModel },
  });
  const chatId = await readLogicalChatId(page.request, destination.id);
  await page.goto(`/chat/${destination.id}`);
  const imported = page
    .getByRole("log")
    .locator(assistantResponse)
    .filter({
      has: page.getByText(originalText, { exact: true }),
    });
  await expect(imported).toContainText(originalText, { timeout: 30_000 });
  await page.reload();
  await expect(
    page.getByText("Ready", { exact: true }).filter({ visible: true })
  ).toBeVisible();
  await expect(imported).toContainText(originalText);
  const regenerate = imported.getByRole("button", {
    exact: true,
    name: "Regenerate response",
  });
  await expect(regenerate).toBeEnabled();
  await page.getByRole("log").screenshot({
    animations: "disabled",
    path: testInfo.outputPath("imported-regeneration.png"),
  });
  let regenerated: z.infer<typeof conversationBinding> | undefined;
  await page.route(
    "**/api/agent-conversations",
    async (route) => {
      const input = createConversationInput.parse(
        route.request().postDataJSON()
      );
      expect(input.fork).toEqual({
        branchId: destination.id,
        beforeMessageId: expect.any(String),
      });
      expect(input.modelId).toBe(originalModel);
      const response = await route.fetch({ timeout: 90_000 });
      expect(response.status()).toBe(200);
      regenerated = conversationBinding.parse(await response.json());
      await route.fulfill({ response });
    },
    { times: 1 }
  );
  await regenerate.click();
  await expect.poll(() => regenerated?.id, { timeout: 95_000 }).toBeTruthy();
  await expect(page).toHaveURL(`${origin}/chat/${chatId}`);
  const [retry] = regenerated
    ? await getDb()
        .select({ modelId: eveConversation.initialModelId })
        .from(eveConversation)
        .where(eq(eveConversation.id, regenerated.id))
    : [];
  expect(retry?.modelId).toBe(originalModel);
  await expect(
    page.getByText("Ready", { exact: true }).filter({ visible: true })
  ).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(`${origin}/chat/${chatId}`);
  await expect(
    page.getByRole("log").locator(starterResponse).first()
  ).toBeVisible({
    timeout: 30_000,
  });
});
