import { z } from "zod";
import { expect, test } from "@playwright/test";
import type { Response } from "@playwright/test";

import { readLogicalChatId } from "./eve-test-chat-identity";
import { conversationBinding } from "../lib/conversations/contracts";
import { assertEveTestDatabase } from "./eve-test-database";

assertEveTestDatabase(process.env.DATABASE_URL ?? "http://invalid");

const sourceModelId = "openai/gpt-5-nano";

test("edit recovery and regeneration replace the selected turn", async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  let cleanup: { id: string; origin: string } | undefined;
  let bodyFailed = false;
  let cleanupFailure: { error: unknown } | undefined;
  try {
    await page.route("https://unpkg.com/react-scan/**", async (route) => {
      await route.abort();
    });
    await page.goto("/api/dev-login");
    const { origin } = new URL(page.url());
    await page.request.post("/api/chat-model", {
      data: { model: sourceModelId },
    });
    const created = await page.request.post("/api/agent-conversations", {
      data: {
        message: "Reply briefly with amber.",
        modelId: sourceModelId,
        operationId: crypto.randomUUID(),
      },
      headers: { origin: new URL(page.url()).origin },
    });
    expect(created.ok(), await created.text()).toBe(true);
    const source = conversationBinding.parse(await created.json());
    const chatId = await readLogicalChatId(page.request, source.id);
    cleanup = { id: chatId, origin };
    await page.goto(`/chat/${source.id}`);
    await expect(
      page.getByText("Ready", { exact: true }).filter({ visible: true })
    ).toBeVisible({
      timeout: 90_000,
    });
    await page
      .getByRole("button", {
        exact: true,
        name: "Edit message",
      })
      .click();
    const userMessage = page
      .getByRole("log")
      .locator('[data-role="user"]')
      .first();
    const editor = userMessage.getByRole("group", {
      name: "Message composer",
    });
    await expect(editor).toBeVisible();
    await editor
      .getByRole("textbox", { exact: true, name: "Message" })
      .fill("Reply briefly with cobalt.");
    await userMessage.screenshot({
      animations: "disabled",
      path: testInfo.outputPath("edit-inline.png"),
    });

    const desktopViewport = page.viewportSize();
    await page.setViewportSize({ height: 844, width: 390 });
    await userMessage.screenshot({
      animations: "disabled",
      path: testInfo.outputPath("edit-inline-mobile.png"),
    });
    if (desktopViewport) {
      await page.setViewportSize(desktopViewport);
    }

    let accepted: ReturnType<typeof conversationBinding.parse> | undefined;
    await page.route(
      "**/api/agent-conversations",
      async (route) => {
        const response = await route.fetch();
        accepted = conversationBinding.parse(await response.json());
        await route.abort("failed");
      },
      { times: 1 }
    );
    await editor.getByRole("button", { exact: true, name: "Send" }).click();
    await expect(
      userMessage.getByRole("button", { name: "Retry version" })
    ).toBeEnabled({ timeout: 60_000 });
    expect(accepted).toBeDefined();
    await page.reload();
    await expect(
      page
        .getByRole("region", { name: "Version recovery" })
        .filter({ hasText: "We couldn’t confirm your edit." })
    ).toBeVisible();
    await userMessage.getByRole("button", { name: "Retry version" }).click();
    await expect(page).toHaveURL(new RegExp(`/chat/${chatId}$`, "u"), {
      timeout: 60_000,
    });
    await expect(
      page.getByText("Ready", { exact: true }).filter({ visible: true })
    ).toBeVisible({
      timeout: 90_000,
    });
    await expect(
      page.getByRole("log").locator('[data-role="user"]').last()
    ).toContainText("cobalt");
    await expect(
      page.getByRole("log").locator('[data-role="assistant"]')
    ).toHaveCount(1);
    await expect(page.getByRole("log")).not.toContainText("amber");
    await expect(
      page.getByRole("log").locator('[data-role="user"]')
    ).toHaveCount(1);
    await page.getByRole("log").screenshot({
      animations: "disabled",
      path: testInfo.outputPath("edited-messages.png"),
    });
    await page.getByTestId("model-selector").filter({ visible: true }).click();
    await page.getByPlaceholder("Search models...").fill("GPT-5 mini");
    await page
      .getByRole("option", { exact: true, name: "GPT-5 mini" })
      .filter({
        hasNot: page.getByTitle("Advanced reasoning capabilities", {
          exact: true,
        }),
      })
      .click();
    // Reload proves regeneration comes from durable response evidence, not a local selection cache.
    await page.reload();
    await expect(
      page.getByText("Ready", { exact: true }).filter({ visible: true })
    ).toBeVisible({
      timeout: 60_000,
    });
    const regenerated = page.waitForResponse(
      (response: Readonly<Pick<Response, "request" | "url">>) =>
        response.url().endsWith("/api/agent-conversations") &&
        response.request().method() === "POST"
    );
    await page
      .getByRole("button", {
        exact: true,
        name: "Regenerate response",
      })
      .last()
      .click();
    const regeneration = await regenerated;
    expect(regeneration.ok()).toBe(true);

    expect(
      z
        .looseObject({ modelId: z.string() })
        .parse(regeneration.request().postDataJSON()).modelId
    ).toBe(sourceModelId);
    await expect(page).toHaveURL(new RegExp(`/chat/${chatId}$`, "u"), {
      timeout: 60_000,
    });
    await expect(
      page.getByText("Ready", { exact: true }).filter({ visible: true })
    ).toBeVisible({
      timeout: 90_000,
    });
    await expect(
      page.getByRole("log").locator('[data-role="user"]').last()
    ).toContainText("cobalt");
    await expect(
      page.getByRole("log").locator('[data-role="assistant"]')
    ).toHaveCount(1);
    await page
      .getByRole("log")
      .locator('[data-role="user"]')
      .first()
      .screenshot({
        animations: "disabled",
        path: testInfo.outputPath("version-navigation.png"),
      });
    await page
      .getByRole("log")
      .locator('[data-role="user"]')
      .first()
      .getByRole("button", { name: "Previous version", exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`/chat/${chatId}$`, "u"));
    await expect(
      page.getByRole("log").locator('[data-role="user"]').last()
    ).toContainText("amber");
    await expect(page.getByRole("log")).not.toContainText("cobalt");
    await page
      .getByRole("button", {
        exact: true,
        name: "Edit message",
      })
      .click();
    await editor
      .getByRole("textbox", { exact: true, name: "Message" })
      .fill("Keep this edited violet draft.");
    await page.route(
      "**/api/agent-conversations",
      async (route) => {
        await route.fulfill({
          json: { error: "Temporary test outage" },
          status: 503,
        });
      },
      { times: 1 }
    );
    await editor.getByRole("button", { exact: true, name: "Send" }).click();
    await expect(
      userMessage.getByRole("button", { name: "Retry version" })
    ).toBeEnabled();
    await page.reload();
    await expect(
      userMessage.getByRole("button", { name: "Retry version" })
    ).toBeVisible();
    await page.getByRole("region", { name: "Version recovery" }).screenshot({
      animations: "disabled",
      path: testInfo.outputPath("retained-edit.png"),
    });
    await page.route(
      "**/api/agent-conversations",
      async (route) => {
        await route.fulfill({
          json: { creationRejected: true, error: "Test model rejection" },
          status: 400,
        });
      },
      { times: 1 }
    );
    await userMessage.getByRole("button", { name: "Retry version" }).click();
    await expect(
      editor.getByRole("textbox", { exact: true, name: "Message" })
    ).toHaveValue("Keep this edited violet draft.");
    await expect(userMessage).toContainText("Test model rejection");
    let replacement: unknown;
    await page.route(
      "**/api/agent-conversations",
      async (route) => {
        replacement = route.request().postDataJSON();
        await route.fulfill({
          json: { creationRejected: true, error: "End of test" },
          status: 400,
        });
      },
      { times: 1 }
    );
    await editor.getByRole("button", { exact: true, name: "Send" }).click();
    await expect(userMessage).toContainText("End of test");
    expect(replacement).toMatchObject({
      fork: { branchId: source.id },
      message: "Keep this edited violet draft.",
    });
  } catch (error) {
    bodyFailed = true;
    throw error;
  } finally {
    testInfo.setTimeout(testInfo.timeout + 150_000);
    if (cleanup) {
      const url = `/api/agent-conversations/${cleanup.id}`;
      const headers = { origin: cleanup.origin };
      try {
        await expect
          .poll(
            async () => {
              const response = await page.request
                .delete(url, { headers, timeout: 30_000 })
                .catch(() => null);
              if (response?.status() !== 200) {
                return null;
              }
              const responseBody: unknown = await response.json();
              return responseBody;
            },
            { intervals: [1000, 2000, 5000], timeout: 90_000 }
          )
          .toEqual({ rootId: cleanup.id, status: "deleted" });
      } catch (error) {
        if (!bodyFailed) {
          cleanupFailure = { error };
        }
        testInfo.annotations.push({
          description: "Native conversation family cleanup also failed.",
          type: "cleanup",
        });
      }
    }
  }
  if (cleanupFailure) {
    throw cleanupFailure.error;
  }
});
