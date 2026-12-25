import { nativeToolEvents } from "./helpers/eve-tool-events";
import { expect, test } from "@playwright/test";
import type { Browser, Page, Route } from "@playwright/test";
import { eq } from "drizzle-orm";
import { Client } from "eve/client";
import { z } from "zod";

import { getDb } from "../lib/db/client";
import {
  eveConversation,
  eveFileReference,
  eveStoredFile,
} from "../lib/db/schema";
import { env } from "../lib/env";
import { getEveConnectionOptions } from "../lib/eve/connection-options";
import { toolResultSchema } from "../lib/eve/tool-result";
import { keyFromFileUrl } from "../lib/file-url";
import { readLogicalChatId } from "./eve-test-chat-identity";
import { assertEveTestDatabase } from "./eve-test-database";

assertEveTestDatabase(env.DATABASE_URL);
test("native image generation, editing and sharing preserve stored results", async ({
  page,
  browser,
}: {
  page: Page;
  browser: Browser;
}) => {
  test.setTimeout(300_000);
  await page.route("https://unpkg.com/react-scan/**", async (route: Route) => {
    await route.abort();
  });
  await page.goto("/api/dev-login");
  const created = await page.request.post("/api/agent-conversations", {
    data: {
      message:
        'Use generateImage exactly once with prompt "A solid blue square on a white background". No other tools.',
      modelId: "openai/gpt-4.1-mini-fast",
      operationId: crypto.randomUUID(),
    },
    headers: { origin: new URL(page.url()).origin },
  });
  expect(created.ok(), await created.text()).toBe(true);
  const binding = z
    .object({ id: z.uuid(), sessionId: z.string() })
    .parse(await created.json());
  const chatId = await readLogicalChatId(page.request, binding.id);
  await page.goto(`/chat/${chatId}`);
  const image = page.locator('img[data-nimg][src*="/api/files/"]').first();
  await expect(image).toBeVisible({ timeout: 150_000 });
  await expect
    .poll(
      async () =>
        await image.evaluate(
          (element: unknown) =>
            element instanceof HTMLImageElement && element.naturalWidth > 0
        )
    )
    .toBe(true);
  const src = z
    .string()
    .min(1)
    .parse(await image.getAttribute("src"));
  await page.reload();
  await expect(image).toHaveAttribute("src", src);
  await expect(image).toBeVisible();
  await expect
    .poll(
      async () =>
        await image.evaluate(
          (element: unknown) =>
            element instanceof HTMLImageElement && element.naturalWidth > 0
        )
    )
    .toBe(true);
  const [conversation] = await getDb()
    .select()
    .from(eveConversation)
    .where(eq(eveConversation.id, binding.id));
  const client = new Client(getEveConnectionOptions(conversation.ownerId));
  const snapshot = await client.sessions
    .attach(binding.sessionId)
    .snapshot({ signal: AbortSignal.timeout(15_000) });
  const results = nativeToolEvents(
    snapshot.events,
    "generateImage",
    "call.settled"
  );
  expect(results).toHaveLength(1);
  const [result] = results;
  if (result.type !== "call.settled") {
    throw new Error("Missing native image result");
  }
  const receipt = toolResultSchema.parse(result.data.output);
  const { imageUrl } = z.object({ imageUrl: z.string() }).parse(receipt.output);
  const shown = new URL(src, page.url());
  expect(shown.origin).toBe(new URL(page.url()).origin);
  expect(keyFromFileUrl(shown.href)).toBeTruthy();
  expect(new URL(imageUrl, page.url()).href).toBe(shown.href);
  expect(receipt.usage.costUsd).toBeGreaterThan(0);
  await image.screenshot({
    animations: "disabled",
    path: "tests/eve-results/screenshots/eve-native-image.png",
  });
  await expect(page.getByText("Ready", { exact: true })).toBeVisible();
  await page
    .getByRole("textbox", { exact: true, name: "Message" })
    .fill(
      "Use generateImage exactly once to edit the image you just generated: change the blue square to green and keep the white background."
    );
  await page.getByRole("button", { exact: true, name: "Send" }).click();
  const images = page.locator('img[data-nimg][src*="/api/files/"]');
  await expect(images).toHaveCount(2, { timeout: 150_000 });
  const edited = images.nth(1);
  await expect(edited).not.toHaveAttribute("src", src);
  await expect
    .poll(
      async () =>
        await edited.evaluate(
          (element: unknown) =>
            element instanceof HTMLImageElement && element.naturalWidth > 0
        )
    )
    .toBe(true);
  const editedSrc = z
    .string()
    .min(1)
    .parse(await edited.getAttribute("src"));
  await expect(page.getByText("Ready", { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await page.reload();
  await expect(images).toHaveCount(2);
  await expect(images.nth(0)).toHaveAttribute("src", src);
  await expect(images.nth(1)).toHaveAttribute("src", editedSrc);
  await expect
    .poll(
      async () =>
        await edited.evaluate(
          (element: unknown) =>
            element instanceof HTMLImageElement && element.naturalWidth > 0
        )
    )
    .toBe(true);
  await edited.screenshot({
    animations: "disabled",
    path: "tests/eve-results/screenshots/eve-native-image-edited.png",
  });
  const afterEdit = await client.sessions
    .attach(binding.sessionId)
    .snapshot({ signal: AbortSignal.timeout(15_000) });
  const imageResults = nativeToolEvents(
    afterEdit.events,
    "generateImage",
    "call.settled"
  );
  expect(imageResults).toHaveLength(2);
  const registered = await getDb()
    .select({ key: eveFileReference.key, ownerId: eveStoredFile.ownerId })
    .from(eveFileReference)
    .innerJoin(eveStoredFile, eq(eveStoredFile.key, eveFileReference.key))
    .where(eq(eveFileReference.branchId, binding.id));
  expect(
    registered
      .map((file) => file.key)
      .toSorted((left, right) => Number(left > right) - Number(left < right))
  ).toEqual(
    [keyFromFileUrl(src), keyFromFileUrl(editedSrc)].toSorted(
      (left, right) =>
        Number(String(left) > String(right)) -
        Number(String(left) < String(right))
    )
  );
  expect(
    registered.every((file) => file.ownerId === conversation.ownerId)
  ).toBe(true);
  for (const event of imageResults) {
    if (event.type !== "call.settled") {
      throw new Error("Missing image result");
    }
    expect(
      toolResultSchema.parse(event.data.output).usage.costUsd
    ).toBeGreaterThan(0);
  }
  await page.getByRole("button", { exact: true, name: "Share chat" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { exact: true, name: "Share Chat" })
    .click();
  await expect(
    page.getByRole("button", { exact: true, name: "Make Private" })
  ).toBeEnabled();
  const anonymous = await browser.newContext();
  try {
    const shared = await anonymous.newPage();
    await shared.route(
      "https://unpkg.com/react-scan/**",
      async (route: Route) => {
        await route.abort();
      }
    );
    await shared.goto(new URL(`/share/${binding.id}`, page.url()).href);
    const sharedImages = shared.locator('img[data-nimg][src*="/api/files/"]');
    await expect(sharedImages).toHaveCount(2);
    await expect
      .poll(
        async () =>
          await sharedImages.evaluateAll((elements: readonly unknown[]) =>
            elements.every(
              (element: unknown) =>
                element instanceof HTMLImageElement && element.naturalWidth > 0
            )
          )
      )
      .toBe(true);
    await expect(shared.getByTestId("multimodal-input")).toHaveCount(0);
    await expect(sharedImages.nth(1)).toHaveAttribute("src", editedSrc);
    await page
      .getByRole("button", { exact: true, name: "Make Private" })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await shared.reload();
    await expect(
      shared.getByRole("heading", { exact: true, name: "404" })
    ).toBeVisible();
  } finally {
    await getDb()
      .update(eveConversation)
      .set({ visibility: "private" })
      .where(eq(eveConversation.id, binding.id));
    await anonymous.close();
  }
});
