import { agentConfig } from "../lib/agent-config";
import { Client, conversationOf } from "eve/client";
import { userCredit } from "@/chatjs/plugins/credits/database/tables";
import { expect, test } from "@playwright/test";

import { eq, sql } from "drizzle-orm";
import { z } from "zod";

import { getDb } from "../lib/db/client";
import { eveConversation, eveUsage, user } from "../lib/db/schema";
import { conversationBinding } from "../lib/conversations/contracts";
import { getEveConnectionOptions } from "../lib/eve/connection-options";
import { insertEveConversationFixtures } from "./eve-conversation-fixture";
import { assertEveTestDatabase } from "./eve-test-database";

assertEveTestDatabase(process.env.DATABASE_URL ?? "http://invalid");

const modelId = "openai/gpt-5-nano";

test("fork API preserves native history in ChatJS and rejects changed retries and foreign sources", async ({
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
    await page.request.post("/api/chat-model", {
      data: { model: modelId },
    });
    const authSessionResponse = await page.request.get("/api/auth/get-session");
    const session = z
      .object({ user: z.object({ id: z.string() }) })
      .parse(await authSessionResponse.json());
    // The guarded test database uses virtual application credits for paid-tool tests.
    await getDb()
      .insert(userCredit)
      .values({ balanceCents: 1000, userId: session.user.id })
      .onConflictDoUpdate({
        set: { balanceCents: sql`greatest(${userCredit.balanceCents}, 1000)` },
        target: userCredit.userId,
      });

    const headers = { origin: new URL(page.url()).origin };
    const created = await page.request.post("/api/agent-conversations", {
      data: {
        message:
          "Remember the token CEDAR-PINE. Reply briefly. Do not call tools.",
        modelId,
        operationId: crypto.randomUUID(),
      },
      headers,
    });
    expect(created.ok(), await created.text()).toBe(true);
    const source = conversationBinding.parse(await created.json());
    cleanup = { id: source.id, origin: headers.origin };
    const [sourceRow] = await getDb()
      .select({ chatId: eveConversation.chatId })
      .from(eveConversation)
      .where(eq(eveConversation.id, source.id));
    expect(sourceRow).toBeDefined();
    cleanup.id = sourceRow.chatId;
    await page.goto(`/chat/${source.id}`);
    await expect(page.getByText("Ready", { exact: true })).toBeVisible({
      timeout: 90_000,
    });
    await page
      .getByRole("textbox", { exact: true, name: "Message" })
      .fill("Reply with original-second-response. Do not call tools.");
    await page.getByRole("button", { exact: true, name: "Send" }).click();
    await expect(
      page.getByRole("log").locator('[data-role="user"]').last()
    ).toContainText("Reply with original-second-response. Do not call tools.");
    await expect(
      page.getByRole("log").locator('[data-role="assistant"]')
    ).toHaveCount(2, {
      timeout: 90_000,
    });
    await expect(page.getByText("Ready", { exact: true })).toBeVisible();

    const operation = {
      fork: { branchId: source.id },
      message:
        "What token did I ask you to remember? Reply only with the token. Do not call tools.",
      modelId,
      operationId: crypto.randomUUID(),
    };
    const forked = await page.request.post("/api/agent-conversations", {
      data: operation,
      headers,
    });
    expect(forked.ok(), await forked.text()).toBe(true);
    const branch = conversationBinding.parse(await forked.json());
    expect(branch.sessionId).not.toBe(source.sessionId);
    await page.goto(`/chat/${branch.id}`);
    await expect(
      page.getByRole("log").locator('[data-role="assistant"]')
    ).toHaveCount(3, {
      timeout: 90_000,
    });
    await expect(
      page.getByRole("log").locator('[data-role="assistant"]').last()
    ).toContainText("CEDAR-PINE", { timeout: 90_000 });
    await expect(page.getByText("Ready", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("log").locator('[data-role="user"]')
    ).toHaveCount(3);
    await expect(page.getByRole("log")).toContainText(
      "original-second-response"
    );
    await page.reload();
    await expect(
      page.getByRole("log").locator('[data-role="user"]')
    ).toHaveCount(3);
    await expect(
      page.getByRole("log").locator('[data-role="assistant"]').last()
    ).toContainText("CEDAR-PINE");
    const replay = await page.request.post("/api/agent-conversations", {
      data: operation,
      headers,
    });
    expect(replay.ok(), await replay.text()).toBe(true);
    expect(conversationBinding.parse(await replay.json())).toEqual(branch);
    const changed = await page.request.post("/api/agent-conversations", {
      data: {
        ...operation,
        message: "A different copied prompt.",
      },
      headers,
    });
    expect(changed.status()).toBe(409);
    const readUsage = async () =>
      await getDb()
        .select()
        .from(eveUsage)
        .where(eq(eveUsage.sessionId, branch.sessionId));
    await expect
      .poll(
        async () => {
          const rows = await readUsage();
          return rows.filter((entry) => entry.costUsd !== null).length;
        },
        { timeout: 30_000 }
      )
      .toBe(2);
    const usage = await readUsage();
    // Follow-up suggestions have independent hook-model receipts. Only the new
    // branch turn may be billed; copied ancestor turns must not be charged again.
    expect(
      new Set(usage.map((entry: { readonly turnId: string }) => entry.turnId))
    ).toEqual(new Set(["turn_0"]));
    const modelReceipt = z.object({
      modelId: z.string(),
      state: z.literal("returned"),
      sessionId: z.literal(branch.sessionId),
    });
    expect(
      usage
        .map((entry) => modelReceipt.parse(entry.modelAttempt).modelId)
        .toSorted()
    ).toEqual(
      [modelId, agentConfig.tools.followupSuggestions.default].toSorted()
    );
    expect(usage.every((entry) => entry.costUsd !== null)).toBe(true);
    expect(new Set(usage.map((entry) => entry.generationId)).size).toBe(2);
    const [stored] = await getDb()
      .select()
      .from(eveConversation)
      .where(eq(eveConversation.id, branch.id));
    expect(stored?.parentBranchId).toBe(source.id);
    expect(stored?.rootBranchId).toBe(source.id);
    const client = new Client(getEveConnectionOptions(session.user.id));
    const snapshot = await client.sessions.attach(source.sessionId).snapshot();
    const sourceText = conversationOf(snapshot.events).messages.flatMap(
      (message) =>
        message.parts.flatMap((part) =>
          part.type === "text" ? [part.text] : []
        )
    );
    expect(sourceText.join("\n")).toContain("original-second-response");
    expect(sourceText.join("\n")).not.toContain(operation.message);

    const foreignOwner = crypto.randomUUID();
    const foreignId = crypto.randomUUID();
    await getDb()
      .insert(user)
      .values({
        email: `${foreignOwner}@test.invalid`,
        id: foreignOwner,
        name: "Foreign fork fixture",
      });
    await insertEveConversationFixtures({
      firstMessage: "Private source",
      id: foreignId,
      operationId: crypto.randomUUID(),
      ownerId: foreignOwner,
      sessionId: crypto.randomUUID(),
      state: "bound",
    });
    try {
      const forbidden = await page.request.post("/api/agent-conversations", {
        data: {
          ...operation,
          fork: { ...operation.fork, branchId: foreignId },
          operationId: crypto.randomUUID(),
        },
        headers,
      });
      expect(forbidden.status()).toBe(404);
      expect(await forbidden.json()).toMatchObject({
        code: "fork_source_unavailable",
        creationRejected: true,
      });
      const missing = await page.request.post("/api/agent-conversations", {
        data: {
          ...operation,
          fork: { ...operation.fork, branchId: crypto.randomUUID() },
          operationId: crypto.randomUUID(),
        },
        headers,
      });
      expect(missing.status()).toBe(404);
      expect(await missing.json()).toEqual(await forbidden.json());
      const raw = await page.request.post("/api/agent-conversations", {
        data: {
          ...operation,
          fork: { sessionId: source.sessionId },
        },
        headers,
      });
      expect(raw.status()).toBe(400);
    } finally {
      await getDb()
        .delete(eveConversation)
        .where(eq(eveConversation.id, foreignId));
      await getDb().delete(user).where(eq(user.id, foreignOwner));
    }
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
