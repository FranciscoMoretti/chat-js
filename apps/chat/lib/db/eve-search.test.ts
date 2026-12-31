import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

import { z } from "zod";

import { PGlite } from "@electric-sql/pglite";
import type { SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";

const DATABASE_SETUP_TIMEOUT_MS = 30_000;
const postgres = new PGlite();
const mocks = vi.hoisted(() => ({
  end: vi.fn<() => Promise<void>>().mockResolvedValue(),
  execute:
    vi.fn<(query: ReadonlyNativeSurface<SQL>) => Promise<readonly unknown[]>>(),
}));
vi.mock(
  "./client",
  (): {
    getDb: () => {
      $client: { end: typeof mocks.end };
      execute: (
        query: ReadonlyNativeSurface<SQL>
      ) => Promise<readonly unknown[]>;
      select: ReturnType<typeof drizzle>["select"];
      transaction: ReturnType<typeof drizzle>["transaction"];
    };
  } => {
    const database = drizzle(postgres);
    mocks.execute.mockImplementation(async (query) => {
      const result = await database.execute(query);
      return result.rows;
    });
    return {
      getDb: () => ({
        $client: { end: mocks.end },
        execute: mocks.execute,
        select: database.select.bind(database),
        transaction: database.transaction.bind(database),
      }),
    };
  }
);
vi.mock("../eve/readiness", () => ({ assertAgentConfigured: vi.fn() }));
vi.mock("@/lib/env", () => ({ env: {} }));

const { eveEventSearchText } =
  await import("@/chatjs/plugins/search/search-text");
const { indexEveSearchText, searchEveConversations } =
  await import("@/chatjs/plugins/search/search-queries");
const { scanBoundConversations, runConversationBackfill } =
  await import("@/chatjs/shared/chat/conversation-maintenance");
const { completeEveConversationDeletion } = await import("./eve-deletion");
const chat = "00000000-0000-4000-8000-000000000001";
const branch = "00000000-0000-4000-8000-000000000002";
const titleChat = "00000000-0000-4000-8000-000000000003";
const titleBranch = "00000000-0000-4000-8000-000000000004";
const otherChat = "00000000-0000-4000-8000-000000000005";
const otherBranch = "00000000-0000-4000-8000-000000000006";

beforeAll(async () => {
  const journal = z
    .object({ entries: z.array(z.object({ tag: z.string() })) })
    .parse(
      JSON.parse(
        await readFile(
          new URL("migrations/meta/_journal.json", import.meta.url),
          "utf-8"
        )
      )
    );
  const migrations = await Promise.all(
    journal.entries.map(
      async ({ tag }) =>
        await readFile(
          new URL(`migrations/${tag}.sql`, import.meta.url),
          "utf-8"
        )
    )
  );
  for (const migration of migrations) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- Apply ordered schema/history migrations and create each chat before its conversation foreign-key row; preview repair depends on the exact retained migration journal.
    await postgres.exec(migration);
  }
}, DATABASE_SETUP_TIMEOUT_MS);
beforeEach(async () => {
  await postgres.exec(
    `delete from "EveFileReference";
     delete from "EveStoredFile";
     delete from "EveSearchText";
     delete from "EveConversation";
     delete from "EveWorkspace";
     delete from "EveChat";
     delete from "user";
     insert into "user" (id, name, email) values ('alice', 'Alice', 'alice@example.test'), ('bob', 'Bob', 'bob@example.test')`
  );
  await postgres.query(
    `insert into "EveChat" (id, "ownerId", title) values ($1, 'alice', 'Weekend notes'), ($2, 'alice', 'Saffron cooking'), ($3, 'bob', 'Private saffron')`,
    [chat, titleChat, otherChat]
  );
  await postgres.exec(
    'insert into "EveWorkspace" (id,"ownerId") select id,"ownerId" from "EveChat" on conflict do nothing'
  );
  await postgres.query(
    `insert into "EveConversation" ("workspaceId", id, "chatId", "ownerId", "firstMessage", "operationId", "sessionId", state) values ($2, $1::uuid, $2, 'alice', '', $1::uuid, $1::text, 'bound'), ($4, $3::uuid, $4, 'alice', '', $3::uuid, $3::text, 'bound'), ($6, $5::uuid, $6, 'bob', '', $5::uuid, $5::text, 'bound')`,
    [branch, chat, titleBranch, titleChat, otherBranch, otherChat]
  );
  await indexEveSearchText(
    { ownerId: "alice", branchId: branch, sessionId: branch },
    [
      { key: "user", text: "Try saffron in the rice." },
      {
        key: "assistant",
        text: "Toast the saffron gently before adding broth.",
      },
    ]
  );
  await indexEveSearchText(
    { ownerId: "bob", branchId: otherBranch, sessionId: otherBranch },
    [{ key: "secret", text: "saffron private recipe" }]
  );
});

it("maintenance pages across owners and skips unbound rows without duplicates", async ({
  onTestFinished,
}) => {
  // Vitest can finish a timed-out test before its async body unwinds.
  onTestFinished(async () => {
    await postgres.exec(
      `delete from "EveConversation" where "sessionId" like 'scan-%'`
    );
  });
  await postgres.query(
    `insert into "EveConversation" ("workspaceId",id,"chatId","ownerId","firstMessage","operationId","sessionId",state)
    select $1, gen_random_uuid(), $1,'alice','',gen_random_uuid(),'scan-' || i,case when i=51 then 'deleting' else 'bound' end from generate_series(1,51) i`,
    [chat]
  );
  const rows = await Array.fromAsync(scanBoundConversations());
  const ids = rows.map((row) => row.branchId);
  expect(ids).toHaveLength(53);
  expect(ids).toEqual([...new Set(ids)].toSorted());
  expect(rows).toContainEqual({
    branchId: otherBranch,
    ownerId: "bob",
    sessionId: otherBranch,
  });
  expect(rows.some((row) => row.sessionId === "scan-51")).toBe(false);
});

it("a failed branch leaves the command retryable and continues through other accounts before shutdown", async () => {
  const index = vi
    .fn<() => Promise<void>>()
    .mockResolvedValue()
    .mockRejectedValueOnce(new Error("private message"));
  const previous = process.exitCode;
  const warn = vi.spyOn(console, "error").mockImplementation(() => {});
  const progress = vi.spyOn(console, "info").mockImplementation(() => {});
  try {
    await runConversationBackfill("Fixture", index);
    expect(index).toHaveBeenCalledTimes(3);
    expect(index).toHaveBeenCalledWith("bob", otherBranch, otherBranch);
    expect(mocks.end).toHaveBeenCalledTimes(1);
    expect(process.exitCode).toBe(1);
    expect(warn).toHaveBeenCalledWith(
      `Fixture backfill failed for conversation ${branch}. Rerun to retry.`
    );
    expect(progress).toHaveBeenCalledWith(
      "Fixture backfill: 2 indexed, 1 failed."
    );
  } finally {
    process.exitCode = previous;
    warn.mockRestore();
    progress.mockRestore();
  }
});

afterAll(async () => {
  await postgres.close();
});

it("rejects malformed database rows before returning search results or cursors", async () => {
  mocks.execute.mockResolvedValueOnce([
    {
      branchId: branch,
      excerpt: "Try saffron in the rice.",
      highlightQuery: "'saffron'",
      highlightWords: {},
      id: chat,
      rank: "invalid",
      title: "Weekend notes",
      updatedAt: "2026-10-13T00:00:00.000000Z",
    },
  ]);
  await expect(
    searchEveConversations("alice", { search: "saffron" })
  ).rejects.toThrow("rank");
});

it("finds message-only matches, boosts titles, highlights excerpts and deduplicates chats", async () => {
  await indexEveSearchText(
    { ownerId: "alice", branchId: branch, sessionId: branch },
    [{ key: "user", text: "Try saffron in the rice." }]
  );
  const result = await searchEveConversations("alice", { search: "saffron" });
  expect(result.items.map((item) => item.id)).toEqual([titleChat, chat]);
  expect(result.items[1]).toMatchObject({ branchId: branch });
  expect(result.items[1].excerpt).toContain("⟦saffron⟧");
  const count = await postgres.query<{ count: number }>(
    `select count(*)::int as count from "EveSearchText" where "branchId" = $1`,
    [branch]
  );
  expect(count.rows[0].count).toBe(2);
});

it("drops a stale session batch even when the owner and branch still match", async () => {
  await indexEveSearchText(
    { ownerId: "alice", branchId: branch, sessionId: "replaced" },
    [{ key: "old-session", text: "stalesessionword" }]
  );
  const result = await searchEveConversations("alice", {
    search: "stalesessionword",
  });
  expect(result.items).toEqual([]);
});

it("rejects cross-owner indexing and handles punctuation-only searches", async () => {
  await indexEveSearchText(
    { ownerId: "bob", branchId: branch, sessionId: branch },
    [{ key: "attack", text: "leakword" }]
  );
  const denied = await searchEveConversations("alice", { search: "leakword" });
  expect(denied.items).toEqual([]);
  const punctuation = await searchEveConversations("alice", { search: "!!!" });
  expect(punctuation.items).toEqual([]);
});
it.each([
  ["saff", [titleChat, chat]],
  ["SAFF", [titleChat, chat]],
  ["saffron coo", [titleChat]],
  ["saff cook", []],
  ["affron", []],
  ['"saff"', []],
  ['"saffron coo"', []],
  ['"saff', []],
  ["saffron -coo", [titleChat, chat]],
  ["saffron -cooking", [chat]],
  ["unknown OR coo", [titleChat]],
  ["saffron ri", [chat]],
  ["!!!", []],
  ["' | & :*", []],
])(
  "matches the last positive unquoted word as a prefix: %s",
  async (search: string, ids: readonly string[]) => {
    const result = await searchEveConversations("alice", { search });
    expect(result.items.map((item) => item.id)).toEqual(ids);
    if (search === "saffron ri") {
      expect(result.items[0].excerpt).toContain("⟦ri⟧ce");
    }
  }
);

it("routes title matches to the active bound branch and falls back when it retires", async () => {
  const active = crypto.randomUUID();
  await postgres.query(
    `insert into "EveConversation" ("workspaceId",id,"chatId","ownerId","firstMessage","operationId","sessionId",state)
      values ($1,$2,$1,'alice','',$2,'active','bound')`,
    [titleChat, active]
  );
  try {
    await postgres.query(
      `update "EveChat" set "activeBranchId"=$1 where id=$2`,
      [active, titleChat]
    );
    const result = await searchEveConversations("alice", { search: "cooking" });
    expect(result.items).toMatchObject([{ id: titleChat, branchId: active }]);
    await postgres.query(
      `update "EveConversation" set state='deleting' where id=$1`,
      [active]
    );
    const fallback = await searchEveConversations("alice", {
      search: "cooking",
    });
    expect(fallback.items).toMatchObject([
      { id: titleChat, branchId: titleBranch },
    ]);
    await postgres.query(
      `update "EveConversation" set state='deleting' where id=$1`,
      [titleBranch]
    );
    const hidden = await searchEveConversations("alice", { search: "cooking" });
    expect(hidden.items).toEqual([]);
  } finally {
    await postgres.query(
      `update "EveChat" set "activeBranchId"=null where id=$1`,
      [titleChat]
    );
    await postgres.query(
      `update "EveConversation" set state='bound' where id=$1`,
      [titleBranch]
    );
    await postgres.query(`delete from "EveConversation" where id=$1`, [active]);
  }
});

const matchingBranch = "00000000-0000-4000-8000-000000000007";
const seedTitleMatch = async () => {
  await postgres.query(
    `insert into "EveConversation" ("workspaceId", id, "chatId", "ownerId", "firstMessage", "operationId", "sessionId", state)
     values ($2, $1::uuid, $2, 'alice', '', $1::uuid, $1::text, 'bound')`,
    [matchingBranch, titleChat]
  );
  await indexEveSearchText(
    { ownerId: "alice", branchId: matchingBranch, sessionId: matchingBranch },
    [{ key: "matching", text: "Saffron cooking with rice." }]
  );
};

it("keeps the title boost while selecting the branch and excerpt with matching text", async () => {
  await seedTitleMatch();
  const result = await searchEveConversations("alice", { search: "saff" });
  expect(result.items[0]).toMatchObject({
    branchId: matchingBranch,
    id: titleChat,
  });
  expect(result.items[0].rank).toBeGreaterThan(2);
  expect(result.items[0].excerpt).toContain("⟦Saff⟧ron");
});

it.each([
  ["SAFF", "⟦Saff⟧ron"],
  ["saffron OR saff", "⟦Saffron⟧"],
  ['"saffron cooking"', "⟦Saffron⟧ ⟦cooking⟧"],
  ["saffron -rice", "⟦saffron⟧"],
])(
  "preserves full matches and query syntax when highlighting %s",
  async (search, excerpt) => {
    await seedTitleMatch();
    const result = await searchEveConversations("alice", { search });
    expect(result.items.some((item) => item.excerpt.includes(excerpt))).toBe(
      true
    );
  }
);

it("shows an assistant-only Hello match even when the title also matches", async () => {
  await postgres.query(
    `update "EveChat" set title = 'Friendly Hello Chat' where id = $1`,
    [titleChat]
  );
  await indexEveSearchText(
    { ownerId: "alice", branchId: titleBranch, sessionId: titleBranch },
    eveEventSearchText({
      data: {
        partId: "hello-assistant",
        runId: "run",
        kind: "text",
        phase: "reply",
        value: "Hello! How can I help you today?",
      },
      type: "content.completed",
    })
  );
  const result = await searchEveConversations("alice", { search: "hello" });
  expect(result.items).toHaveLength(1);
  expect(result.items[0]).toMatchObject({
    branchId: titleBranch,
    id: titleChat,
  });
  expect(result.items[0].excerpt).toContain("⟦Hello⟧");
  await postgres.query(
    `update "EveChat" set title = 'Saffron cooking' where id = $1`,
    [titleChat]
  );
});

it.each([
  ['-"bar baz" ba', "bar ba baz baalone", "⟦ba⟧r ⟦ba⟧ ⟦ba⟧z ⟦ba⟧alone"],
  ["istan", "İstanbul", "⟦İstan⟧bul"],
])(
  "uses positive operands and database case mapping for %s",
  async (search, text, excerpt) => {
    await indexEveSearchText(
      { ownerId: "alice", branchId: branch, sessionId: branch },
      [{ key: `highlight:${search}`, text }]
    );
    const result = await searchEveConversations("alice", { search });
    expect(result.items.find((item) => item.id === chat)?.excerpt).toContain(
      excerpt
    );
  }
);

it("continues past tied ranks and timestamps without skipping when an earlier result disappears", async () => {
  await postgres.exec(`
    insert into "user" (id, name, email) values ('pager', 'Pager', 'pager@example.test');
    insert into "EveChat" (id, "ownerId", title, "updatedAt")
      select md5(i::text)::uuid, 'pager', 'Pagination test', '2026-09-25 10:00:00.123456'::timestamp
      from generate_series(1, 25) i;
    insert into "EveWorkspace" (id,"ownerId") select id,"ownerId" from "EveChat" on conflict do nothing;
    insert into "EveConversation" ("workspaceId", id, "chatId", "ownerId", "firstMessage", "operationId", "sessionId", state)
      select id, id, id, 'pager', '', id, id::text, 'bound' from "EveChat" where "ownerId" = 'pager';
  `);
  const first = await searchEveConversations("pager", { search: "pagin" });
  expect(first.items).toHaveLength(20);
  expect(first.nextCursor?.updatedAt).toBe("2026-09-25T10:00:00.123456Z");
  await postgres.query(
    `update "EveConversation" set state = 'deleting' where "chatId" = $1`,
    [first.items[0].id]
  );
  const second = await searchEveConversations("pager", {
    cursor: first.nextCursor,
    search: "pagin",
  });
  expect(second.items).toHaveLength(5);
  expect(second.nextCursor).toBeNull();
  expect(
    new Set([...first.items, ...second.items].map((item) => item.id)).size
  ).toBe(25);
});

it("finds a maximum-length quoted phrase crossing a chunk boundary", async () => {
  const phrase = `start ${"word ".repeat(48)}endingz`;
  expect(phrase.length + 2).toBe(255);
  const text = "pad ".repeat(1999) + phrase;
  // Simulate the shorter chunks written by the initial preview, then backfill.
  await indexEveSearchText(
    { ownerId: "alice", branchId: branch, sessionId: branch },
    [{ key: "boundary", text: text.slice(0, 8200) }]
  );
  const before = await searchEveConversations("alice", {
    search: `"${phrase}"`,
  });
  expect(before.items).toEqual([]);
  await indexEveSearchText(
    { ownerId: "alice", branchId: branch, sessionId: branch },
    [{ key: "boundary", text }]
  );
  const result = await searchEveConversations("alice", {
    search: `"${phrase}"`,
  });
  expect(result.items.map((item) => item.id)).toEqual([chat]);
});

it("hides deleting chats and permanently erases text without allowing a late backfill", async () => {
  await postgres.query(
    `update "EveConversation" set state = 'deleting' where id = $1`,
    [branch]
  );
  const visible = await searchEveConversations("alice", { search: "saffron" });
  expect(visible.items.map((item) => item.id)).toEqual([titleChat]);
  await completeEveConversationDeletion("alice", chat);
  await indexEveSearchText(
    { ownerId: "alice", branchId: branch, sessionId: branch },
    [{ key: "late", text: "saffron" }]
  );
  const count = await postgres.query<{ count: number }>(
    `select count(*)::int as count from "EveSearchText" where "branchId" = $1`,
    [branch]
  );
  expect(count.rows[0].count).toBe(0);
});

it("plugin cleanup removes one branch's index and preserves surviving branches", async () => {
  const familyId = crypto.randomUUID();
  const deletedId = crypto.randomUUID();
  const survivingId = crypto.randomUUID();
  await postgres.query(
    `insert into "EveChat" (id, "ownerId", title) values ($1, 'alice', 'Branch cleanup')`,
    [familyId]
  );
  await postgres.query(
    `insert into "EveWorkspace" (id, "ownerId") values ($1, 'alice')`,
    [familyId]
  );
  for (const id of [deletedId, survivingId]) {
    // oxlint-disable-next-line no-await-in-loop -- Seed each branch before its index write under the foreign key.
    await postgres.query(
      `insert into "EveConversation" ("workspaceId", id, "chatId", "ownerId", "firstMessage", "operationId", "sessionId", state) values ($1, $2::uuid, $1, 'alice', '', $2::uuid, $2::text, 'bound')`,
      [familyId, id]
    );
    // oxlint-disable-next-line no-await-in-loop -- Seed each branch's rebuildable projection sequentially.
    await indexEveSearchText(
      { ownerId: "alice", branchId: id, sessionId: id },
      [{ key: "same-event", text: "branchcleanupword" }]
    );
  }
  await postgres.query(
    `update "EveConversation" set state='deleting' where id=$1`,
    [deletedId]
  );
  await completeEveConversationDeletion("alice", deletedId);
  await indexEveSearchText(
    { ownerId: "alice", branchId: deletedId, sessionId: deletedId },
    [{ key: "late-event", text: "branchcleanupword" }]
  );
  const rows = await postgres.query(
    `select "branchId" from "EveSearchText" where "branchId" in ($1,$2)`,
    [deletedId, survivingId]
  );
  expect(rows.rows).toEqual([{ branchId: survivingId }]);
  const results = await searchEveConversations("alice", {
    search: "branchcleanupword",
  });
  expect(results.items.map(({ id, branchId }) => ({ id, branchId }))).toEqual([
    { id: familyId, branchId: survivingId },
  ]);
});

it("blocks deletion for retained file references only within the requested family", async () => {
  const deletingChat = crypto.randomUUID();
  const deletingConversation = crypto.randomUUID();
  const unrelatedChat = crypto.randomUUID();
  const unrelatedConversation = crypto.randomUUID();
  await postgres.query(
    `insert into "EveChat" (id, "ownerId", title) values ($1, 'alice', 'Delete me'), ($2, 'alice', 'Keep me')`,
    [deletingChat, unrelatedChat]
  );
  await postgres.exec(
    'insert into "EveWorkspace" (id,"ownerId") select id,"ownerId" from "EveChat" on conflict do nothing'
  );
  await postgres.query(
    `insert into "EveConversation" ("workspaceId", id, "chatId", "ownerId", "firstMessage", "operationId", state) values ($2, $1, $2, 'alice', 'Delete me', $1, 'deleting'), ($4, $3, $4, 'alice', 'Keep me', $3, 'bound')`,
    [deletingConversation, deletingChat, unrelatedConversation, unrelatedChat]
  );
  const deletingKey = crypto.randomUUID();
  const unrelatedKey = crypto.randomUUID();
  await postgres.query(
    `insert into "EveStoredFile" (key, "ownerId") values ($1, 'alice'), ($2, 'alice')`,
    [deletingKey, unrelatedKey]
  );
  await postgres.query(
    `insert into "EveFileReference" ("branchId", key, "ownerId") values ($1, $2, 'alice'), ($3, $4, 'alice')`,
    [deletingConversation, deletingKey, unrelatedConversation, unrelatedKey]
  );
  await expect(
    completeEveConversationDeletion("alice", deletingChat)
  ).rejects.toThrow("Application content cleanup is incomplete.");
  const pending = await postgres.query<{ state: string }>(
    `select state from "EveConversation" where id = $1`,
    [deletingConversation]
  );
  expect(pending.rows[0].state).toBe("deleting");
  await postgres.query(`delete from "EveFileReference" where "branchId" = $1`, [
    deletingConversation,
  ]);
  await completeEveConversationDeletion("alice", deletingChat);
  const finalized = await postgres.query<{
    state: string;
    firstMessage: string;
  }>(`select state, "firstMessage" from "EveConversation" where id = $1`, [
    deletingConversation,
  ]);
  expect(finalized.rows[0]).toEqual({ firstMessage: "", state: "deleted" });
  const unrelated = await postgres.query<{ key: string }>(
    `select key from "EveFileReference" where "branchId" = $1`,
    [unrelatedConversation]
  );
  expect(unrelated.rows).toEqual([{ key: unrelatedKey }]);
});

const repairPreviewSearchHistory = async (
  preview: Readonly<Pick<PGlite, "exec" | "query">>
): Promise<void> => {
  await preview.exec(`
      create schema drizzle;
      create table drizzle.__drizzle_migrations (hash text not null, created_at bigint not null);
      create table "EveSearchText" (text text);
      create table "EveChat" (title text);
      insert into "EveChat" values ('Retained conversation');
    `);
  const [baseline, nextMigration] = await Promise.all([
    readFile(new URL("migrations/0000_eve_baseline.sql", import.meta.url)),
    readFile(
      new URL("migrations/0001_brainy_the_stranger.sql", import.meta.url)
    ),
  ]);
  await preview.query(
    "insert into drizzle.__drizzle_migrations values ($1, $2), ($3, $4)",
    [
      createHash("sha256").update(baseline).digest("hex"),
      1_789_411_557_764,
      createHash("sha256").update(nextMigration).digest("hex"),
      1_789_979_176_755,
    ]
  );
  const repair = await readFile(
    new URL("../../scripts/repair-search-preview.sql", import.meta.url),
    "utf-8"
  );
  await preview.query(
    "insert into drizzle.__drizzle_migrations values ($1, $2)",
    ["unrecognized", 1_790_327_870_855]
  );
  await expect(preview.exec(repair)).rejects.toThrow("Not the known");
  await preview.exec("rollback");
  const rejectedHistory = await preview.query(
    "select * from drizzle.__drizzle_migrations"
  );
  expect(rejectedHistory.rows).toHaveLength(3);
  const retainedTable = await preview.query(
    "select to_regclass('public.\"EveSearchText\"') as table_name"
  );
  expect(retainedTable.rows[0]).toMatchObject({
    table_name: '"EveSearchText"',
  });
  await preview.query(
    "update drizzle.__drizzle_migrations set hash = $1 where created_at = $2",
    [
      "7e6be9466a37bdfe7d71ed3ccfbae93c26e50b31f80314b49a2ad298c6f6ab60",
      1_790_327_870_855,
    ]
  );
  await preview.exec(repair);
  const repairedHistory = await preview.query(
    "select * from drizzle.__drizzle_migrations"
  );
  expect(repairedHistory.rows).toHaveLength(2);
  const retainedChats = await preview.query('select * from "EveChat"');
  expect(retainedChats.rows).toEqual([{ title: "Retained conversation" }]);
  const removedTable = await preview.query(
    "select to_regclass('public.\"EveSearchText\"') as table_name"
  );
  expect(removedTable.rows[0]).toMatchObject({ table_name: null });
};

describe("preview search history", (): void => {
  const preview = new PGlite();

  // WASM database startup belongs to fixture setup; keep the repair assertions
  // under Vitest's normal test timeout, just like the other database cases.
  beforeAll(async (): Promise<void> => {
    await preview.waitReady;
  }, DATABASE_SETUP_TIMEOUT_MS);
  afterAll(async (): Promise<void> => {
    await preview.close();
  });
  it("repairs only the known unpublished preview history and preserves conversation data", async (): Promise<void> => {
    await repairPreviewSearchHistory(preview);
  });
});

vi.mock("@/lib/db/eve-workspace-deletion", () => ({
  checkDeletedWorkspaceMemberships: vi
    .fn<() => Promise<void>>()
    .mockResolvedValue(),
}));
