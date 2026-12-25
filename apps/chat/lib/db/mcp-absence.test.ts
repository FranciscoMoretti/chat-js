import { readFile, readdir } from "node:fs/promises";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

import {
  mcpConnector,
  mcpOAuthSession,
} from "@/chatjs/plugins/mcp/database/tables";

const postgres = new PGlite();
const database = drizzle(postgres);
vi.mock("./client", () => ({ getDb: () => database }));
vi.mock("@/chatjs/plugins/mcp/validate-env", () => ({
  readMcpEncryptionKey: () => Buffer.alloc(32, 1).toString("base64"),
}));
const {
  consumePendingOAuthSession,
  getMcpConnectorById,
  getMcpConnectorByNameId,
  getSessionByState,
} = await import("../../chatjs/plugins/mcp/database/mcp-queries");

const claim = async (state: string, userId = "owner") =>
  await consumePendingOAuthSession({ state, userId, cancel: false });

const cancel = async (state: string, userId = "owner") =>
  await consumePendingOAuthSession({ state, userId, cancel: true });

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
    `insert into "user" (id,name,email) values ('owner','owner','owner')`
  );
}, 30_000);

afterAll(async () => {
  await postgres.close();
});

test("connector lookups distinguish absent rows from owner and global records", async () => {
  const [connector] = await database
    .insert(mcpConnector)
    .values({
      name: "Owned",
      nameId: "owned",
      url: "https://mcp.example.test",
      userId: "owner",
    })
    .returning();
  expect(await getMcpConnectorById({ id: crypto.randomUUID() })).toBeNull();
  expect(await getMcpConnectorById({ id: connector.id })).toEqual(connector);
  expect(
    await getMcpConnectorByNameId({ nameId: "owned", userId: "other" })
  ).toBeNull();
  expect(
    await getMcpConnectorByNameId({ nameId: "owned", userId: "owner" })
  ).toEqual(connector);
  expect(
    await getMcpConnectorByNameId({ nameId: "owned", userId: null })
  ).toBeNull();
});

test("pending OAuth consumption returns null on replay and preserves a token winner", async () => {
  const [connector] = await database
    .insert(mcpConnector)
    .values({
      name: "OAuth",
      nameId: "oauth",
      url: "https://mcp.example.test",
      userId: "owner",
    })
    .returning();
  await database.insert(mcpOAuthSession).values([
    {
      mcpConnectorId: connector.id,
      serverUrl: connector.url,
      state: "pending",
    },
    {
      mcpConnectorId: connector.id,
      serverUrl: connector.url,
      state: "winner",
      tokens: { access_token: "fixture-token", token_type: "Bearer" },
    },
  ]);
  expect(await cancel("missing")).toBeNull();
  expect(await cancel("pending", "other")).toBeNull();
  expect(await cancel("pending")).toMatchObject({ state: "pending" });
  expect(await cancel("pending")).toBeNull();
  expect(await cancel("winner")).toBeNull();
  expect(await getSessionByState({ state: "winner" })).toMatchObject({
    tokens: { access_token: "fixture-token" },
  });
});

test("only the owner can claim a fresh OAuth verifier once, including simultaneous callbacks", async () => {
  const serverUrl = "https://mcp.example.test";
  const [owned, shared] = await database
    .insert(mcpConnector)
    .values([
      { name: "Private", nameId: "private", url: serverUrl, userId: "owner" },
      { name: "Shared", nameId: "shared", url: serverUrl, userId: null },
    ])
    .returning();
  const attempt = {
    codeVerifier: "verifier",
    mcpConnectorId: owned.id,
    serverUrl,
  };
  await database.insert(mcpOAuthSession).values([
    { ...attempt, state: "new" },
    { ...attempt, state: "shared", mcpConnectorId: shared.id },
    { ...attempt, state: "expired", createdAt: new Date(0) },
    { ...attempt, state: "complete", tokens: { access_token: "fixture" } },
    { ...attempt, state: "incomplete", codeVerifier: null },
  ]);
  const rejected = await Promise.all([
    claim("expired"),
    claim("complete"),
    claim("incomplete"),
    claim("shared"),
  ]);
  expect(rejected).toEqual([null, null, null, null]);
  expect(await claim("new", "other")).toBeNull();
  const results = await Promise.all([claim("new"), claim("new")]);
  const claimed = results.filter((row) => row !== null);
  expect(claimed).toHaveLength(1);
  expect(await getSessionByState({ state: "new" })).toBeUndefined();
  expect(
    await getSessionByState({ state: claimed[0].state ?? "" })
  ).toMatchObject({
    codeVerifier: "verifier",
    mcpConnectorId: owned.id,
  });
});
