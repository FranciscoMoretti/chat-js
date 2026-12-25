import {
  eveDispatch,
  eveConversation,
  eveFileReference,
  eveStoredFile,
  user,
} from "../lib/db/schema";
import { createEveTestSession } from "./eve-native-session.fixture";

import { eq, inArray, sql } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, expect, test, vi } from "vitest";

import { getDb } from "../lib/db/client";
import {
  completeEveConversationDeletion,
  beginEveConversationDeletion,
} from "../lib/db/eve-deletion";
import {
  completeEveFilePurge,
  prepareEveFamilyFilePurge,
  releaseEveFamilyFileReferences,
} from "../lib/db/eve-file-purge";
import { canReadEveFile } from "../lib/db/eve-file-access";
import {
  referenceEveFiles,
  registerEveStoredFile,
  reserveEveGeneratedFile,
  reserveEveUpload,
  withEveConversationFile,
  writeEveUpload,
} from "../lib/db/eve-files";
import { prepareEveOrphanedFilePurge } from "../lib/db/eve-orphaned-files";
import { createEveConversation } from "../lib/db/eve-creation";
import { env } from "../lib/env";
import { cleanupRetiredEveWorkspaces } from "../lib/db/eve-workspace-deletion";
import { readCompletedEveCopyTranscript } from "../lib/eve/completed-copy-source";
import { eveCopyResources } from "../lib/eve/copy-transcript";
import { reconcileEveWorkspaceTurn } from "../lib/eve/reconcile-workspace-turn";
import { insertEveConversationFixtures } from "./eve-conversation-fixture";

if (!["localhost", "127.0.0.1"].includes(new URL(env.DATABASE_URL).hostname)) {
  throw new Error("File ownership acceptance requires local Postgres.");
}
const owner = crypto.randomUUID();
const stranger = crypto.randomUUID();
await getDb()
  .insert(user)
  .values(
    [owner, stranger].map((id) => ({
      email: `${id}@test.invalid`,
      id,
      name: "File ownership fixture",
    }))
  );
afterAll(async () => {
  await getDb()
    .delete(eveDispatch)
    .where(inArray(eveDispatch.ownerId, [owner, stranger]));
  await getDb()
    .delete(eveFileReference)
    .where(inArray(eveFileReference.ownerId, [owner, stranger]));
  await getDb()
    .delete(eveConversation)
    .where(inArray(eveConversation.ownerId, [owner, stranger]));
  await getDb()
    .delete(eveStoredFile)
    .where(inArray(eveStoredFile.ownerId, [owner, stranger]));
  await getDb()
    .delete(user)
    .where(inArray(user.id, [owner, stranger]));
});
test("server-created file ownership is retryable but cannot be reassigned", async () => {
  const key = `${crypto.randomUUID().replaceAll("-", "").slice(0, 24)}.png`;
  await registerEveStoredFile(owner, key);
  await registerEveStoredFile(owner, key);
  await expect(registerEveStoredFile(stranger, key)).rejects.toThrow(
    "cannot be reassigned"
  );
  expect(
    await getDb()
      .select({ ownerId: eveStoredFile.ownerId })
      .from(eveStoredFile)
      .where(eq(eveStoredFile.key, key))
  ).toEqual([{ ownerId: owner }]);
});

test("registration rejects URLs and invalid storage keys", async () => {
  await Promise.all(
    ["../file", "https://example.com/file.png", "", "a".repeat(25)].map(
      async (key) => {
        await expect(registerEveStoredFile(owner, key)).rejects.toThrow(
          "Invalid file ownership"
        );
      }
    )
  );
});

test("references reject foreign files and become immutable behind the deletion fence", async () => {
  const id = crypto.randomUUID();
  await insertEveConversationFixtures({
    firstMessage: "fixture",
    id,
    operationId: crypto.randomUUID(),
    ownerId: owner,
    state: "bound",
  });
  const key = crypto.randomUUID().replaceAll("-", "").slice(0, 24);
  const foreignKey = crypto.randomUUID().replaceAll("-", "").slice(0, 24);
  await registerEveStoredFile(owner, key);
  await registerEveStoredFile(stranger, foreignKey);
  await expect(referenceEveFiles(owner, id, [key, foreignKey])).rejects.toThrow(
    "not owned"
  );
  expect(
    await getDb()
      .select()
      .from(eveFileReference)
      .where(eq(eveFileReference.branchId, id))
  ).toEqual([]);
  await referenceEveFiles(owner, id, [key, key]);
  await referenceEveFiles(owner, id, [key]);
  expect(
    await getDb()
      .select()
      .from(eveFileReference)
      .where(eq(eveFileReference.branchId, id))
  ).toHaveLength(1);
  await getDb()
    .update(eveConversation)
    .set({ state: "deleting" })
    .where(eq(eveConversation.id, id));
  await expect(referenceEveFiles(owner, id, [key])).rejects.toThrow(
    "unavailable"
  );
});

test("fork reservation retains only transcript file references before dispatch", async () => {
  const root = await createEveConversation(
    owner,
    crypto.randomUUID(),
    "source",
    createEveTestSession
  );
  const key = crypto.randomUUID().replaceAll("-", "").slice(0, 24);
  const unrelated = crypto.randomUUID().replaceAll("-", "").slice(0, 24);
  await registerEveStoredFile(owner, key);
  await registerEveStoredFile(owner, unrelated);
  await referenceEveFiles(owner, root.id, [key, unrelated]);
  const seed = {
    messages: [
      {
        role: "user" as const,
        parts: [
          {
            type: "file" as const,
            data: `https://chatjs.test/api/files/${key}`,
            mediaType: "text/csv",
            filename: "budget.csv",
          },
        ],
      },
    ],
  };
  vi.mocked(readCompletedEveCopyTranscript).mockResolvedValueOnce({
    seed,
    resources: eveCopyResources(seed),
  });
  let dispatched = false;
  const fork = await createEveConversation(
    owner,
    crypto.randomUUID(),
    "fork",
    async (id) => {
      expect(
        await getDb()
          .select({ key: eveFileReference.key })
          .from(eveFileReference)
          .where(eq(eveFileReference.branchId, id))
      ).toEqual([{ key }]);
      dispatched = true;
      return { sessionId: crypto.randomUUID() };
    },
    { fork: { branchId: root.id } }
  );
  expect(dispatched).toBe(true);
  expect(
    await getDb()
      .select({ key: eveFileReference.key })
      .from(eveFileReference)
      .where(eq(eveFileReference.branchId, fork.id))
  ).toEqual([{ key }]);
});

test("attachment creation commits references before dispatch with a single application connection", async () => {
  const key = crypto.randomUUID().replaceAll("-", "").slice(0, 24);
  await registerEveStoredFile(owner, key);
  // The worker uses its own connection; the application's pool may have only one.
  const worker = postgres(env.DATABASE_URL, { max: 1 });
  try {
    const binding = await createEveConversation(
      owner,
      crypto.randomUUID(),
      "attached",
      async (id) => {
        const references = await worker<
          { key: string }[]
        >`select key from "EveFileReference" where "branchId" = ${id}`;
        expect(
          references.map((row: Readonly<{ key: string }>) => row.key)
        ).toEqual([key]);
        return { sessionId: crypto.randomUUID() };
      },
      { fileKeys: [key], initialContentHash: "attachment-fixture" }
    );
    expect(binding.sessionId).toBeTruthy();
  } finally {
    await worker.end();
  }
});

test("conversation file access rejects another conversation and another owner before touching storage", async () => {
  const first = await createEveConversation(
    owner,
    crypto.randomUUID(),
    "first",
    createEveTestSession
  );
  const second = await createEveConversation(
    owner,
    crypto.randomUUID(),
    "second",
    createEveTestSession
  );
  const key = crypto.randomUUID().replaceAll("-", "").slice(0, 24);
  await reserveEveGeneratedFile(owner, first.id, key);
  const access = vi.fn(async () => await Promise.resolve("bytes"));
  await expect(
    withEveConversationFile(owner, second.id, key, access)
  ).rejects.toThrow("unavailable");
  await expect(
    withEveConversationFile(stranger, first.id, key, access)
  ).rejects.toThrow("unavailable");
  expect(access).not.toHaveBeenCalled();
  await expect(
    withEveConversationFile(owner, first.id, key, access)
  ).resolves.toBe("bytes");
});

test("generated file reservations survive storage failure and cannot write after deletion begins", async () => {
  const conversation = await createEveConversation(
    owner,
    crypto.randomUUID(),
    "generated",
    createEveTestSession
  );
  const key = crypto.randomUUID().replaceAll("-", "").slice(0, 24);
  await reserveEveGeneratedFile(owner, conversation.id, key);
  await expect(
    withEveConversationFile(
      owner,
      conversation.id,
      key,
      vi
        .fn<() => Promise<void>>()
        .mockRejectedValue(new Error("storage failed"))
    )
  ).rejects.toThrow("storage failed");
  expect(
    await getDb()
      .select({ key: eveFileReference.key })
      .from(eveFileReference)
      .where(eq(eveFileReference.branchId, conversation.id))
  ).toEqual([{ key }]);
  await beginEveConversationDeletion(owner, conversation.id);
  const write = vi.fn<() => Promise<void>>().mockResolvedValue();
  await expect(
    withEveConversationFile(owner, conversation.id, key, write)
  ).rejects.toThrow("unavailable");
  expect(write).not.toHaveBeenCalled();
  await expect(
    reserveEveGeneratedFile(owner, conversation.id, "abcdefghijklmnopqrstuvwx")
  ).rejects.toThrow("unavailable");
});

test("deletion waits for an admitted generated-file write before fencing the family", async () => {
  const conversation = await createEveConversation(
    owner,
    crypto.randomUUID(),
    "writing",
    createEveTestSession
  );
  const key = crypto.randomUUID().replaceAll("-", "").slice(0, 24);
  await reserveEveGeneratedFile(owner, conversation.id, key);
  const entered: PromiseWithResolvers<void> = Promise.withResolvers();
  const release: PromiseWithResolvers<void> = Promise.withResolvers();
  const writing = withEveConversationFile(
    owner,
    conversation.id,
    key,
    async () => {
      entered.resolve();
      await release.promise;
      return "stored";
    }
  );
  await entered.promise;
  const deletion = beginEveConversationDeletion(owner, conversation.id);
  try {
    await expect
      .poll(async () => {
        const [row] = await getDb().execute<{ blocked: boolean }>(
          sql`select exists(select 1 from pg_locks where locktype = 'advisory' and not granted and classid::bigint = ((hashtextextended(${`eve-family:${owner}`}, 0) >> 32) & 4294967295) and objid::bigint = (hashtextextended(${`eve-family:${owner}`}, 0) & 4294967295)) as blocked`
        );
        return row.blocked;
      })
      .toBe(true);
  } finally {
    release.resolve();
    await writing;
    await deletion;
  }
  const [saved] = await getDb()
    .select({ state: eveConversation.state })
    .from(eveConversation)
    .where(eq(eveConversation.id, conversation.id));
  expect(saved.state).toBe("deleting");
});

test("file purge preserves outside references and keeps durable progress across retries", async () => {
  const target = await createEveConversation(
    owner,
    crypto.randomUUID(),
    "purge",
    createEveTestSession
  );
  const survivor = await createEveConversation(
    owner,
    crypto.randomUUID(),
    "survivor",
    createEveTestSession
  );
  const [targetRow] = await getDb()
    .select({ chatId: eveConversation.chatId })
    .from(eveConversation)
    .where(eq(eveConversation.id, target.id));
  const exclusive = crypto.randomUUID().replaceAll("-", "").slice(0, 24);
  const shared = crypto.randomUUID().replaceAll("-", "").slice(0, 24);
  await registerEveStoredFile(owner, exclusive);
  await registerEveStoredFile(owner, shared);
  await referenceEveFiles(owner, target.id, [exclusive, shared]);
  await referenceEveFiles(owner, survivor.id, [shared]);
  await expect(
    prepareEveFamilyFilePurge(owner, targetRow.chatId)
  ).rejects.toThrow("pending deletion");
  await beginEveConversationDeletion(owner, target.id);
  expect(await prepareEveFamilyFilePurge(owner, targetRow.chatId)).toEqual([
    exclusive,
  ]);
  expect(await prepareEveFamilyFilePurge(owner, targetRow.chatId)).toEqual([
    exclusive,
  ]);
  await expect(
    referenceEveFiles(owner, survivor.id, [exclusive])
  ).rejects.toThrow("not owned");
  await completeEveFilePurge(owner, [exclusive]);
  expect(await prepareEveFamilyFilePurge(owner, targetRow.chatId)).toEqual([]);
  await expect(registerEveStoredFile(owner, exclusive)).rejects.toThrow(
    "cannot be reassigned"
  );
  await referenceEveFiles(owner, survivor.id, [shared]);
  const [preserved] = await getDb()
    .select({ state: eveStoredFile.state })
    .from(eveStoredFile)
    .where(eq(eveStoredFile.key, shared));
  expect(preserved.state).toBe("active");
});

test("concurrent family cleanup cannot abandon a shared file", async () => {
  const first = await createEveConversation(
    owner,
    crypto.randomUUID(),
    "first",
    createEveTestSession
  );
  const second = await createEveConversation(
    owner,
    crypto.randomUUID(),
    "second",
    createEveTestSession
  );
  const [firstRow] = await getDb()
    .select({ chatId: eveConversation.chatId })
    .from(eveConversation)
    .where(eq(eveConversation.id, first.id));
  const [secondRow] = await getDb()
    .select({ chatId: eveConversation.chatId })
    .from(eveConversation)
    .where(eq(eveConversation.id, second.id));
  const key = crypto.randomUUID().replaceAll("-", "").slice(0, 24);
  await registerEveStoredFile(owner, key);
  await referenceEveFiles(owner, first.id, [key]);
  await referenceEveFiles(owner, second.id, [key]);
  await expect(
    releaseEveFamilyFileReferences(owner, firstRow.chatId)
  ).rejects.toThrow("pending deletion");
  await beginEveConversationDeletion(owner, first.id);
  await beginEveConversationDeletion(owner, second.id);
  expect(await prepareEveFamilyFilePurge(owner, firstRow.chatId)).toEqual([]);
  expect(await prepareEveFamilyFilePurge(owner, secondRow.chatId)).toEqual([]);
  const outcomes = await Promise.allSettled([
    releaseEveFamilyFileReferences(owner, firstRow.chatId),
    releaseEveFamilyFileReferences(owner, secondRow.chatId),
  ]);
  expect(
    outcomes.filter(
      (result: { readonly status: "rejected" | "fulfilled" }) =>
        result.status === "fulfilled"
    )
  ).toHaveLength(1);
  expect(
    outcomes.filter(
      (result: { readonly status: "rejected" | "fulfilled" }) =>
        result.status === "rejected"
    )
  ).toHaveLength(1);
  const references = await getDb()
    .select()
    .from(eveFileReference)
    .where(eq(eveFileReference.key, key));
  expect(references).toHaveLength(1);
  const remaining =
    references[0].branchId === first.id ? firstRow.chatId : secondRow.chatId;
  await expect(
    releaseEveFamilyFileReferences(stranger, remaining)
  ).rejects.toThrow("pending deletion");
  expect(await prepareEveFamilyFilePurge(owner, remaining)).toEqual([key]);
  await expect(
    releaseEveFamilyFileReferences(owner, remaining)
  ).rejects.toThrow("cleanup is incomplete");
  await completeEveFilePurge(owner, [key]);
  await expect(
    completeEveConversationDeletion(owner, remaining)
  ).rejects.toThrow("Workspace cleanup is incomplete");
  await reconcileEveWorkspaceTurn(owner, references[0].branchId);
  await cleanupRetiredEveWorkspaces(owner, remaining);
  await expect(
    completeEveConversationDeletion(owner, remaining)
  ).rejects.toThrow("content cleanup is incomplete");
  await releaseEveFamilyFileReferences(owner, remaining);
  await releaseEveFamilyFileReferences(owner, remaining);
  expect(
    await getDb()
      .select()
      .from(eveFileReference)
      .where(eq(eveFileReference.key, key))
  ).toEqual([]);
});

test("upload reservations are durable and reject existing identities even for the same owner", async () => {
  const key = `${crypto.randomUUID().replaceAll("-", "").slice(0, 24)}.png`;
  await reserveEveUpload(owner, key);
  await expect(reserveEveUpload(owner, key)).rejects.toThrow();
  await expect(reserveEveUpload(stranger, key)).rejects.toThrow();
  expect(
    await getDb()
      .select({ ownerId: eveStoredFile.ownerId, state: eveStoredFile.state })
      .from(eveStoredFile)
      .where(eq(eveStoredFile.key, key))
  ).toEqual([{ ownerId: owner, state: "active" }]);
  await expect(reserveEveUpload(owner, "../file")).rejects.toThrow(
    "Invalid upload ownership"
  );
  await expect(reserveEveUpload("", key)).rejects.toThrow(
    "Invalid upload ownership"
  );
});

test("orphan cleanup retains references and young uploads and retries reappearing tombstones", async () => {
  const keys = Array.from({ length: 5 }, () =>
    crypto.randomUUID().replaceAll("-", "").slice(0, 24)
  );
  const [orphan, referenced, young, legacy, foreign] = keys;
  await Promise.all([
    reserveEveUpload(owner, orphan),
    reserveEveUpload(owner, referenced),
    reserveEveUpload(owner, young),
    reserveEveUpload(stranger, foreign),
  ]);
  await getDb()
    .update(eveStoredFile)
    .set({ createdAt: new Date("2025-01-01") })
    .where(inArray(eveStoredFile.key, [orphan, referenced, foreign]));
  const conversation = await createEveConversation(
    owner,
    crypto.randomUUID(),
    "retained reference",
    createEveTestSession
  );
  await referenceEveFiles(owner, conversation.id, [referenced]);
  const cutoff = new Date("2026-01-01");
  const fenced = await prepareEveOrphanedFilePurge(keys, cutoff);
  expect(
    fenced
      .map((file: Readonly<{ key: string; ownerId: string }>) => file.key)
      .toSorted()
  ).toEqual([orphan, foreign].toSorted());
  expect(
    fenced.find(
      (file: Readonly<{ key: string; ownerId: string }>) => file.key === foreign
    )?.ownerId
  ).toBe(stranger);
  expect(
    fenced.some(
      (file: Readonly<{ key: string; ownerId: string }>) => file.key === legacy
    )
  ).toBe(false);
  await expect(
    referenceEveFiles(owner, conversation.id, [orphan])
  ).rejects.toThrow("not owned");
  const write = vi.fn<() => Promise<void>>().mockResolvedValue();
  await expect(writeEveUpload(owner, orphan, write)).rejects.toThrow(
    "unavailable"
  );
  expect(write).not.toHaveBeenCalled();
  expect(await canReadEveFile(orphan, owner)).toEqual({
    allowed: false,
    managed: true,
  });
  expect(await canReadEveFile(referenced, owner)).toEqual({
    allowed: true,
    managed: true,
  });
  expect(await canReadEveFile(legacy, owner)).toEqual({
    allowed: true,
    managed: false,
  });
  await completeEveFilePurge(owner, [orphan]);
  // A provider inventory discovers the same object after a delayed completion.
  expect(await prepareEveOrphanedFilePurge([orphan], cutoff)).toEqual([
    { key: orphan, ownerId: owner },
  ]);
});

test("orphan cleanup waits for an admitted upload before committing its fence", async () => {
  const key = crypto.randomUUID().replaceAll("-", "").slice(0, 24);
  await reserveEveUpload(owner, key);
  await getDb()
    .update(eveStoredFile)
    .set({ createdAt: new Date("2025-01-01") })
    .where(eq(eveStoredFile.key, key));
  const entered: PromiseWithResolvers<void> = Promise.withResolvers();
  const release: PromiseWithResolvers<void> = Promise.withResolvers();
  const writing = writeEveUpload(owner, key, async () => {
    entered.resolve();
    await release.promise;
    return "stored";
  });
  await entered.promise;
  const cleanup = prepareEveOrphanedFilePurge([key], new Date("2026-01-01"));
  try {
    await expect
      .poll(async () => {
        const [row] = await getDb().execute<{ blocked: boolean }>(
          sql`select exists(select 1 from pg_locks where locktype = 'advisory' and not granted and classid::bigint = ((hashtextextended(${`eve-family:${owner}`}, 0) >> 32) & 4294967295) and objid::bigint = (hashtextextended(${`eve-family:${owner}`}, 0) & 4294967295)) as blocked`
        );
        return row.blocked;
      })
      .toBe(true);
  } finally {
    release.resolve();
    await writing;
    await cleanup;
  }
  const [file] = await getDb()
    .select()
    .from(eveStoredFile)
    .where(eq(eveStoredFile.key, key));
  expect(file.state).toBe("deleting");
});

test("file downloads follow ownership and current share visibility", async () => {
  const id = crypto.randomUUID();
  const key = crypto.randomUUID().replaceAll("-", "").slice(0, 24);
  await insertEveConversationFixtures({
    firstMessage: "private file",
    id,
    operationId: crypto.randomUUID(),
    ownerId: owner,
    state: "bound",
  });
  await registerEveStoredFile(owner, key);
  await referenceEveFiles(owner, id, [key]);
  expect(await canReadEveFile(key, owner)).toEqual({
    allowed: true,
    managed: true,
  });
  expect(await canReadEveFile(key, stranger)).toEqual({
    allowed: false,
    managed: true,
  });
  expect(await canReadEveFile(key)).toEqual({ allowed: false, managed: true });
  await getDb()
    .update(eveConversation)
    .set({ visibility: "public" })
    .where(eq(eveConversation.id, id));
  expect(await canReadEveFile(key)).toEqual({ allowed: true, managed: true });
  await getDb()
    .update(eveConversation)
    .set({ visibility: "private" })
    .where(eq(eveConversation.id, id));
  expect(await canReadEveFile(key)).toEqual({ allowed: false, managed: true });
  await getDb()
    .update(eveStoredFile)
    .set({ state: "deleting" })
    .where(eq(eveStoredFile.key, key));
  expect(await canReadEveFile(key, owner)).toEqual({
    allowed: false,
    managed: true,
  });
  expect(await canReadEveFile("legacy-file")).toEqual({
    allowed: true,
    managed: false,
  });
});
