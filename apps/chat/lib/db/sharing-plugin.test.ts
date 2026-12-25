import type { ChatServerIntegration } from "@/chatjs/core/chat/contracts";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

const postgres = new PGlite();
vi.mock("./client", () => ({ getDb: () => drizzle(postgres) }));
vi.mock("@/lib/env", () => ({ env: {} }));
const installed = vi.hoisted(() => {
  const plugins: ChatServerIntegration[] = [];
  return { plugins };
});
vi.mock("@/chatjs/generated/installed-chat", () => ({
  installedChat: installed.plugins,
}));
const { getBranchVisibility, setBranchVisibility, getPublicBranch } =
  await import("./branch-visibility");
const { default: sharingChat } =
  await import("@/chatjs/plugins/sharing/conversation/lifecycle");
const { canReadEveFile } = await import("./eve-file-access");
const chat = "00000000-0000-4000-8000-000000000001";
const conversation = "00000000-0000-4000-8000-000000000002";
beforeAll(async () => {
  const directory = new URL("migrations/", import.meta.url);
  const entries = await readdir(directory);
  const files = entries.filter((name) => name.endsWith(".sql")).toSorted();
  const migrations = await Promise.all(
    files.map(async (name) => await readFile(new URL(name, directory), "utf-8"))
  );
  await postgres.exec(migrations.join("\n"));
  await postgres.exec(`
    INSERT INTO "user" (id,name,email) VALUES ('owner','owner','owner');
    INSERT INTO "EveChat" (id,"ownerId",title) VALUES ('${chat}','owner','Fallback');
    INSERT INTO "EveWorkspace" (id,"ownerId") VALUES ('${chat}','owner');
    INSERT INTO "EveConversation" ("workspaceId",id,"chatId","ownerId","operationId","firstMessage","sessionId",state)
    VALUES ('${chat}','${conversation}','${chat}','owner','${conversation}','Fallback','session','bound');
  `);
  await postgres.exec(`
    INSERT INTO "EveStoredFile" (key,"ownerId") VALUES ('file','owner');
    INSERT INTO "EveFileReference" (key,"ownerId","branchId") VALUES ('file','owner','${conversation}');
  `);
}, 30_000);
afterAll(async () => {
  await postgres.close();
});

test("public access requires Sharing, exact conversation ownership, and a live public flag", async () => {
  expect(
    await setBranchVisibility("other", conversation, "public")
  ).toBeUndefined();
  expect(await getBranchVisibility("other", conversation)).toBeUndefined();
  expect(await setBranchVisibility("owner", chat, "public")).toBeUndefined();
  expect(await setBranchVisibility("owner", conversation, "public")).toEqual({
    id: conversation,
  });
  expect(await canReadEveFile("file")).toEqual({
    allowed: false,
    managed: true,
  });
  expect(await canReadEveFile("file", "owner")).toEqual({
    allowed: true,
    managed: true,
  });
  installed.plugins.push(sharingChat);
  expect(
    await getPublicBranch(conversation, sharingChat.publicReadFilter())
  ).toMatchObject({
    id: conversation,
  });
  expect(await canReadEveFile("file")).toEqual({
    allowed: true,
    managed: true,
  });
  await setBranchVisibility("owner", conversation, "private");
  expect(
    await getPublicBranch(conversation, sharingChat.publicReadFilter())
  ).toBeUndefined();
  expect(await canReadEveFile("file")).toEqual({
    allowed: false,
    managed: true,
  });
  await setBranchVisibility("owner", conversation, "public");
  await postgres.exec(
    `UPDATE "EveConversation" SET state='deleting' WHERE id='${conversation}'`
  );
  expect(
    await setBranchVisibility("owner", conversation, "public")
  ).toBeUndefined();
  expect(
    await getPublicBranch(conversation, sharingChat.publicReadFilter())
  ).toBeUndefined();
  expect(await canReadEveFile("file")).toEqual({
    allowed: false,
    managed: true,
  });
});
