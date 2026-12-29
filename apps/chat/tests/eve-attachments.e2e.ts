import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";

import { expect, test } from "@playwright/test";
import type { Request, Response } from "@playwright/test";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { getDb } from "../lib/db/client";
import { completeEveFilePurge } from "../lib/db/eve-file-purge";
import { prepareEveOrphanedFilePurge } from "../lib/db/eve-orphaned-files";
import {
  eveChat,
  eveConversation,
  eveFileReference,
  eveStoredFile,
  user,
} from "../lib/db/schema";
import { keyFromFileUrl } from "../lib/file-url";
import { assertEveTestDatabase } from "./eve-test-database";

assertEveTestDatabase(process.env.DATABASE_URL ?? "http://invalid");
const redAnswer = /red/iu;
const chatUrl = /\/chat\/[a-f0-9-]+$/u;
const redPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAb0lEQVR4nO3PAQkAAAyEwO9feoshgnABdLep8QUNyPEFDcjxBQ3I8QUNyPEFDcjxBQ3I8QUNyPEFDcjxBQ3I8QUNyPEFDcjxBQ3I8QUNyPEFDcjxBQ3I8QUNyPEFDcjxBQ3I8QUNyPEFDcjxBQ3IPanc8OLDQitxAAAAAElFTkSuQmCC",
  "base64"
);

// The standalone cleanup process must close its PostgreSQL pool before exiting.
const deleteUploadedFiles = (urls: readonly string[]): void => {
  execFileSync(
    "bun",
    [
      "--no-env-file",
      "-e",
      'import { getDb } from "./lib/db/client"; import { deleteFilesByUrls } from "./lib/file-storage"; try { await deleteFilesByUrls(JSON.parse(process.argv[1])); } finally { await getDb().$client.end({ timeout: 5 }); }',
      JSON.stringify(urls),
    ],
    { timeout: 60_000 }
  );
};

test("ChatJS upload remains durable through creation retries and message editing", async ({
  page,
}) => {
  test.setTimeout(180_000);
  page.setDefaultNavigationTimeout(60_000);
  await page.route("https://unpkg.com/react-scan/**", async (route) => {
    await route.abort();
  });
  await page.goto("/api/dev-login");
  await page.request.post("/api/chat-model", {
    data: { model: "google/gemini-2.5-flash-lite" },
  });
  const upload = await page.request.post("/api/files/upload", {
    multipart: {
      file: { buffer: redPng, mimeType: "image/png", name: "eve-square.png" },
    },
  });
  expect(upload.ok(), await upload.text()).toBe(true);
  const file = z.object({ url: z.string() }).parse(await upload.json());
  const cleanupUrls = [file.url];
  try {
    const input = {
      message: [
        {
          type: "text",
          text: "What is the dominant color of the attached square? Answer with just the color.",
        },
        {
          type: "file",
          data: file.url,
          mediaType: "image/png",
          filename: "eve-square.png",
        },
      ],
      modelId: "google/gemini-2.5-flash-lite",
      operationId: crypto.randomUUID(),
    };
    const options = {
      data: input,
      headers: { origin: new URL(page.url()).origin },
    };
    const created = await page.request.post(
      "/api/agent-conversations",
      options
    );
    expect(created.ok(), await created.text()).toBe(true);
    const binding = z
      .object({ id: z.uuid(), sessionId: z.string() })
      .parse(await created.json());
    expect(
      await getDb()
        .select({ key: eveFileReference.key })
        .from(eveFileReference)
        .where(eq(eveFileReference.branchId, binding.id))
    ).toEqual([{ key: keyFromFileUrl(file.url) }]);
    await page.goto(`/chat/${binding.id}`);
    await expect(page.getByText("Ready", { exact: true })).toBeVisible({
      timeout: 90_000,
    });
    await expect(page.locator('[data-role="assistant"]')).toContainText(
      redAnswer
    );
    await expect(
      page
        .getByRole("log")
        .getByRole("button", { exact: true, name: "eve-square.png" })
    ).toBeVisible();
    await page.reload();
    await expect(
      page
        .getByRole("log")
        .getByRole("button", { exact: true, name: "eve-square.png" })
    ).toBeVisible();
    await page
      .getByRole("log")
      .getByRole("button", { name: "eve-square.png" })
      .hover();
    const opened = page.waitForEvent("popup");
    await page.getByTitle("Open", { exact: true }).click();
    const preview = await opened;
    await expect(preview.locator("img")).toBeVisible();
    await expect
      .poll(
        async () =>
          await preview.locator("img").evaluate((image: HTMLImageElement) => ({
            width: image.naturalWidth,
            height: image.naturalHeight,
          }))
      )
      .toEqual({ width: 64, height: 64 });
    await preview.close();
    await mkdir("tests/eve-results/screenshots", { recursive: true });
    await page.getByTestId("attachments").screenshot({
      animations: "disabled",
      path: "tests/eve-results/screenshots/eve-image.png",
    });
    const retry = await page.request.post("/api/agent-conversations", options);
    expect(await retry.json()).toEqual(binding);
    const changed = await page.request.post("/api/agent-conversations", {
      ...options,
      data: {
        ...input,
        message: [
          input.message[0],
          { ...input.message[1], filename: "different.png" },
        ],
      },
    });
    expect(changed.status()).toBe(409);
    const external = await page.request.post("/api/agent-conversations", {
      ...options,
      data: {
        ...input,
        message: [
          {
            type: "file",
            data: "http://127.0.0.1/private",
            mediaType: "image/png",
            filename: "bad.png",
          },
        ],
        operationId: crypto.randomUUID(),
      },
    });
    expect(external.status()).toBe(400);
    await page
      .getByRole("button", {
        exact: true,
        name: "Edit message",
      })
      .click();
    const editor = page
      .getByRole("log")
      .getByRole("group", { name: "Message composer", exact: true });
    const sourceChatUrl = page.url();
    await expect(
      editor.getByRole("button", { exact: true, name: "eve-square.png" })
    ).toBeVisible();
    await expect
      .poll(
        async () =>
          await editor
            .getByRole("img", { exact: true, name: "eve-square.png" })
            .evaluate<boolean, HTMLImageElement>(
              (
                image: Readonly<
                  Pick<
                    HTMLImageElement,
                    "complete" | "naturalHeight" | "naturalWidth"
                  >
                >
              ) =>
                image instanceof HTMLImageElement &&
                image.complete &&
                image.naturalWidth > 0
            )
      )
      .toBe(true);
    await editor.screenshot({
      animations: "disabled",
      path: "tests/eve-results/screenshots/eve-edit-restored-attachment.png",
    });
    await editor
      .getByRole("textbox", { exact: true, name: "Message" })
      .fill(
        "Look at the attached square again. Reply with only its dominant color."
      );
    // Capture before the app's hard navigation discards browser response bodies.
    const forkReply = Promise.withResolvers<{
      status: number;
      body: unknown;
      input: unknown;
    }>();
    await page.route(
      "**/api/agent-conversations",
      async (route) => {
        const response = await route.fetch();
        forkReply.resolve({
          body: await response.json(),
          input: route.request().postDataJSON(),
          status: response.status(),
        });
        await route.fulfill({ response });
      },
      { times: 1 }
    );
    await editor.getByRole("button", { exact: true, name: "Send" }).click();
    const forkResponse = await forkReply.promise;
    expect(forkResponse.status).toBe(200);
    const forkInput = z
      .object({
        message: z.array(
          z.object({
            data: z.string().optional(),
            filename: z.string().optional(),
            mediaType: z.string().optional(),
            type: z.string(),
          })
        ),
      })
      .parse(forkResponse.input);
    const retained = forkInput.message.find((part) => part.type === "file");
    expect(retained).toMatchObject({
      filename: "eve-square.png",
      mediaType: "image/png",
    });
    if (
      retained === undefined ||
      retained === null ||
      retained.data === undefined ||
      retained.data === null ||
      retained.data === ""
    ) {
      throw new Error("Edited message lost its image");
    }
    cleanupUrls.push(retained.data);
    const retainedFile = await page.request.get(retained.data);
    expect(retainedFile.ok()).toBe(true);
    expect(await retainedFile.body()).toEqual(redPng);
    z.object({ id: z.uuid() }).parse(forkResponse.body);
    await expect(page).toHaveURL(sourceChatUrl);
    await expect(page.locator('[data-role="user"]')).toContainText(
      "Look at the attached square again"
    );
    await expect(page.getByText("Ready", { exact: true })).toBeVisible({
      timeout: 90_000,
    });
    await expect(page.locator('[data-role="assistant"]')).toContainText(
      redAnswer
    );
    await page.reload();
    await expect(
      page
        .getByRole("log")
        .getByRole("button", { exact: true, name: "eve-square.png" })
    ).toBeVisible();
    await expect(page.locator('[data-role="user"]')).toContainText(
      "Look at the attached square again"
    );
  } finally {
    // Note: `files-sdk` is ESM-only; run application cleanup with the project's Bun runtime.
    deleteUploadedFiles([...new Set(cleanupUrls)]);
  }
});

test("composer uploads and clears attachments, then reload confirms an in-flight multipart send", async ({
  page,
}) => {
  await page.route("https://unpkg.com/react-scan/**", async (route) => {
    await route.abort();
  });
  await page.goto("/api/dev-login");
  await page.request.post("/api/chat-model", {
    data: { model: "google/gemini-2.5-flash-lite" },
  });
  await page.goto("/");
  const urls: string[] = [];
  const attach = async (): Promise<void> => {
    const uploaded = page.waitForResponse(
      (response: Readonly<Pick<Response, "request" | "url">>) =>
        response.url().endsWith("/api/files/upload") &&
        response.request().method() === "POST"
    );
    await page
      .getByRole("group", { exact: true, name: "Message composer" })
      .getByLabel("Attach files", { exact: true })
      .setInputFiles({
        buffer: redPng,
        mimeType: "image/png",
        name: "eve-square.png",
      });
    const response = await uploaded;
    expect(response.ok()).toBe(true);
    urls.push(z.object({ url: z.string() }).parse(await response.json()).url);
    await expect(
      page
        .getByTestId("attachments-preview")
        .getByRole("img", { exact: true, name: "eve-square.png" })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { exact: true, name: "Send" })
    ).toBeEnabled();
  };
  try {
    await attach();
    await page
      .getByTestId("attachments-preview")
      .getByLabel("Remove attachment")
      .click();
    await expect(page.getByTestId("attachments-preview")).toHaveCount(0);
    await expect(
      page.getByRole("button", { exact: true, name: "Send" })
    ).toBeDisabled();
    await attach();
    await page
      .getByRole("textbox", { exact: true, name: "Message" })
      .fill("What color is the attached image? Answer with just the color.");
    await expect
      .poll(
        async () =>
          await page
            .getByTestId("attachments-preview")
            .getByRole("img", { exact: true, name: "eve-square.png" })
            .evaluate<boolean, HTMLImageElement>(
              (
                image: Readonly<
                  Pick<
                    HTMLImageElement,
                    "complete" | "naturalHeight" | "naturalWidth"
                  >
                >
              ) =>
                image instanceof HTMLImageElement &&
                image.complete &&
                image.naturalWidth > 0
            )
      )
      .toBe(true);
    await page.mouse.move(0, 0);
    await page
      .getByRole("group", { exact: true, name: "Message composer" })
      .screenshot({
        animations: "disabled",
        path: "tests/eve-results/screenshots/eve-composer-attachment.png",
      });
    await page.getByRole("button", { exact: true, name: "Send" }).click();
    await expect(page).toHaveURL(chatUrl);
    await expect(page.getByText("Ready", { exact: true })).toBeVisible({
      timeout: 90_000,
    });
    await expect(page.locator('[data-role="assistant"]')).toContainText(
      redAnswer
    );
    await attach();
    await page
      .getByRole("textbox", { exact: true, name: "Message" })
      .fill("Describe the attached image in two sentences.");
    const accepted = page.waitForRequest(
      (request: Readonly<Pick<Request, "method" | "url">>) =>
        request.method() === "POST" &&
        request.url().includes("/api/eve/v1/session/")
    );
    await page.getByRole("button", { exact: true, name: "Send" }).click();
    await accepted;
    await expect(
      page.getByRole("textbox", { exact: true, name: "Message" })
    ).toHaveValue("");
    await expect(page.getByTestId("attachments-preview")).toHaveCount(0);
    const chatId = new URL(page.url()).pathname.split("/").at(-1);
    if (chatId === undefined || chatId === null || chatId === "") {
      throw new Error("Missing chat ID.");
    }
    await expect
      .poll(async () => {
        const rows = await getDb()
          .select({ key: eveFileReference.key })
          .from(eveFileReference)
          .innerJoin(
            eveChat,
            eq(eveChat.activeBranchId, eveFileReference.branchId)
          )
          .where(eq(eveChat.id, chatId));
        return rows
          .map((row) => row.key)
          .toSorted(
            (left, right) => Number(left > right) - Number(left < right)
          );
      })
      .toEqual(
        urls
          .slice(1)
          .map((url) => keyFromFileUrl(url))
          .toSorted(
            (left, right) =>
              Number(String(left) > String(right)) -
              Number(String(left) < String(right))
          )
      );
    // Reload after durable acceptance, while the response is still in progress.
    await expect(
      page
        .getByRole("log")
        .getByRole("button", { exact: true, name: "eve-square.png" })
    ).toHaveCount(2, { timeout: 90_000 });
    await page.reload();
    await expect(
      page
        .getByRole("log")
        .getByRole("button", { exact: true, name: "eve-square.png" })
    ).toHaveCount(2, { timeout: 90_000 });
    await expect(page.getByText("Ready", { exact: true })).toBeVisible({
      timeout: 90_000,
    });
    await expect(
      page.getByRole("button", { exact: true, name: "Restore draft" })
    ).toHaveCount(0);
    await expect(
      page.getByRole("textbox", { exact: true, name: "Message" })
    ).toHaveValue("");
  } finally {
    deleteUploadedFiles(urls);
  }
});

test("an uncertain creation retains its attachment summary and immutable request after reload", async ({
  page,
}) => {
  await page.route("https://unpkg.com/react-scan/**", async (route) => {
    await route.abort();
  });
  await page.goto("/api/dev-login");
  await page.request.post("/api/chat-model", {
    data: { model: "google/gemini-2.5-flash-lite" },
  });
  await page.goto("/");
  await page.route("**/api/files/upload", async (route) => {
    await route.fulfill({
      json: { url: "/api/files/abcdefghijklmnopqrstuvwx.png" },
    });
  });
  await page.route(
    "**/api/files/abcdefghijklmnopqrstuvwx.png",
    async (route) => {
      await route.fulfill({ body: redPng, contentType: "image/png" });
    }
  );
  const requests: string[] = [];
  await page.route("**/api/agent-conversations", async (route) => {
    requests.push(route.request().postData() ?? "");
    await route.abort("failed");
  });
  await page
    .getByRole("group", { exact: true, name: "Message composer" })
    .getByLabel("Attach files", { exact: true })
    .setInputFiles({
      buffer: redPng,
      mimeType: "image/png",
      name: "eve-square.png",
    });
  await expect(
    page.getByRole("button", { exact: true, name: "Send" })
  ).toBeEnabled();
  await page.getByRole("button", { exact: true, name: "Send" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "We couldn’t confirm delivery." })
  ).toBeVisible();
  const recovery = page.getByRole("region", { name: "Conversation recovery" });
  await expect(
    recovery.getByRole("button", { name: "eve-square.png", exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Send", exact: true })
  ).toBeDisabled();
  expect(requests).toHaveLength(1);
  expect(JSON.parse(requests[0])).toMatchObject({
    message: [
      {
        type: "file",
        data: "/api/files/abcdefghijklmnopqrstuvwx.png",
        filename: "eve-square.png",
        mediaType: "image/png",
      },
    ],
  });
  await page.reload();
  await expect(
    recovery.getByRole("button", { name: "eve-square.png", exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Send", exact: true })
  ).toBeDisabled();
  await recovery
    .getByRole("button", { exact: true, name: "Try again" })
    .click();
  await expect(
    page.getByRole("alert").filter({ hasText: "We couldn’t confirm delivery." })
  ).toBeVisible();
  expect(requests).toHaveLength(2);
  expect(requests[1]).toBe(requests[0]);
  await recovery.screenshot({
    animations: "disabled",
    path: "tests/eve-results/screenshots/eve-composer-retained.png",
  });
});

test("uploaded attachment has durable authenticated ownership", async ({
  page,
}) => {
  await page.route("https://unpkg.com/react-scan/**", async (route) => {
    await route.abort();
  });
  await page.goto("/api/dev-login");
  const authSessionResponse = await page.request.get("/api/auth/get-session");
  const session = z
    .object({ user: z.object({ id: z.string() }) })
    .parse(await authSessionResponse.json());
  const uploaded = await page.request.post("/api/files/upload", {
    multipart: {
      file: {
        buffer: redPng,
        mimeType: "image/png",
        name: "ownership-fixture.png",
      },
    },
  });
  expect(uploaded.ok(), await uploaded.text()).toBe(true);
  const file = z.object({ url: z.string() }).parse(await uploaded.json());
  const key = keyFromFileUrl(file.url);
  if (key === undefined || key === null || key === "") {
    throw new Error("Upload returned an invalid key.");
  }
  try {
    expect(
      await getDb()
        .select({ ownerId: eveStoredFile.ownerId })
        .from(eveStoredFile)
        .where(eq(eveStoredFile.key, key))
    ).toEqual([{ ownerId: session.user.id }]);
    const downloaded = await page.request.get(file.url);
    expect(downloaded.ok()).toBe(true);
    expect(await downloaded.body()).toEqual(redPng);
    // This test-owned upload becomes a foreign file before any conversation uses it.
    const stranger = crypto.randomUUID();
    await getDb()
      .insert(user)
      .values({
        email: `${stranger}@test.invalid`,
        id: stranger,
        name: "Foreign file fixture",
      });
    try {
      await getDb()
        .update(eveStoredFile)
        .set({ ownerId: stranger })
        .where(eq(eveStoredFile.key, key));
      const operationId = crypto.randomUUID();
      const rejected = await page.request.post("/api/agent-conversations", {
        data: {
          message: [
            {
              type: "file",
              data: file.url,
              mediaType: "image/png",
              filename: "foreign.png",
            },
          ],
          modelId: "google/gemini-2.5-flash-lite",
          operationId,
        },
        headers: { origin: new URL(page.url()).origin },
      });
      expect(rejected.status()).toBe(400);
      expect(await rejected.json()).toMatchObject({ creationRejected: true });
      expect(
        await getDb()
          .select({ id: eveConversation.id })
          .from(eveConversation)
          .where(eq(eveConversation.operationId, operationId))
      ).toEqual([]);
    } finally {
      await getDb()
        .update(eveStoredFile)
        .set({ ownerId: session.user.id })
        .where(eq(eveStoredFile.key, key));
      await getDb().delete(user).where(eq(user.id, stranger));
    }
  } finally {
    deleteUploadedFiles([file.url]);
    await getDb().delete(eveStoredFile).where(eq(eveStoredFile.key, key));
  }
});

test("a fenced orphan URL stops serving bytes before physical removal", async ({
  page,
}) => {
  await page.route("https://unpkg.com/react-scan/**", async (route) => {
    await route.abort();
  });
  await page.goto("/api/dev-login");
  const upload = await page.request.post("/api/files/upload", {
    multipart: {
      file: { buffer: redPng, mimeType: "image/png", name: "orphan-fence.png" },
    },
  });
  expect(upload.ok()).toBe(true);
  const { url } = z.object({ url: z.string() }).parse(await upload.json());
  const key = keyFromFileUrl(url);
  if (key === undefined || key === null || key === "") {
    throw new Error("Missing uploaded key");
  }
  try {
    const fencedFileResponse = await page.request.get(url);
    expect(fencedFileResponse.ok()).toBe(true);
    // Advance eligibility for this single test-owned key, never run a global sweep.
    const fenced = await prepareEveOrphanedFilePurge(
      [key],
      new Date(Date.now() + 1000)
    );
    expect(fenced).toHaveLength(1);
    const denied = await page.request.get(url, { maxRedirects: 0 });
    expect(denied.status()).toBe(404);
    expect(denied.headers().location).toBeUndefined();
    expect(denied.headers()["cache-control"]).toBe("private, no-store");
    await completeEveFilePurge(fenced[0].ownerId, [key]);
    const redirectedFileResponse = await page.request.get(url, {
      maxRedirects: 0,
    });
    expect(redirectedFileResponse.status()).toBe(404);
  } finally {
    deleteUploadedFiles([url]);
    await getDb().delete(eveStoredFile).where(eq(eveStoredFile.key, key));
  }
});
