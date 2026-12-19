import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

const postgres = new PGlite();
vi.mock("./client", () => ({ db: drizzle(postgres) }));
vi.mock("@/lib/env", () => ({ env: {} }));
const session = vi.fn();
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: session } } }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { eveFileReference, eveStoredFile } = await import("./schema");
const { withOwnedBranch } = await import("./owned-branches");
const { listImages, saveImages } =
  await import("@/chatjs/plugins/image-gallery/queries");
const { setImageFavorite } =
  await import("@/chatjs/plugins/image-gallery/favorite-actions");
const { imageGalleryEntry } =
  await import("@/chatjs/plugins/image-gallery/image-gallery-schema");
const chatId = "00000000-0000-4000-8000-000000000001";
const branchId = "00000000-0000-4000-8000-000000000002";
const image = {
  id: "icon",
  name: "Icon",
  source: { kind: "svg", markup: "<svg/>" },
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
  await saveImages("other", branchId, "foreign", [image]);
  await saveImages("owner", branchId, "published", [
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
  await saveImages("owner", branchId, "late", [image]);
  expect(await listImages("owner", filter)).toMatchObject({ items: [] });
  const { rows } = await postgres.query(
    'SELECT favorite FROM "ImageGalleryEntry" ORDER BY id DESC'
  );
  expect(rows).toEqual([{ favorite: true }, { favorite: false }]);
});
