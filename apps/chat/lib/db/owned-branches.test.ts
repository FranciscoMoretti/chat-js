import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";

const postgres = new PGlite();
vi.mock("./client", () => ({ getDb: () => drizzle(postgres) }));
vi.mock("@/lib/env", () => ({ env: {} }));
const session = vi.fn();
vi.mock("@/lib/auth", () => ({ getAppSession: session }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { eveFileReference, eveStoredFile } = await import("./schema");
const { withOwnedBranch } = await import("./owned-branches");
const snapshot = vi.fn();
vi.mock("../eve/conversation-snapshot", () => ({
  readConversationSnapshot: snapshot,
}));
const { backfillGallery } =
  await import("@/chatjs/plugins/image-gallery/backfill");
const { listImages, saveImages } =
  await import("@/chatjs/plugins/image-gallery/queries");
const { setImageFavorite } =
  await import("@/chatjs/plugins/image-gallery/favorite-actions");
const { imageGalleryEntry } =
  await import("@/chatjs/plugins/image-gallery/database/tables");
const chatId = "00000000-0000-4000-8000-000000000001";
const branchId = "00000000-0000-4000-8000-000000000002";
const binding = { ownerId: "owner", branchId, sessionId: "branch" };
const image = {
  id: "icon",
  name: "Icon",
  source: { kind: "svg", markup: "<svg></svg>" },
} as const;
const filter = { order: "newest", format: "all", favorites: false } as const;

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
    INSERT INTO "EveChat" (id,"ownerId",title) VALUES ('${chatId}','owner','Test');
    INSERT INTO "EveWorkspace" (id,"ownerId") VALUES ('${chatId}','owner');
    INSERT INTO "EveConversation" ("workspaceId",id,"chatId","ownerId","operationId","firstMessage","sessionId",state,visibility)
    VALUES ('${chatId}','${branchId}','${chatId}','owner','${branchId}','Test','branch','bound','public');
  `);
}, 30_000);
beforeEach(async () => {
  snapshot.mockReset();
  await postgres.exec(`
    DELETE FROM "ImageGalleryEntry";
    DELETE FROM "EveFileReference";
    DELETE FROM "EveStoredFile";
    UPDATE "EveChat" SET "activeBranchId"=NULL;
    DELETE FROM "EveConversation" WHERE "sessionId"='active';
    UPDATE "EveConversation" SET state='bound';
  `);
});
afterAll(async () => {
  await postgres.close();
});

test("the transaction resolves the exact branch and rolls back plugin writes on failure", async () => {
  await expect(
    withOwnedBranch(
      { ownerId: "owner", sessionId: "branch", lock: "update" },
      async ({ tx, referencedFileKeys, ...identity }) => {
        expect(identity).toEqual({ chatId, branchId, sessionId: "branch" });
        await tx
          .insert(eveStoredFile)
          .values({ key: "draft", ownerId: "owner" });
        await tx
          .insert(eveFileReference)
          .values({ branchId, key: "draft", ownerId: "owner" });
        expect(await referencedFileKeys([])).toEqual(new Set());
        expect(await referencedFileKeys(["draft", "missing", "draft"])).toEqual(
          new Set(["draft"])
        );
        await tx.insert(imageGalleryEntry).values({
          branchId,
          callId: "failed",
          artifactId: image.id,
          name: image.name,
          source: image.source,
        });
        throw new Error("abort");
      }
    )
  ).rejects.toThrow("abort");
  expect(await listImages("owner", filter)).toMatchObject({ items: [] });
});

test("recovery checks the binding, keeps favorites and pages by receipt date even after replay", async () => {
  const at = "2022-05-18T12:00:00Z";
  const older = Array.from({ length: 25 }, (_, i) => ({
    ...image,
    name: `Recovered ${i}`,
    id: String(i),
  }));
  const key = "a".repeat(24);
  const missing = {
    id: "missing",
    name: "missing",
    source: { kind: "file", key, mediaType: "image/png" },
  };
  const output = {
    kind: "chatjs.tool-result",
    version: 1,
    status: "success",
    output: { imageArtifacts: [...older, missing] },
  };
  const data = { callId: "old", output };
  const meta = { at };
  snapshot.mockResolvedValue({
    events: [
      { type: "call.progress", data, meta },
      { type: "call.settled", data, meta },
      {
        type: "call.settled",
        data: { callId: "failed", output: { ...output, status: "error" } },
        meta,
      },
      { type: "call.settled", data: { callId: "invalid", output: {} }, meta },
    ],
  });
  await backfillGallery("other", branchId, "branch");
  await backfillGallery("owner", branchId, "stale");
  expect(snapshot).not.toHaveBeenCalled();
  await saveImages({ ...binding, sessionId: "stale" }, "wrong", [image]);
  await saveImages(binding, "new", [image]);
  const recover = async () => {
    await backfillGallery("owner", branchId, "branch");
  };
  snapshot.mockRejectedValueOnce(new Error("offline"));
  await expect(recover()).rejects.toThrow("offline");
  await recover();
  const first = await listImages("owner", filter);
  expect(first.items).toHaveLength(24);
  expect(first.items[0]?.name).toBe("Icon");
  const [, recovered] = first.items;
  expect(recovered.name).toBe("Recovered 24");
  expect(new Date(recovered.createdAt).toISOString()).toBe(
    new Date(at).toISOString()
  );
  session.mockResolvedValue({ user: { id: "owner" } });
  await setImageFavorite(recovered.id, true);
  await recover();
  const favorites = await listImages("owner", { ...filter, favorites: true });
  expect(favorites.items).toMatchObject([{ id: recovered.id }]);
  const oldest = await listImages("owner", { ...filter, order: "oldest" });
  const end = await listImages("owner", {
    ...filter,
    order: "oldest",
    cursor: oldest.next,
  });
  expect(end.items.map((row) => row.name)).toEqual(["Recovered 24", "Icon"]);
  await postgres.query('DELETE FROM "ImageGalleryEntry" WHERE id=$1', [
    first.items.at(-1)?.id,
  ]);
  const last = await listImages("owner", { ...filter, cursor: first.next });
  expect(last.items.map((row) => row.name)).toEqual([
    "Recovered 1",
    "Recovered 0",
  ]);
  expect(await listImages("other", filter)).toMatchObject({ items: [] });
});

test("public visibility grants no gallery access and deletion fences reads, saves and favorites", async () => {
  const active = crypto.randomUUID();
  await postgres.query(
    `insert into "EveConversation" ("workspaceId",id,"chatId","ownerId","operationId","firstMessage","sessionId",state)
    values ($1,$2,$1,'owner',$2,'Another branch','active','bound')`,
    [chatId, active]
  );
  await postgres.exec(`
    INSERT INTO "EveStoredFile" (key, "ownerId") VALUES ('photo','owner'), ('sibling','owner');
    INSERT INTO "EveFileReference" ("branchId",key,"ownerId")
    VALUES ('${branchId}','photo','owner'), ('${active}','sibling','owner');
  `);
  await saveImages({ ...binding, ownerId: "other" }, "foreign", [image]);
  await saveImages(binding, "published", [
    image,
    ...["photo", "sibling", "missing"].map((key) => ({
      id: key,
      name: key,
      source: { kind: "file", key, mediaType: "image/png" } as const,
    })),
  ]);
  // Selecting another branch must not move the image or duplicate its gallery entry.
  await postgres.query(`update "EveChat" set "activeBranchId"=$1 where id=$2`, [
    active,
    chatId,
  ]);
  const { items } = await listImages("owner", filter);
  expect(items).toEqual([
    expect.objectContaining({ branchId, chatId, name: "photo" }),
    expect.objectContaining({
      branchId,
      chatId,
      name: image.name,
      chatTitle: "Test",
    }),
  ]);
  expect(await listImages("other", filter)).toMatchObject({ items: [] });
  const [{ id }] = items;
  session.mockResolvedValue({ user: { id: "other" } });
  await setImageFavorite(id, true);
  expect(
    await listImages("owner", { ...filter, favorites: true })
  ).toMatchObject({ items: [] });
  session.mockResolvedValue({ user: { id: "owner" } });
  await setImageFavorite(id, true);
  await postgres.query(
    `update "EveConversation" set state='deleting' where id=$1`,
    [branchId]
  );
  await setImageFavorite(id, false);
  await saveImages(binding, "late", [image]);
  expect(await listImages("owner", filter)).toMatchObject({ items: [] });
  const { rows } = await postgres.query(
    'SELECT favorite FROM "ImageGalleryEntry" ORDER BY id DESC'
  );
  expect(rows).toEqual([{ favorite: true }, { favorite: false }]);
});

test("cold hydration authorizes the exact binding and falls back on worker failure or deletion", async () => {
  const { loadChatBootstrap } = await import("../conversations/chat-bootstrap");
  const request = {
    ownerId: "owner",
    chatId,
    routeId: chatId,
    branch: branchId,
  };
  const prefix = {
    session: { sessionId: "branch", streamIndex: 17 },
    events: [],
  };
  expect(
    await loadChatBootstrap({ ...request, ownerId: "someone-else" })
  ).toBeNull();
  expect(snapshot).not.toHaveBeenCalled();
  snapshot.mockResolvedValueOnce(prefix);
  expect(await loadChatBootstrap(request)).toMatchObject({
    branchId,
    snapshot: prefix,
  });
  snapshot.mockResolvedValueOnce({
    ...prefix,
    session: { sessionId: "mismatched", streamIndex: 17 },
  });
  expect(await loadChatBootstrap(request)).toBeNull();
  snapshot.mockRejectedValueOnce(new Error("offline"));
  expect(await loadChatBootstrap(request)).toBeNull();
  snapshot.mockImplementationOnce(async () => {
    await postgres.query(
      `UPDATE "EveConversation" SET state='deleted' WHERE id=$1`,
      [branchId]
    );
    return prefix;
  });
  expect(await loadChatBootstrap(request)).toBeNull();
});
