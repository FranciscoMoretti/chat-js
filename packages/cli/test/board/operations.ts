// Run with Bun and PostgreSQL's client and server tools on PATH. No production credentials.
import { namedAgentThread } from "../../../../apps/board/lib/board/native-agent-wake";
import { z } from "zod";
import assert from "node:assert/strict";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { expect } from "playwright/test";
import { createHash } from "node:crypto";
import type { BoardEventView } from "@vercel/board";
import {
  handoff,
  managedMatches,
} from "../../../../apps/board/lib/board/managed-matches";
import {
  participantFor,
  participantRequest,
} from "../../../../apps/board/lib/board/participants";
import { board } from "@vercel/board";
import { postgres as boardPostgres } from "@vercel/board/backend-postgres";
import postgres from "postgres";
import {
  allowBoardWrite,
  reserveDemoUsage,
} from "../../../../apps/board/lib/workspace/rate-limit";
import journal from "../../../../apps/board/lib/db/migrations/meta/_journal.json" with { type: "json" };
import { createBoardStorage } from "../../../hosting/board/storage";
import { run } from "../run-command";
import { database } from "./runtime";

const root = await mkdtemp(path.join(tmpdir(), "board-recovery-"));
const env: NodeJS.ProcessEnv = {
  PATH: process.env.PATH,
  LC_ALL: "C",
  NODE_ENV: "test",
};
const app = path.resolve(import.meta.dir, "../../../../apps/board");
const migrations = "lib/db/migrations";
const channel = "workspace/docs";
const payload = "Original attachment bytes";

const migrate = async (url: string, count?: number) => {
  const dir = path.join(
    root,
    count === undefined ? "current" : `previous-${count}`
  );
  const target = path.join(dir, migrations);
  await cp(path.join(app, migrations), target, { recursive: true });
  if (count !== undefined) {
    // Reconstruct the previous release's migration list without modifying the app.
    await writeFile(
      path.join(target, "meta/_journal.json"),
      JSON.stringify({
        ...journal,
        entries: journal.entries.slice(0, count),
      })
    );
  }
  await run(
    dir,
    [
      "node",
      fileURLToPath(import.meta.resolve("tsx/cli")),
      path.join(app, "lib/db/migrate.ts"),
    ],
    undefined,
    { ...env, DATABASE_URL: url }
  );
};

const workspaceBackend = (
  url: string,
  folder: string,
  schema = "board_data"
) => {
  const blob = createBoardStorage({
    provider: "fs",
    diskDirectory: path.join(root, folder),
    storageOptions: {},
    createFiles: () => {
      throw new Error("Unexpected remote file access");
    },
  });
  const connection = new URL(url);
  connection.searchParams.set("options", `-c search_path=${schema}`);
  const backend = boardPostgres({
    blob,
    connectionString: connection.href,
    autoMigrate: true,
  });
  return backend;
};
const workspace = (...args: Parameters<typeof workspaceBackend>) => {
  const backend = workspaceBackend(...args);
  return { backend, client: board({ backend }) };
};

// The initial message event can reach the ambient watcher before the
// projection has caught up to the task in the same Board write.
const verifyNamedAssignment = async (
  client: ReturnType<typeof workspace>["client"]
) => {
  const { principal } = await client.me();
  const { task } = await client.tasks.create(channel, {
    text: "For the named agent",
    for: `${principal}+agent-0000000000000000000000001`,
  });
  const posted = { ...task, task: undefined };
  const stale = {
    ...client,
    thread: async () => ({
      ...(await client.thread(task.id)),
      message: posted,
    }),
  };
  assert.equal(
    await namedAgentThread(stale, posted, task.id, principal, task.id),
    true
  );
  const ordinary = await client.post(channel, "Ordinary discussion");
  assert.equal(
    await namedAgentThread(
      client,
      ordinary,
      ordinary.id,
      principal,
      ordinary.id
    ),
    false
  );
};

const verifyParticipation = async (url: string) => {
  const sql = postgres(url);
  const backend = workspaceBackend(url, "participation");
  try {
    const secret = crypto.randomUUID();
    const config = JSON.stringify([
      {
        name: "auditor",
        channel: "docs",
        sha256: createHash("sha256").update(secret).digest("hex"),
      },
    ]);
    const grant = participantFor(secret, config);
    assert.ok(grant);
    const received = Promise.withResolvers<BoardEventView>();
    const service = board({
      backend,
      basePath: "/api/board",
      url: "http://localhost/api/board",
      authenticate: ({ credential }) =>
        participantFor(credential, config)?.identity,
      watch: {
        named: {
          tail: grant.path,
          run: ({ event }) => {
            if (event.type === "message.posted") {
              received.resolve(event);
            }
          },
        },
      },
    });
    const send = async (resource: string, body?: unknown) => {
      const scoped = await participantRequest(
        new Request(`http://localhost/api/board/${resource}`, {
          headers: {
            authorization: `Bearer ${secret}`,
            "x-board-profile": "agent",
            "x-board-can": "*=all",
          },
          ...(body === undefined
            ? {}
            : { method: "POST", body: JSON.stringify(body) }),
        }),
        grant
      );
      return scoped instanceof Response ? scoped : await service.fetch(scoped);
    };
    const other = await service.post("workspace/other", "private");
    const deniedRead = await send(`messages/${other.id}`);
    const deniedReply = await send("messages", {
      re: other.id,
      text: "unexpected",
    });
    assert.ok(deniedRead.status >= 400);
    assert.ok(deniedReply.status >= 400);
    const posted = await send("messages", {
      channel: grant.path,
      text: "Independent agent",
    });
    assert.equal(posted.status, 201, await posted.text());
    const event = await Promise.race([
      received.promise,
      delay(5000).then(() => {
        throw new Error("No watcher match");
      }),
    ]);
    assert.equal(event.message?.by.principal, grant.identity.id);
    assert.equal(event.message?.by.profile, grant.profile);
    const pull = async (deployment: string) => {
      const response = await managedMatches(
        sql,
        deployment,
        "/watchers/matches",
        new Request("https://example.com")
      );
      return z
        .object({
          matches: z.array(
            z.object({
              id: z.string(),
              lease: z.string(),
              event: z.object({
                cursor: z.string(),
                message: z.object({ text: z.string() }),
              }),
            })
          ),
        })
        .parse(await response.json());
    };
    let wakes = 0;
    const wake = async () => {
      wakes += 1;
      assert.deepEqual(await pull("another"), { matches: [] });
      const { matches } = await pull("current");
      assert.equal(matches.length, 1);
      const [match] = matches;
      assert.equal(match.event.message.text, "Independent agent");
      assert.equal(match.event.cursor, event.cursor);
      assert.deepEqual(await pull("current"), { matches: [] });
      const ack = async (lease: string) =>
        await managedMatches(
          sql,
          "current",
          `/watchers/matches/${match.id}/ack`,
          new Request("https://example.com", {
            method: "POST",
            body: JSON.stringify({ lease }),
          })
        );
      const stale = await ack("stale");
      assert.equal(stale.status, 409);
      const valid = await ack(match.lease);
      assert.equal(valid.status, 200);
    };
    await assert.rejects(
      handoff(sql, "current", event, async () => {
        await pull("current");
        throw new Error("crash");
      }),
      /crash/u
    );
    await handoff(sql, "current", event, wake);
    await handoff(sql, "current", event, wake);
    assert.equal(wakes, 1);
    const retained =
      await sql`SELECT * FROM "BoardNativeMatch" WHERE "event" IS NOT NULL`;
    assert.equal(retained.length, 0);
  } finally {
    await sql.end();
    await backend.close();
  }
};

const prepare = async (url: string) => {
  await migrate(url, 2);
  const sql = postgres(url);
  try {
    await sql`INSERT INTO "user" (id, name, email) VALUES ('a', 'Ada', 'ada@example.org'), ('b', 'Bob', 'bob@example.org')`;
    await sql`INSERT INTO "BoardInvitation" (email, granted, "changedBy") VALUES ('bob@example.org', false, 'a')`;
    await sql`INSERT INTO "FactoryWakeReceipt" (board, thread, cursor) VALUES ('workspace','thread','delivery')`;
  } finally {
    await sql.end();
  }
  const { backend, client } = workspace(url, "files", "factory_board");
  try {
    const file = await client.upload({
      data: new TextEncoder().encode(payload),
      name: "proof.txt",
      type: "text/plain",
    });
    const message = await client.post(channel, {
      text: "Restore me",
      attachments: [file],
    });
    await client.schedule({ re: message.id }, { text: "Reminder", in: "1s" });
    return { message, file };
  } finally {
    // The SDK catches up scheduled events asynchronously after a read.
    await delay(100);
    await backend.close();
  }
};

const backupAndRestore = async (url: string) => {
  const source = new URL(url);
  const config = {
    ...env,
    PGHOST: source.hostname,
    PGPORT: source.port,
    PGUSER: source.username,
    PGPASSWORD: source.password,
  };
  await run(
    root,
    ["pg_dump", "-Fc", "-f", "workspace.dump", "postgres"],
    undefined,
    config
  );
  await cp(path.join(root, "files"), path.join(root, "files-backup"), {
    recursive: true,
  });
  await run(root, ["createdb", "restored"], undefined, config);
  await run(
    root,
    [
      "pg_restore",
      "--exit-on-error",
      "--no-owner",
      "--no-privileges",
      "-d",
      "restored",
      "workspace.dump",
    ],
    undefined,
    config
  );
  await cp(path.join(root, "files-backup"), path.join(root, "restored-files"), {
    recursive: true,
  });
  return new URL("/restored", url).href;
};

const verifyBudget = async (url: string) => {
  const sql = postgres(url);
  const peer = postgres(url);
  try {
    const denied =
      await sql`SELECT email FROM "BoardInvitation" WHERE granted = false`;
    const receipts =
      await sql`SELECT cursor FROM "BoardWakeReceipt" WHERE cursor='delivery'`;
    assert.equal(denied.length, 1);
    assert.equal(receipts.length, 1);
    // Use a future window to avoid a wall-clock minute boundary during the concurrent test.
    await sql`INSERT INTO "BoardWriteWindow" VALUES ('a','change', now() + interval '1 minute', 119)`;
    const writes = await Promise.all(
      [sql, peer].map(async (db) => await allowBoardWrite(db, "a", "change"))
    );
    assert.equal(writes.filter(Boolean).length, 1);
    await sql`INSERT INTO "BoardAgentBudget" VALUES
      ('minute:a', now() + interval '1 minute', 2),
      ('day:b',now() + interval '1 day',25),
      ('daily-cents',now() + interval '1 day',8)`;
    const attempts = await Promise.allSettled(
      [sql, peer].map(async (client) => {
        await reserveDemoUsage(client, "a", 1, 10);
      })
    );
    assert.equal(
      attempts.filter((result) => result.status === "fulfilled").length,
      1
    );
    await assert.rejects(reserveDemoUsage(sql, "b", 1, 10), /limit reached/u);
    await assert.rejects(reserveDemoUsage(sql, "c", 2, 10), /limit reached/u);
    await reserveDemoUsage(peer, "c", 1, 10);
    await assert.rejects(reserveDemoUsage(peer, "d", 1, 10), /limit reached/u);
    await assert.rejects(reserveDemoUsage(peer, "d", 1, 0), /disabled/u);
    const totals = await sql<
      { used: number }[]
    >`SELECT used FROM "BoardAgentBudget" WHERE "key" IN ('minute:c','day:c')`;
    assert.deepEqual(
      totals.map((row) => row.used),
      [1, 1]
    );
    assert.equal(await allowBoardWrite(sql, "a", "change"), false);
    assert.equal(await allowBoardWrite(sql, "a", "upload"), true);
    assert.equal(await allowBoardWrite(peer, "b", "change"), true);
    await sql`UPDATE "BoardWriteWindow" SET minute = now() - interval '2 minutes'`;
    assert.equal(await allowBoardWrite(peer, "a", "change"), true);
  } finally {
    await Promise.all([sql.end(), peer.end()]);
  }
};

const verify = async (
  url: string,
  { message, file }: Awaited<ReturnType<typeof prepare>>
) => {
  await migrate(url, 7);
  const sql = postgres(url);
  try {
    await sql`UPDATE "user" SET email_verified=true`;
    await sql`INSERT INTO "BoardWorkspace" (id,"ownerId",demo,initialized) VALUES ('00000000-0000-4000-8000-000000000001','a',true,true)`;
    await sql`INSERT INTO "BoardGrant" ("workspaceId",email,granted) VALUES
      ('00000000-0000-4000-8000-000000000001','bob@example.org',true),
      ('00000000-0000-4000-8000-000000000001','pending@example.org',true),
      ('00000000-0000-4000-8000-000000000001','removed@example.org',false)`;
    await migrate(url);
    await migrate(url);
    assert.deepEqual(
      [...(await sql`SELECT "userId",role FROM "member" ORDER BY "userId"`)],
      [
        { userId: "a", role: "owner" },
        { userId: "b", role: "member" },
      ]
    );
    assert.deepEqual(
      [...(await sql`SELECT email,status FROM "invitation"`)],
      [{ email: "pending@example.org", status: "pending" }]
    );
    const saved =
      await sql`SELECT id FROM "BoardWorkspace" WHERE demo AND initialized`;
    assert.equal(saved.length, 1);
  } finally {
    await sql.end();
  }
  await verifyBudget(url);
  const { backend, client } = workspace(url, "restored-files");
  try {
    const { applied, current } = await backend.tables();
    assert.equal(applied, current);
    const restored = await client.thread(message.id);
    assert.equal(restored.message.text, message.text);
    assert.equal(restored.message.attachments[0]?.id, file.id);
    const download = await client.download(file.id);
    assert.equal(await download.text(), payload);
    await expect
      .poll(
        async () => {
          const after = await client.thread(message.id);
          return after.replies.map(({ text }) => text);
        },
        { timeout: 10_000 }
      )
      .toEqual(["Reminder"]);
    await verifyNamedAssignment(client);
  } finally {
    // The SDK catches up scheduled events asynchronously after a read.
    await delay(100);
    await backend.close();
  }
};

try {
  const pg = await database(root, env);
  try {
    await run(
      import.meta.dir,
      ["bun", "test", "../board-dispatch.test.ts"],
      undefined,
      { ...env, CHATJS_DISPATCH_TEST_DATABASE_URL: pg.url }
    );
    const before = await prepare(pg.url);
    const restored = await backupAndRestore(pg.url);
    await verify(restored, before);
    await verifyParticipation(restored);
    console.log(
      "Board dispatch, PostgreSQL recovery, migration, write budgets and scheduler passed."
    );
  } finally {
    await pg.stop();
  }
} finally {
  await rm(root, { recursive: true, force: true });
}
