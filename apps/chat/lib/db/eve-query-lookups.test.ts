import type { project } from "@/chatjs/plugins/projects/database/tables";

import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, expect, expectTypeOf, test, vi } from "vitest";

import type { eveConversation } from "./schema";

const postgres = new PGlite();
vi.mock("./client", () => ({ getDb: () => drizzle(postgres) }));
vi.mock("@/lib/env", () => ({ env: {} }));

const { getEveConversationProject } =
  await import("@/chatjs/plugins/projects/database/project-queries");
const {
  bindAcceptedEveCreation,
  getBoundEveConversationForSession,
  getDeletingEveConversationForSession,
  ownsEveSession,
  readEveSessionMapping,
} = await import("./eve-session-binding");
const {
  getEveConversation,
  getEveChatPageConversation,
  updateEveConversationMetadata,
} = await import("./eve-queries");
const { getEveCreation } = await import("./eve-creation");

const { getEveDeletionState } = await import("./eve-deletion");

const branchId = "00000000-0000-4000-8000-000000000001";
const missingId = "00000000-0000-4000-8000-000000000002";

beforeAll(async () => {
  const directory = new URL("migrations/", import.meta.url);
  const entries = await readdir(directory);
  const filenames = entries.filter((name) => name.endsWith(".sql")).toSorted();
  const migrations = await Promise.all(
    filenames.map(
      async (name) => await readFile(new URL(name, directory), "utf-8")
    )
  );
  await postgres.exec(migrations.join("\n"));
  await postgres.exec(
    `insert into "user" (id,name,email) values ('owner','owner','owner'), ('other','other','other')`
  );
  await postgres.query(
    `insert into "EveChat" (id,"ownerId",title) values ($1,'owner','Research')`,
    [branchId]
  );
  await postgres.query(
    `insert into "EveWorkspace" (id,"ownerId") values ($1,'owner')`,
    [branchId]
  );
  await postgres.query(
    `insert into "EveConversation" ("workspaceId",id,"chatId","ownerId","operationId","firstMessage","sessionId",state) values ($1,$1,$1,'owner',$1,'Research','native','bound')`,
    [branchId]
  );
}, 30_000);

afterAll(async () => {
  await postgres.close();
});

test("session mappings preserve exact identity and tombstones while absent identities stay missing", async () => {
  const mapping = await readEveSessionMapping({
    reservationId: branchId,
  });
  expectTypeOf(mapping).toEqualTypeOf<Pick<
    typeof eveConversation.$inferSelect,
    "creationKind" | "id" | "ownerId" | "sessionId" | "state" | "parentBranchId"
  > | null>();
  expect(mapping).toMatchObject({ id: branchId, state: "bound" });
  expect(await readEveSessionMapping({ sessionId: "native" })).toEqual(mapping);
  expect(await readEveSessionMapping({ reservationId: missingId })).toBeNull();
  expect(await readEveSessionMapping({ sessionId: "unknown" })).toBeNull();
  expect(await ownsEveSession("owner", "native")).toBe(true);
  expect(await ownsEveSession("other", "native")).toBe(false);

  await postgres.exec(
    `update "EveConversation" set state='deleted' where "sessionId"='native'`
  );
  expect(await readEveSessionMapping({ sessionId: "native" })).toMatchObject({
    id: branchId,
    state: "deleted",
  });
  expect(await ownsEveSession("owner", "native")).toBe(false);
  await postgres.exec(
    `update "EveConversation" set state='bound' where "sessionId"='native'`
  );
});

test("a missing creation journal rolls back the session binding and active branch", async () => {
  const id = crypto.randomUUID();
  await postgres.query(
    `insert into "EveChat" (id,"ownerId",title) values ($1,'owner','Pending')`,
    [id]
  );
  await postgres.query(
    `insert into "EveConversation" ("workspaceId",id,"chatId","ownerId","operationId","firstMessage",state)
     values ($1,$2,$2,'owner',$2,'Pending','creating')`,
    [branchId, id]
  );
  await expect(
    bindAcceptedEveCreation("owner", id, "pending-session", "delivery")
  ).rejects.toMatchObject({ code: "binding_conflict" });
  expect(await readEveSessionMapping({ reservationId: id })).toMatchObject({
    state: "creating",
    sessionId: null,
  });
  const chat = await postgres.query(
    `select "activeBranchId" from "EveChat" where id=$1`,
    [id]
  );
  expect(chat.rows).toEqual([{ activeBranchId: null }]);
});

test("deletion lookup returns only an owned deleting session", async () => {
  const absent = await getDeletingEveConversationForSession("owner", "native");
  expectTypeOf(absent).toEqualTypeOf<Pick<
    typeof eveConversation.$inferSelect,
    "id"
  > | null>();
  expect(absent).toBeNull();
  await postgres.exec(
    `update "EveConversation" set state='deleting' where "sessionId"='native'`
  );
  expect(await getDeletingEveConversationForSession("owner", "native")).toEqual(
    {
      id: branchId,
    }
  );
  expect(
    await getDeletingEveConversationForSession("other", "native")
  ).toBeNull();
  expect(
    await getDeletingEveConversationForSession("owner", "unknown")
  ).toBeNull();
  await postgres.exec(
    `update "EveConversation" set state='bound' where "sessionId"='native'`
  );
});

test("creation and metadata lookups preserve no-match results", async () => {
  const missingCreation = await getEveCreation("owner", missingId);
  expectTypeOf(missingCreation).toEqualTypeOf<
    typeof eveConversation.$inferSelect | undefined
  >();
  expect(missingCreation).toBeUndefined();
  expect(await getEveCreation("other", branchId)).toBeUndefined();
  expect(await getEveCreation("owner", branchId)).toMatchObject({
    id: branchId,
    state: "bound",
  });

  const missingUpdate = await updateEveConversationMetadata(
    "owner",
    missingId,
    {
      title: "Missing",
    }
  );
  expectTypeOf(missingUpdate).toEqualTypeOf<
    Pick<typeof eveConversation.$inferSelect, "id"> | undefined
  >();
  expect(missingUpdate).toBeUndefined();
  expect(
    await updateEveConversationMetadata("other", branchId, {
      title: "Unauthorized",
    })
  ).toBeUndefined();
  expect(
    await updateEveConversationMetadata("owner", branchId, {
      title: "Updated",
    })
  ).toEqual({ id: branchId });

  const unassigned = await getEveConversationProject("owner", branchId);
  expectTypeOf(unassigned).toEqualTypeOf<Pick<
    typeof project.$inferSelect,
    "id" | "instructions" | "name" | "icon" | "iconColor"
  > | null>();
  expect(unassigned).toBeNull();
});

test("owner-visible lookup boundaries return null for missing and foreign identities", async () => {
  expect(await getBoundEveConversationForSession("owner", "native")).toEqual({
    id: branchId,
    recoveryEnabled: true,
  });
  expect(await getBoundEveConversationForSession("other", "native")).toBeNull();
  expect(
    await getBoundEveConversationForSession("owner", "missing")
  ).toBeNull();
  expect(await getEveConversation("owner", branchId)).toMatchObject({
    id: branchId,
  });
  expect(await getEveConversation("other", branchId)).toBeNull();
  expect(await getEveConversation("owner", missingId)).toBeNull();
  expect(await getEveChatPageConversation("other", branchId)).toBeNull();
  expect(await getEveChatPageConversation("owner", missingId)).toBeNull();
  expect(await getEveDeletionState("owner", branchId)).toEqual({
    chatId: branchId,
    rootId: branchId,
    state: "bound",
  });
  expect(await getEveDeletionState("other", branchId)).toBeNull();
  expect(await getEveDeletionState("owner", missingId)).toBeNull();
});

vi.mock("@/lib/db/eve-workspace-deletion", () => ({
  checkDeletedWorkspaceMemberships: vi
    .fn<() => Promise<void>>()
    .mockResolvedValue(),
}));

test("Projects assigns atomically and retries never reconsider membership", async () => {
  const { createEveConversation } = await import("./eve-creation");
  const { assignEveConversationProject } =
    await import("@/chatjs/plugins/projects/database/project-queries");
  const first = crypto.randomUUID();
  const moved = crypto.randomUUID();
  await postgres.query(
    `insert into "Project" (id,"userId",name) values ($1,'owner','First'), ($2,'owner','Moved')`,
    [first, moved]
  );
  const operationId = crypto.randomUUID();
  const dispatch = vi.fn(
    async (id: string) => await Promise.resolve({ sessionId: `native-${id}` })
  );
  const create = async (projectId: string) =>
    await createEveConversation(
      "owner",
      operationId,
      "Same message",
      dispatch,
      {
        initialRequest: { operationId, message: "Same message", projectId },
      }
    );
  const binding = await create(first);
  expect(await getEveConversationProject("owner", binding.id)).toMatchObject({
    id: first,
  });
  await assignEveConversationProject("owner", binding.id, moved);
  expect(await create(crypto.randomUUID())).toEqual(binding);
  expect(await getEveConversationProject("owner", binding.id)).toMatchObject({
    id: moved,
  });
  await postgres.query(`delete from "Project" where id = $1`, [moved]);
  expect(await create(first)).toEqual(binding);
  expect(await getEveConversationProject("owner", binding.id)).toBeNull();
  expect(dispatch).toHaveBeenCalledTimes(1);
});

test("an invalid initial assignment rolls back the chat reservation", async () => {
  const { createEveConversation } = await import("./eve-creation");
  const operationId = crypto.randomUUID();
  const dispatch = vi.fn(
    async () => await Promise.resolve({ sessionId: "should-not-dispatch" })
  );
  await expect(
    createEveConversation("owner", operationId, "Missing project", dispatch, {
      initialRequest: { projectId: crypto.randomUUID() },
    })
  ).rejects.toThrow("Project not found");
  expect(await getEveCreation("owner", operationId)).toBeUndefined();
  expect(dispatch).not.toHaveBeenCalled();
});

test("an unresolved retry uses the saved dispatch intent after a project change", async () => {
  const { createEveConversation } = await import("./eve-creation");
  const projectId = crypto.randomUUID();
  await postgres.query(
    `insert into "Project" (id,"userId",name) values ($1,'owner','Pending')`,
    [projectId]
  );
  const operationId = crypto.randomUUID();
  const dispatch = vi.fn(
    async (): Promise<{ sessionId: string }> =>
      await Promise.reject(new Error("connection lost"))
  );
  await expect(
    createEveConversation("owner", operationId, "Pending", dispatch, {
      initialRequest: { operationId, message: "Pending", projectId },
    })
  ).rejects.toThrow("connection lost");
  await postgres.query(`delete from "Project" where id = $1`, [projectId]);
  await expect(
    createEveConversation("owner", operationId, "Pending", dispatch, {
      initialRequest: {
        operationId,
        message: "Pending",
        projectId: crypto.randomUUID(),
      },
    })
  ).rejects.toThrow("outcome is unknown");
  expect(dispatch).toHaveBeenCalledTimes(1);
});

test("the extraction migration retains pending recovery context before dropping initialProjectId", async ({
  onTestFinished,
}) => {
  await postgres.exec("BEGIN");
  onTestFinished(async () => {
    await postgres.exec("ROLLBACK");
  });
  const projectId = crypto.randomUUID();
  await postgres.exec(
    'ALTER TABLE "EveConversation" ADD COLUMN "initialProjectId" uuid'
  );
  await postgres.query(
    `UPDATE "EveConversation" SET state='creating', "initialProjectId"=$1, "initialRequest"=$2 WHERE id=$3`,
    [
      projectId,
      { message: "Original payload", modelId: "original-model" },
      branchId,
    ]
  );
  const migration = await readFile(
    new URL("migrations/0020_organic_black_panther.sql", import.meta.url),
    "utf-8"
  );
  await postgres.exec(migration);
  const recovered = await getEveConversation("owner", branchId);
  expect(recovered?.initialRequest).toEqual({
    message: "Original payload",
    modelId: "original-model",
    projectId,
  });
});

test("comparison retries ignore initial plugin choices but retain message and model checks", async () => {
  const { reserveEveResponseGroup } =
    await import("@/chatjs/plugins/parallel-responses/response-group-queries");
  const input = {
    operationId: crypto.randomUUID(),
    message: "Compare",
    modelIds: ["one", "two"],
    projectId: crypto.randomUUID(),
  };
  const first = await reserveEveResponseGroup("owner", input);
  const retried = await reserveEveResponseGroup("owner", {
    ...input,
    projectId: crypto.randomUUID(),
  });
  expect(retried.id).toBe(first.id);
  await expect(
    reserveEveResponseGroup("owner", { ...input, message: "Different" })
  ).rejects.toThrow("different message");
  await expect(
    reserveEveResponseGroup("owner", { ...input, modelIds: ["two", "one"] })
  ).rejects.toThrow("different message");
});

test("comparison fork retries use the current branch ID and message boundary", async () => {
  const { reserveEveResponseGroup } =
    await import("@/chatjs/plugins/parallel-responses/response-group-queries");
  const { createEveConversation } = await import("./eve-creation");
  const source = await createEveConversation(
    "owner",
    crypto.randomUUID(),
    "Source",
    vi
      .fn<() => Promise<{ sessionId: string }>>()
      .mockResolvedValue({ sessionId: crypto.randomUUID() })
  );
  const input = {
    operationId: crypto.randomUUID(),
    modelIds: ["one", "two"],
    message: "Compare from here",
    fork: { branchId: source.id, beforeMessageId: "message" },
  };
  const group = await reserveEveResponseGroup("owner", input);
  expect(group.inputHash).toBe(
    createHash("sha256").update(JSON.stringify(input)).digest("hex")
  );
  const retried = await reserveEveResponseGroup("owner", input);
  expect(retried.id).toBe(group.id);
  await expect(
    reserveEveResponseGroup("owner", {
      ...input,
      fork: { ...input.fork, beforeMessageId: "different" },
    })
  ).rejects.toThrow("different message");
});

test("reinstalled response groups respect branch tombstones left while the plugin was absent", async () => {
  const { createEveConversation } = await import("./eve-creation");
  const { listEveConversationBranches } = await import("./eve-queries");
  const { recordEveResponseGroupRejection, reserveEveResponseGroup } =
    await import("@/chatjs/plugins/parallel-responses/response-group-queries");
  const input = {
    operationId: crypto.randomUUID(),
    message: "Compare",
    modelIds: ["one", "two"],
  };
  const group = await reserveEveResponseGroup("owner", input);
  const [first, second] = group.candidates;
  const dispatch = vi
    .fn<() => Promise<{ sessionId: string }>>()
    .mockResolvedValue({ sessionId: crypto.randomUUID() });
  const branch = await createEveConversation(
    "owner",
    first.operationId,
    input.message,
    dispatch
  );
  const family = await listEveConversationBranches("owner", branch.id);
  expect(family).toMatchObject({
    chatId: group.id,
    promptGroups: [
      {
        id: group.id,
        operationIds: [first.operationId],
        details: { kind: "parallel-responses", candidates: group.candidates },
      },
    ],
    branches: [
      {
        id: branch.id,
      },
    ],
  });
  // A previously uninstalled adapter did not receive this deletion.
  await postgres.query(
    `UPDATE "EveConversation" SET state='deleted' WHERE id=$1`,
    [branch.id]
  );
  const { chat } = await import("@/integrations/chat/server");
  expect(await chat.branchGroups("owner", [first.operationId])).toEqual([]);
  await expect(
    recordEveResponseGroupRejection("owner", group.id, second.operationId)
  ).rejects.toThrow("unavailable");
  await expect(reserveEveResponseGroup("owner", input)).rejects.toThrow(
    "deleted"
  );
  await expect(
    createEveConversation("owner", second.operationId, input.message, dispatch)
  ).rejects.toThrow("deleted");
});

test("plugin history filtering preserves ownership and supplies project navigation", async () => {
  const { createEveConversation } = await import("./eve-creation");
  const { listEveConversations } = await import("./eve-queries");
  const projectId = crypto.randomUUID();
  await postgres.query(
    `INSERT INTO "Project" (id,"userId",name) VALUES ($1,'owner','History')`,
    [projectId]
  );
  const chat = await createEveConversation(
    "owner",
    crypto.randomUUID(),
    "History membership",
    async (id) => await Promise.resolve({ sessionId: `native-${id}` }),
    { initialRequest: { projectId } }
  );
  const reservation = await getEveConversation("owner", chat.id);
  if (!reservation) {
    throw new Error("Expected a reserved conversation");
  }
  const { chatId } = reservation;
  const { listConversationHistory } = await import("./conversation-history");
  const scoped = await listConversationHistory("owner", projectId);
  expect(scoped.items).toEqual([
    expect.objectContaining({
      id: chatId,
      branchId: chat.id,
      state: "bound",
      href: `/project/${projectId}/chat/${chatId}`,
      parentHref: `/project/${projectId}`,
    }),
  ]);
  const sidebar = await listConversationHistory("owner");
  expect(sidebar.items.some((item) => item.id === chatId)).toBe(false);
  const all = await listEveConversations("owner", {
    surface: "all",
    search: "",
  });
  expect(all.items.some((item) => item.id === chatId)).toBe(true);
  const forbidden = await listConversationHistory("other", projectId);
  expect(forbidden.items).toEqual([]);
});

test("owned chat mutations resolve legacy IDs and exclude other owners or unavailable sessions", async () => {
  const { updateOwnedChat } = await import("./update-owned-chat");
  const { createEveConversation } = await import("./eve-creation");
  const bound = await createEveConversation(
    "owner",
    crypto.randomUUID(),
    "Mutation coordination",
    async (id) => await Promise.resolve({ sessionId: `native-${id}` })
  );
  const reservation = await getEveConversation("owner", bound.id);
  if (!reservation) {
    throw new Error("Expected a reserved conversation");
  }
  const mutate = vi
    .fn<Parameters<typeof updateOwnedChat>[1]>()
    .mockResolvedValue({ changed: true });
  expect(
    await updateOwnedChat({ ownerId: "other", chatId: bound.id }, mutate)
  ).toBeNull();
  expect(
    await updateOwnedChat(
      { ownerId: "owner", chatId: crypto.randomUUID() },
      mutate
    )
  ).toBeNull();
  expect(mutate).not.toHaveBeenCalled();
  await postgres.query(
    `UPDATE "EveChat" SET "updatedAt"='2000-01-01' WHERE id=$1`,
    [reservation.chatId]
  );
  expect(
    await updateOwnedChat({ ownerId: "owner", chatId: bound.id }, mutate)
  ).toEqual({ changed: true });
  expect(mutate).toHaveBeenCalledWith(
    expect.objectContaining({ chatId: reservation.chatId })
  );
  const updated = await postgres.query<{ touched: boolean }>(
    `SELECT "updatedAt" > '2000-01-01'::timestamp AS touched FROM "EveChat" WHERE id=$1`,
    [reservation.chatId]
  );
  expect(updated.rows).toEqual([{ touched: true }]);
  mutate.mockClear();
  await postgres.query(
    `UPDATE "EveConversation" SET state='deleting' WHERE id=$1`,
    [bound.id]
  );
  expect(
    await updateOwnedChat(
      { ownerId: "owner", chatId: reservation.chatId },
      mutate
    )
  ).toBeNull();
  expect(mutate).not.toHaveBeenCalled();
});

test("a failed plugin mutation rolls back its writes and the core timestamp", async () => {
  const { updateOwnedChat } = await import("./update-owned-chat");
  const { createEveConversation } = await import("./eve-creation");
  const { eveChatProject } =
    await import("@/chatjs/plugins/projects/database/tables");
  const bound = await createEveConversation(
    "owner",
    crypto.randomUUID(),
    "Rollback",
    async (id) => await Promise.resolve({ sessionId: `native-${id}` })
  );
  const reservation = await getEveConversation("owner", bound.id);
  if (!reservation) {
    throw new Error("Expected a reserved conversation");
  }
  const projectId = crypto.randomUUID();
  await postgres.query(
    `INSERT INTO "Project" (id,"userId",name) VALUES ($1,'owner','Rollback')`,
    [projectId]
  );
  await postgres.query(
    `UPDATE "EveChat" SET "updatedAt"='2000-01-01' WHERE id=$1`,
    [reservation.chatId]
  );
  await expect(
    updateOwnedChat(
      { ownerId: "owner", chatId: reservation.chatId },
      async ({ tx, chatId }) => {
        await tx
          .insert(eveChatProject)
          .values({ chatId, ownerId: "owner", projectId });
        throw new Error("Plugin write failed");
      }
    )
  ).rejects.toThrow("Plugin write failed");
  expect(await getEveConversationProject("owner", bound.id)).toBeNull();
  const unchanged = await postgres.query<{ original: boolean }>(
    `SELECT "updatedAt" = '2000-01-01'::timestamp AS original FROM "EveChat" WHERE id=$1`,
    [reservation.chatId]
  );
  expect(unchanged.rows).toEqual([{ original: true }]);
});
