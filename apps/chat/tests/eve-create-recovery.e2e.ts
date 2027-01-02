import { rootChatId } from "../chatjs/core/chat/contracts";
import { expect, test } from "@playwright/test";
import { Client } from "eve/client";
import { z } from "zod";

import { createEveConversation, getEveCreation } from "../lib/db/eve-creation";
import { env } from "../lib/env";
import { getEveConnectionOptions } from "../lib/eve/connection-options";
import { eveRequest } from "../lib/eve/server";
import { assertEveTestDatabase } from "./eve-test-database";

assertEveTestDatabase(env.DATABASE_URL);

test("a lost native creation reply recovers the same session from the retained composer", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.route("https://unpkg.com/react-scan/**", async (route) => {
    await route.abort();
  });
  await page.goto("/api/dev-login");
  const authSessionResponse = await page.request.get("/api/auth/get-session");
  const session = z
    .object({ user: z.object({ id: z.string() }) })
    .parse(await authSessionResponse.json());
  const operation = {
    message: "Reply only with creation-recovered-73.",
    modelId: "openai/gpt-4.1-mini-fast",
    operationId: crypto.randomUUID(),
  };
  let nativeSessionId = "";
  await expect(
    createEveConversation(
      session.user.id,
      operation.operationId,
      operation.message,
      async (id) => {
        const results = await Promise.all(
          [0, 1].map(
            async () =>
              await eveRequest(
                session.user.id,
                "/eve/v1/session",
                {
                  body: JSON.stringify({
                    operationId: id,
                    message: operation.message,
                  }),
                  method: "POST",
                  signal: AbortSignal.timeout(30_000),
                },
                operation.modelId
              )
          )
        );
        const sessionIds: string[] = [];
        await Promise.all(
          results.map(async (result) => {
            expect(result.ok).toBe(true);
            const response = z
              .object({ sessionId: z.string() })
              .parse(await result.json());
            sessionIds.push(response.sessionId);
            expect(result.headers.get("x-eve-session-id")).toBe(
              response.sessionId
            );
          })
        );
        expect(new Set(sessionIds).size).toBe(1);
        [nativeSessionId] = sessionIds;
        throw new Error("Simulated lost native reply before app binding");
      },
      { initialModelId: operation.modelId }
    )
  ).rejects.toThrow("Simulated lost native reply");
  const reservation = await getEveCreation(
    session.user.id,
    operation.operationId
  );
  expect(reservation?.state).toBe("uncertain");
  const lookup = await eveRequest(
    session.user.id,
    `/eve/v1/operation/${reservation?.id}`
  );
  expect(lookup.status).toBe(200);
  expect(await lookup.json()).toEqual({ sessionId: nativeSessionId });
  const otherOwner = await eveRequest(
    crypto.randomUUID(),
    `/eve/v1/operation/${reservation?.id}`
  );
  expect(otherOwner.status).toBe(404);
  expect(await otherOwner.json()).toMatchObject({
    code: "eve_operation_not_found",
  });
  await page.goto("/");
  await page.evaluate(
    ({ ownerId, pending }) => {
      sessionStorage.setItem(
        `chatjs.eve.pending:${ownerId}:operation:${pending.operationId}`,
        JSON.stringify(pending)
      );
    },
    { ownerId: session.user.id, pending: operation }
  );
  await page.goto(`/chat/pending/${operation.operationId}`);
  await expect(page.getByText(operation.message)).toBeVisible();
  await page.getByRole("button", { exact: true, name: "Try again" }).click();
  await expect(page).toHaveURL(
    new URL(`/chat/${reservation?.chatId}`, page.url()).href
  );
  await expect(page.getByText("Ready", { exact: true })).toBeVisible({
    timeout: 90_000,
  });
  const bound = await getEveCreation(session.user.id, operation.operationId);
  expect(bound?.sessionId).toBe(nativeSessionId);
  expect(bound?.state).toBe("bound");
  const client = new Client(getEveConnectionOptions(session.user.id));
  const snapshot = await client.sessions
    .attach(nativeSessionId)
    .snapshot({ signal: AbortSignal.timeout(15_000) });
  expect(
    snapshot.events.filter((event) => event.type === "delivery.consumed")
  ).toHaveLength(1);
  expect(
    await page.evaluate(
      (key) => sessionStorage.getItem(key),
      `chatjs.eve.pending:${session.user.id}:operation:${operation.operationId}`
    )
  ).toBeNull();
});

test("an unresolved project conversation recovers after its project is deleted", async ({
  page,
}, testInfo) => {
  await page.route("https://unpkg.com/react-scan/**", async (route) => {
    await route.abort();
  });
  await page.goto("/api/dev-login");
  const authSessionResponse = await page.request.get("/api/auth/get-session");
  const session = z
    .object({ user: z.object({ id: z.string() }) })
    .parse(await authSessionResponse.json());
  const response = await page.request.post("/api/trpc/project.create", {
    data: { json: { name: "Recovery project fixture" } },
  });
  expect(response.ok()).toBe(true);
  const projectId = z
    .object({
      result: z.object({
        data: z.object({ json: z.object({ id: z.uuid() }) }),
      }),
    })
    .parse(await response.json()).result.data.json.id;
  const operation = {
    message: "Reply exactly project-recovery-ok.",
    modelId: "openai/gpt-4.1-mini-fast",
    operationId: crypto.randomUUID(),
    projectId,
  };
  await expect(
    createEveConversation(
      session.user.id,
      operation.operationId,
      operation.message,
      async () =>
        await Promise.reject(new Error("Simulated dispatch interruption")),
      {
        initialModelId: operation.modelId,
        initialRequest: operation,
      }
    )
  ).rejects.toThrow("Simulated dispatch interruption");
  const reservation = await getEveCreation(
    session.user.id,
    operation.operationId
  );
  expect(reservation?.state).toBe("uncertain");
  const removed = await page.request.post("/api/trpc/project.remove", {
    data: { json: { id: projectId } },
  });
  expect(removed.ok()).toBe(true);
  const storageKey = `chatjs.eve.pending:${session.user.id}:project:${projectId}`;
  await page.evaluate(
    ({ key, pending }) => {
      sessionStorage.setItem(key, JSON.stringify(pending));
    },
    {
      key: storageKey,
      pending: { ...operation, operationId: crypto.randomUUID() },
    }
  );
  await page.goto(`/chat/${reservation?.id}`);
  const recovery = page.getByRole("region", { name: "Conversation recovery" });
  await expect(recovery).toContainText(
    "Open the tab where you sent your message"
  );
  await expect(recovery.getByRole("button", { name: "Try again" })).toHaveCount(
    0
  );
  await recovery.screenshot({
    path: testInfo.outputPath("recovery-missing.png"),
  });
  await page.evaluate(
    ({ key, pending }) => {
      sessionStorage.setItem(key, JSON.stringify(pending));
    },
    { key: storageKey, pending: operation }
  );
  await page.reload();
  await expect(recovery).toContainText(operation.message);
  await page.route(
    "**/api/agent-conversations",
    async (route) => {
      await route.fulfill({
        body: JSON.stringify({ error: "Temporary recovery failure" }),
        contentType: "application/json",
        status: 503,
      });
    },
    { times: 1 }
  );
  await recovery.getByRole("button", { name: "Try again" }).click();
  await expect(recovery.getByRole("alert")).toHaveText(
    "We couldn’t confirm delivery."
  );
  expect(
    await page.evaluate(
      (key): unknown => JSON.parse(sessionStorage.getItem(key) ?? "null"),
      storageKey
    )
  ).toEqual(operation);
  await page.setViewportSize({ height: 850, width: 390 });
  await recovery.screenshot({
    path: testInfo.outputPath("recovery-error-mobile.png"),
  });
  const retryGate: PromiseWithResolvers<void> = Promise.withResolvers();
  await page.route(
    "**/api/agent-conversations",
    async (route) => {
      await retryGate.promise;
      await route.continue();
    },
    { times: 1 }
  );
  await recovery.getByRole("button", { name: "Try again" }).click();
  await expect(
    recovery.getByRole("button", { name: "Trying again…" })
  ).toBeDisabled();
  await recovery.screenshot({
    path: testInfo.outputPath("recovery-pending-mobile.png"),
  });
  retryGate.resolve();
  await expect(page.locator('[data-role="assistant"]')).toContainText(
    "project-recovery-ok",
    { timeout: 90_000 }
  );
  const bound = await getEveCreation(session.user.id, operation.operationId);
  expect(bound?.state).toBe("bound");
  expect(bound?.id).toBe(reservation?.id);
  expect(
    await page.evaluate((key) => sessionStorage.getItem(key), storageKey)
  ).toBeNull();
  await page.reload();
  await expect(page.locator('[data-role="user"]')).toHaveCount(1);
  await expect(page.locator('[data-role="assistant"]')).toContainText(
    "project-recovery-ok"
  );
});

test("a missing project preserves an unreserved request until definitive rejection", async ({
  page,
}, testInfo) => {
  await page.route("https://unpkg.com/react-scan/**", async (route) => {
    await route.abort();
  });
  await page.goto("/api/dev-login");
  const authSessionResponse = await page.request.get("/api/auth/get-session");
  const session = z
    .object({ user: z.object({ id: z.string() }) })
    .parse(await authSessionResponse.json());
  const projectId = crypto.randomUUID();
  const operation = {
    message: "Preserve my missing project draft",
    modelId: "openai/gpt-4.1-mini-fast",
    operationId: crypto.randomUUID(),
    projectId,
  };
  const key = `chatjs.eve.pending:${session.user.id}:project:${projectId}`;
  await page.evaluate(
    ({ key: pendingStorageKey, operation: pendingOperation }) => {
      sessionStorage.setItem(
        pendingStorageKey,
        JSON.stringify(pendingOperation)
      );
    },
    { key, operation }
  );
  await page.goto(`/project/${projectId}`);
  const recovery = page.getByRole("region", { name: "Conversation recovery" });
  await expect(recovery).toContainText(operation.message);
  await page.route(
    "**/api/agent-conversations",
    async (route) => {
      expect(route.request().postDataJSON()).toEqual(operation);
      await route.fulfill({
        body: JSON.stringify({ error: "Temporary failure" }),
        contentType: "application/json",
        status: 503,
      });
    },
    { times: 1 }
  );
  await recovery.getByRole("button", { name: "Try again" }).click();
  await expect(recovery.getByRole("alert")).toHaveText(
    "We couldn’t confirm delivery."
  );
  await expect(
    recovery.getByRole("button", { name: "Continue without project" })
  ).toHaveCount(0);
  await page.reload();
  await expect(recovery).toContainText(operation.message);
  await recovery.screenshot({
    path: testInfo.outputPath("missing-project-retained.png"),
  });
  await page.route(
    "**/api/agent-conversations",
    async (route) => {
      expect(route.request().postDataJSON()).toEqual(operation);
      await route.fulfill({
        body: JSON.stringify({
          error: "Project not found",
          creationRejected: true,
          code: "project_not_found",
        }),
        contentType: "application/json",
        status: 404,
      });
    },
    { times: 1 }
  );
  await recovery.getByRole("button", { name: "Try again" }).click();
  await expect(
    recovery.getByRole("button", { name: "Continue without project" })
  ).toBeVisible();
  await page.setViewportSize({ height: 850, width: 390 });
  await recovery.screenshot({
    path: testInfo.outputPath("missing-project-rejected-mobile.png"),
  });
  await recovery
    .getByRole("button", { name: "Continue without project" })
    .click();
  await expect(page).toHaveURL(/\/chat\/[a-f0-9-]{36}$/u);
  await expect(page.getByText(operation.message)).toBeVisible();
  const saved = await page.evaluate(
    ({
      key: savedStorageKey,
      ownerId,
      message,
    }): { next: unknown; old: string | null } => ({
      next: Object.keys(sessionStorage)
        .filter(
          (name) =>
            name.startsWith(`chatjs.eve.pending:${ownerId}:operation:`) &&
            !name.endsWith(":follow-up")
        )
        .map((name): unknown =>
          JSON.parse(sessionStorage.getItem(name) ?? "null")
        )
        .find(
          (request) =>
            typeof request === "object" &&
            request !== null &&
            "message" in request &&
            request.message === message
        ),
      old: sessionStorage.getItem(savedStorageKey),
    }),
    { key, ownerId: session.user.id, message: operation.message }
  );
  expect(saved.old).toBeNull();
  const next = z.object({ operationId: z.uuid() }).parse(saved.next);
  expect(new URL(page.url()).pathname).toBe(
    `/chat/${rootChatId(session.user.id, next.operationId)}`
  );
  expect(saved.next).toMatchObject({
    message: operation.message,
    modelId: operation.modelId,
  });

  expect(
    z.looseObject({ operationId: z.string() }).parse(saved.next).operationId
  ).not.toBe(operation.operationId);

  expect(
    z.looseObject({ projectId: z.unknown().optional() }).parse(saved.next)
      .projectId
  ).toBeUndefined();
});

test("a rejected project composer retains its request across project deletion", async ({
  page,
}, testInfo) => {
  await page.route("https://unpkg.com/react-scan/**", async (route) => {
    await route.abort();
  });
  await page.goto("/api/dev-login");
  const authSessionResponse = await page.request.get("/api/auth/get-session");
  const session = z
    .object({ user: z.object({ id: z.string() }) })
    .parse(await authSessionResponse.json());
  const created = await page.request.post("/api/trpc/project.create", {
    data: { json: { name: "Rejected creation fixture" } },
  });
  expect(created.ok()).toBe(true);
  const projectId = z
    .object({
      result: z.object({
        data: z.object({ json: z.object({ id: z.uuid() }) }),
      }),
    })
    .parse(await created.json()).result.data.json.id;
  await page.goto(`/project/${projectId}`);
  await page
    .locator('[aria-label="Message"]')
    .fill("Preserve rejected composer");
  await page.route("**/api/agent-conversations", async (route) => {
    await route.fulfill({
      body: JSON.stringify({
        error: "Project not found",
        creationRejected: true,
        code: "project_not_found",
      }),
      contentType: "application/json",
      status: 404,
    });
  });
  await page.getByRole("button", { exact: true, name: "Send" }).click();
  const recovery = page.getByRole("region", { name: "Conversation recovery" });
  await expect(
    recovery.getByRole("button", { name: "Continue without project" })
  ).toBeVisible();
  const key = `chatjs.eve.pending:${session.user.id}:project:${projectId}`;
  const retained = await page.evaluate(
    (storageKeyArgument) => sessionStorage.getItem(storageKeyArgument),
    key
  );
  expect(retained).not.toBeNull();
  await recovery.screenshot({
    path: testInfo.outputPath("project-composer-rejected.png"),
  });
  const removed = await page.request.post("/api/trpc/project.remove", {
    data: { json: { id: projectId } },
  });
  expect(removed.ok()).toBe(true);
  await page.reload();
  await expect(recovery).toContainText("Preserve rejected composer");
  expect(
    await page.evaluate(
      (storageKeyArgument) => sessionStorage.getItem(storageKeyArgument),
      key
    )
  ).toBe(retained);
});
