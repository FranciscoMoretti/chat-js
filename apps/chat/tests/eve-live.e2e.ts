import { z } from "zod";
import { mkdir } from "node:fs/promises";

import { expect, test } from "@playwright/test";
import { eq, getTableColumns } from "drizzle-orm";
import { Client } from "eve/client";
import type { SessionStreamEvent } from "eve/client";

import { getEvePostgresStreamPositions } from "@/lib/eve/lifecycle/postgres/eve-stream-positions";

import { db } from "../lib/db/client";
import { getEveUsageCursor } from "../lib/db/eve-billing";
import { eveChat, eveConversation, eveUsage } from "../lib/db/schema";
import { conversationBinding } from "../lib/eve/contracts";
import { env } from "../lib/env";
import { getEveConnectionOptions } from "../lib/eve/connection-options";
import { EVE_MESSAGE_OPERATION_HEADER } from "../lib/eve/message-delivery";
import { reconcileEveUsage } from "../lib/eve/reconcile-usage";
import { assertEveTestDatabase } from "./eve-test-database";

assertEveTestDatabase(process.env.DATABASE_URL ?? "http://invalid");

test("real provider and replay-safe usage ledger", async ({ page }) => {
  test.setTimeout(180_000);
  page.setDefaultNavigationTimeout(120_000);
  await page.route("https://unpkg.com/react-scan/**", async (route) => {
    await route.abort();
  });
  await page.goto("/api/dev-login");
  await page.request.post("/api/chat-model", {
    data: { model: "google/gemini-2.5-flash" },
  });
  await page.goto("/");
  await page
    .getByRole("textbox", { exact: true, name: "Message" })
    .fill("Reply with exactly: Live EVE billing verified.");
  const creation = page.waitForResponse("**/api/agent-conversations");
  await page.getByRole("button", { exact: true, name: "Send" }).click();
  const created = await creation;
  expect(
    created.ok(),
    JSON.stringify({
      request: created.request().postData(),
      status: created.status(),
    })
  ).toBe(true);
  const binding = conversationBinding.parse(await created.json());
  const authResponse = await page.request.get("/api/auth/get-session");
  const principal = z
    .object({ user: z.object({ id: z.string() }) })
    .parse(await authResponse.json());
  const [conversation] = await db
    .select({
      ...getTableColumns(eveConversation),
      updatedAt: eveChat.updatedAt,
    })
    .from(eveConversation)
    .innerJoin(eveChat, eq(eveChat.id, eveConversation.chatId))
    .where(eq(eveConversation.id, binding.id));
  if (
    conversation === undefined ||
    conversation === null ||
    conversation.sessionId === undefined ||
    conversation.sessionId === null ||
    conversation.sessionId === ""
  ) {
    throw new Error("Missing session binding.");
  }
  expect(conversation).toMatchObject({
    ownerId: principal.user.id,
    sessionId: binding.sessionId,
    state: "bound",
  });
  await expect(page).toHaveURL(
    new RegExp(`/chat/${conversation.chatId}$`, "u")
  );
  expect(conversation.chatId).not.toBe(binding.id);
  const { ownerId, sessionId } = conversation;
  const client = new Client(getEveConnectionOptions(ownerId));
  const session = client.sessions.attach(sessionId);
  await expect
    .poll(
      async () => {
        const snapshot = await session.snapshot();
        return snapshot.events.some(
          (event) =>
            event.type === "turn.settled" && event.data.outcome === "completed"
        );
      },
      { timeout: 90_000 }
    )
    .toBe(true);
  await expect(page.getByText("Ready", { exact: true })).toBeVisible();
  const readUsage = async () =>
    await db.select().from(eveUsage).where(eq(eveUsage.sessionId, sessionId));
  await expect
    .poll(
      async () => {
        const rows = await readUsage();
        const returned = z.object({
          sessionId: z.literal(sessionId),
          ownerId: z.literal(ownerId),
          state: z.literal("returned"),
          modelId: z.string(),
        });
        const models = new Set(
          rows.flatMap((row) => {
            const attempt = returned.safeParse(row.modelAttempt);
            return attempt.success ? [attempt.data.modelId] : [];
          })
        );
        return (
          rows.every((row) => row.costUsd !== null) &&
          models.has("google/gemini-2.5-flash") &&
          models.has("google/gemini-2.5-flash-lite")
        );
      },
      { timeout: 30_000 }
    )
    .toBe(true);
  const usage = await readUsage();
  const charged = usage.reduce(
    (total, row: { readonly chargedCents: number }) => total + row.chargedCents,
    0
  );
  expect(charged).toBeGreaterThan(0);
  await reconcileEveUsage(ownerId, sessionId);
  // Exercise the actual Eve-created default stream, not a fixture that shares
  // the adapter's naming assumption. This catches SDK mapping changes on upgrade.
  await expect
    .poll(
      async () => {
        await reconcileEveUsage(ownerId, sessionId);
        const positions = await getEvePostgresStreamPositions(
          env.WORKFLOW_POSTGRES_URL ?? "",
          [sessionId]
        );
        const cursor = await getEveUsageCursor(ownerId, sessionId);
        return cursor > 0 && positions.get(sessionId) === cursor;
      },
      { intervals: [1000], timeout: 10_000 }
    )
    .toBe(true);
  const replayed = await db
    .select()
    .from(eveUsage)
    .where(eq(eveUsage.sessionId, sessionId));
  expect(
    replayed.reduce(
      (total, row: { readonly chargedCents: number }) =>
        total + row.chargedCents,
      0
    )
  ).toBe(charged);
  await expect(page.getByText("Ready", { exact: true })).toBeVisible();
  const compaction = await session.compact();
  const compactionResult = await compaction.result();
  expect(compactionResult.status).toBe("completed");
  await expect
    .poll(
      async () => {
        const snapshot = await session.snapshot();
        return snapshot.events.some(
          (event: SessionStreamEvent) =>
            event.type === "context.settled" &&
            event.data.kind === "compaction" &&
            event.data.outcome === "completed"
        );
      },
      { intervals: [1000], timeout: 90_000 }
    )
    .toBe(true);
  const compactionUsage = await db
    .select()
    .from(eveUsage)
    .where(eq(eveUsage.sessionId, sessionId));
  const maintenance = compactionUsage.filter(
    (row) => row.turnId === "chatjs:maintenance" && row.modelAttempt !== null
  );
  expect(maintenance.length).toBeGreaterThan(0);
  for (const recorded of maintenance) {
    expect(recorded.ownerId).toBe(ownerId);
    expect(Number(recorded.costUsd)).toBeGreaterThan(0);
    expect(recorded.modelAttempt).toMatchObject({
      ownerId,
      sessionId,
      state: "returned",
    });
  }
  const beforeReplay = await db
    .select()
    .from(eveUsage)
    .where(eq(eveUsage.sessionId, sessionId));
  await reconcileEveUsage(ownerId, sessionId);
  const afterReplay = await db
    .select()
    .from(eveUsage)
    .where(eq(eveUsage.sessionId, sessionId));
  expect(afterReplay.length).toBe(beforeReplay.length);
  expect(
    afterReplay.reduce(
      (total, row: { readonly chargedCents: number }) =>
        total + row.chargedCents,
      0
    )
  ).toBe(
    beforeReplay.reduce(
      (total, row: { readonly chargedCents: number }) =>
        total + row.chargedCents,
      0
    )
  );
  await page.reload();
  await expect(page.getByRole("log")).toContainText(
    "Live EVE billing verified."
  );
  await mkdir("tests/eve-results/screenshots", { recursive: true });
  await page.getByRole("log").screenshot({
    animations: "disabled",
    path: "tests/eve-results/screenshots/live-eve-billing.png",
  });
});

test("the composer selects models for initial and subsequent durable turns", async ({
  page,
}) => {
  await page.route("https://unpkg.com/react-scan/**", async (route) => {
    await route.abort();
  });
  await page.goto("/api/dev-login");
  await page.goto("/");
  await page.getByTestId("model-selector").filter({ visible: true }).click();
  await page.getByPlaceholder("Search models...").fill("GPT-4.1 mini");
  await page
    .getByRole("option", { exact: true, name: "GPT-4.1 mini (Fast)" })
    .click();
  await expect(
    page.getByTestId("model-selector").filter({ visible: true })
  ).toContainText("GPT-4.1 mini (Fast)");
  await mkdir("tests/eve-results/screenshots", { recursive: true });
  await page.screenshot({
    animations: "disabled",
    path: "tests/eve-results/screenshots/eve-model-picker.png",
  });
  await page
    .getByRole("textbox", { exact: true, name: "Message" })
    .fill("Reply with hello.");
  const creation = page.waitForResponse("**/api/agent-conversations");
  await page.getByRole("button", { exact: true, name: "Send" }).click();
  const created = await creation;

  expect(
    z
      .looseObject({ modelId: z.string() })
      .parse(created.request().postDataJSON()).modelId
  ).toBe("openai/gpt-4.1-mini-fast");
  expect(
    created.ok(),
    JSON.stringify({
      request: created.request().postData(),
      status: created.status(),
    })
  ).toBe(true);
  const { id: branchId, sessionId } = conversationBinding.parse(
    await created.json()
  );
  await expect(page.getByText("Ready", { exact: true })).toBeVisible({
    timeout: 90_000,
  });
  const [conversation] = await db
    .select({
      chatId: eveConversation.chatId,
      initialModelId: eveConversation.initialModelId,
      ownerId: eveConversation.ownerId,
      sessionId: eveConversation.sessionId,
      updatedAt: eveChat.updatedAt,
    })
    .from(eveConversation)
    .innerJoin(eveChat, eq(eveChat.id, eveConversation.chatId))
    .where(eq(eveConversation.id, branchId));
  if (conversation === undefined) {
    throw new Error(`Missing created branch ${branchId}`);
  }
  expect(conversation.sessionId).toBe(sessionId);
  await expect(page).toHaveURL(`/chat/${conversation.chatId}`);
  const endpoint = `/api/eve/v1/session/${sessionId}`;
  const rejected = await page.request.post(endpoint, {
    data: { message: "Do not dispatch this", modelId: "invalid-model" },
    headers: {
      [EVE_MESSAGE_OPERATION_HEADER]: crypto.randomUUID(),
      origin: new URL(page.url()).origin,
    },
  });
  expect(rejected.status()).toBe(400);
  expect(conversation.initialModelId).toBe("openai/gpt-4.1-mini-fast");
  const selected = "openai/gpt-4.1-fast";
  await page.getByTestId("model-selector").filter({ visible: true }).click();
  await page.getByPlaceholder("Search models...").fill("GPT-4.1");
  await page
    .getByRole("option", { exact: true, name: "GPT-4.1 (Fast)" })
    .click();
  await page
    .getByRole("textbox", { exact: true, name: "Message" })
    .fill("Reply exactly model-switch-ok");
  await page.getByRole("button", { exact: true, name: "Send" }).click();
  await expect(
    page.getByRole("textbox", { exact: true, name: "Message" })
  ).toBeEmpty();
  const client = new Client(getEveConnectionOptions(conversation.ownerId));
  const session = client.sessions.attach(sessionId);
  await expect
    .poll(
      async () => {
        const current = await session.snapshot();
        return current.events.filter(
          (event: SessionStreamEvent) =>
            event.type === "turn.settled" && event.data.outcome === "completed"
        ).length;
      },
      { timeout: 90_000 }
    )
    .toBe(2);
  await page.reload();
  await expect(page.getByRole("log")).toContainText("model-switch-ok", {
    timeout: 90_000,
  });
  await expect(page.getByText("Ready", { exact: true })).toBeVisible();
  const snapshot = await session.snapshot();
  const firstStep = snapshot.events.find(
    (
      event: SessionStreamEvent
    ): event is Extract<SessionStreamEvent, { type: "model.started" }> =>
      event.type === "model.started"
  );
  expect(firstStep?.data.modelId).toBe("openai/gpt-4.1-mini-fast");
  await expect(
    page.getByTestId("model-selector").filter({ visible: true })
  ).toContainText("GPT-4.1 (Fast)");
  const lastStep = snapshot.events.findLast(
    (
      event: SessionStreamEvent
    ): event is Extract<SessionStreamEvent, { type: "model.started" }> =>
      event.type === "model.started"
  );
  expect(lastStep?.data.modelId).toBe(selected);
  expect(
    snapshot.events.filter(
      (event: SessionStreamEvent) => event.type === "delivery.consumed"
    )
  ).toHaveLength(2);
  await reconcileEveUsage(conversation.ownerId, sessionId);
  const [activeChat] = await db
    .select({ updatedAt: eveChat.updatedAt })
    .from(eveChat)
    .where(eq(eveChat.id, conversation.chatId));
  expect(activeChat?.updatedAt.getTime()).toBeGreaterThan(
    conversation.updatedAt.getTime()
  );
  const readUsage = async () =>
    await db
      .select({
        eventId: eveUsage.eventId,
        turnId: eveUsage.turnId,
        costUsd: eveUsage.costUsd,
        chargedCents: eveUsage.chargedCents,
        modelAttempt: eveUsage.modelAttempt,
      })
      .from(eveUsage)
      .where(eq(eveUsage.sessionId, sessionId))
      .orderBy(eveUsage.eventId);
  const chargedUsage = await readUsage();
  const startedTurns = snapshot.events.flatMap((event: SessionStreamEvent) =>
    event.type === "turn.started" ? [event.data.turnId] : []
  );
  expect(startedTurns).toHaveLength(2);
  expect(new Set(chargedUsage.map((entry) => entry.turnId))).toEqual(
    new Set(startedTurns)
  );
  for (const entry of chargedUsage) {
    expect(entry.turnId).not.toBe("");
    expect(entry.costUsd).not.toBeNull();
  }
  expect(
    chargedUsage.some(
      (entry) => entry.modelAttempt === null && entry.chargedCents > 0
    )
  ).toBe(true);
  // Replay tool receipts from both turns even when the billing cursor is current.
  await reconcileEveUsage(conversation.ownerId, sessionId, true);
  expect(await readUsage()).toEqual(chargedUsage);
});

test("a definitive model rejection unlocks the composer and releases the operation", async ({
  page,
}) => {
  await page.route("https://unpkg.com/react-scan/**", async (route) => {
    await route.abort();
  });
  await page.goto("/api/dev-login");
  await page.goto("/");
  await page.route("**/api/agent-conversations", async (route) => {
    await route.fulfill({
      body: JSON.stringify({
        error: "This model is not available for chat.",
        creationRejected: true,
      }),
      contentType: "application/json",
      status: 400,
    });
  });
  await page
    .getByRole("textbox", { exact: true, name: "Message" })
    .fill("Retain my draft");
  const firstRequest = page.waitForRequest("**/api/agent-conversations");
  await page.getByRole("button", { exact: true, name: "Send" }).click();
  const firstRequestResult = await firstRequest;

  const first = z
    .looseObject({ operationId: z.string() })
    .parse(firstRequestResult.postDataJSON());
  await expect(
    page.getByRole("alert").filter({ hasText: "This model is not available" })
  ).toBeVisible();
  const picker = page.getByTestId("model-selector").filter({ visible: true });
  await expect(picker).toBeEnabled();
  await picker.click();
  await page.getByPlaceholder("Search models...").fill("GPT-4.1 mini");
  await page
    .getByRole("option", { exact: true, name: "GPT-4.1 mini (Fast)" })
    .click();
  await expect(
    page.getByRole("textbox", { exact: true, name: "Message" })
  ).toHaveValue("Retain my draft");
  const secondRequest = page.waitForRequest("**/api/agent-conversations");
  await page.getByRole("button", { exact: true, name: "Send" }).click();
  const secondRequestResult = await secondRequest;

  const second = z
    .looseObject({ operationId: z.string(), modelId: z.string() })
    .parse(secondRequestResult.postDataJSON());

  expect(second.operationId).not.toBe(first.operationId);

  expect(second.modelId).toBe("openai/gpt-4.1-mini-fast");
});
