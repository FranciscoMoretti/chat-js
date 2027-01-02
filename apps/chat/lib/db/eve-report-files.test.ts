import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { sql } from "drizzle-orm";
import { afterAll, expect, it, vi } from "vitest";
import { fileURLToPath } from "node:url";

const postgres = new PGlite();
const database = drizzle(postgres);
vi.mock("./client", () => ({ getDb: () => database }));
vi.mock(import("@/lib/eve/attachment-type"), async (original) => {
  const actual = await original();
  return {
    ...actual,
    attachmentPolicy: { ...actual.attachmentPolicy, maxBytes: 128 },
  };
});
vi.mock("@/lib/env", () => ({ env: {} }));
vi.mock("@/integrations/chat/server", async () => {
  const { default: reports } =
    await import("@/chatjs/plugins/research-reports/conversation/lifecycle");
  return { chat: { ...reports, publicReadFilter: () => sql`false` } };
});
vi.mock("@/app.config", () => ({
  default: { appPrefix: "report-files-test" },
}));
vi.mock("@/chatjs/providers/storage-options", () => ({
  storageId: "memory",
  storageOptions: {},
  storageEnvRequirements: [],
}));
vi.mock("@/chatjs/providers/storage", async () => {
  const { memory } = await import("files-sdk/memory");
  return { createStorageAdapter: () => memory() };
});

afterAll(async () => {
  await postgres.close();
});

it("resolves a published report only in the owning branch and keeps the first upload on replay", async () => {
  const { publishResearchReport } =
    await import("@/chatjs/plugins/research-reports/delivery");
  const { generatedFileMetadata } = await import("@/lib/eve/published-files");
  const { getOwnedBranchSession } = await import("./owned-branches");
  const { canReadEveFile } = await import("./eve-file-access");
  const { downloadFile } = await import("../file-storage");
  const { uploadOwnedAttachment } = await import("../eve/upload-attachment");
  const migrations = readMigrationFiles({
    migrationsFolder: fileURLToPath(new URL("migrations/", import.meta.url)),
  });
  await postgres.exec(
    migrations.flatMap((migration) => migration.sql).join("\n")
  );
  const branchId = crypto.randomUUID();
  const sibling = crypto.randomUUID();
  await postgres.exec(`insert into "user" (id,name,email) values ('owner','Owner','owner@example.test');
    insert into "EveChat" (id,"ownerId",title) values ('${branchId}','owner','Report');
    insert into "EveWorkspace" (id,"ownerId") values ('${branchId}','owner');
    insert into "EveConversation" ("workspaceId",id,"chatId","ownerId","firstMessage","operationId","sessionId",state)
    values ('${branchId}','${branchId}','${branchId}','owner','','${branchId}','session','bound'),
    ('${branchId}','${sibling}','${branchId}','owner','','${sibling}','other','bound');`);
  const account = {
    authenticator: "chatjs-gateway",
    principalType: "user",
    principalId: "owner",
    attributes: {},
  } as const;
  const path = "/reports/run-call/report.md";
  const publish = async (text: string) =>
    await publishResearchReport({
      ownerId: "owner",
      sessionId: "session",
      callId: "call",
      outcome: "completed",
      session: {
        id: "session",
        parent: undefined,
        auth: { initiator: account, current: account },
      },
      output: {
        kind: "chatjs.tool-result",
        version: 1,
        status: "success",
        output: {
          title: "Brief",
          format: "report",
          callId: "call",
          mediaType: "text/markdown",
          path,
        },
      },
      getSandbox: async () =>
        await Promise.resolve({
          resolvePath: (name: string) => `/${name}`,
          readTextFile: async () => await Promise.resolve(text),
        }),
    });
  const attachment = await uploadOwnedAttachment(
    "owner",
    "note.txt",
    new TextEncoder().encode("note").buffer,
    "text/plain"
  );
  const note = await downloadFile(attachment.fileId);
  expect(await note.text()).toBe("note");
  const { fetchEveChannelFile } = await import("../eve/channel-files");
  const { referenceEveFiles } = await import("./eve-files");
  const read = async (sessionId: string, reservationId?: string) => {
    const attributes: Record<string, string> =
      reservationId === undefined ? {} : { chatjsReservationId: reservationId };
    const caller = { ...account, attributes };
    return await fetchEveChannelFile(`/api/files/${attachment.fileId}`, {
      session: { id: sessionId, auth: { initiator: caller, current: caller } },
    });
  };
  await expect(read("session")).rejects.toThrow("unavailable");
  await referenceEveFiles("owner", branchId, [attachment.fileId]);
  const initial = await read("session");
  expect(initial?.bytes.toString()).toEqual("note");
  await expect(read("other", branchId)).rejects.toThrow("unavailable");
  await expect(read("session", sibling)).rejects.toThrow("unavailable");

  // Native EVE stages initial attachments before turn.started can bind the session.
  const pending = crypto.randomUUID();
  await postgres.query(
    `insert into "EveConversation" ("workspaceId",id,"chatId","ownerId","firstMessage","operationId",state)
    values ($1,$2,$1,'owner','',$2,'creating')`,
    [branchId, pending]
  );
  await referenceEveFiles("owner", pending, [attachment.fileId]);
  await expect(read("other", pending)).rejects.toThrow("unavailable");
  await expect(read("new")).rejects.toThrow("unavailable");
  const staged = await read("new", pending);
  expect(staged?.bytes.toString()).toEqual("note");
  await postgres.query(
    `update "EveConversation" set state='deleting' where id=$1`,
    [pending]
  );
  await expect(read("new", pending)).rejects.toThrow("unavailable");
  const { eveGeneratedFileUploader, withConversationFile } =
    await import("@/chatjs/shared/chat/generated-files");
  const { testToolContext } = await import("@/tests/helpers/eve-tool-context");
  const toolContext = (id: string) =>
    testToolContext({
      toolName: "generateImage",
      callId: "render",
      session: {
        id,
        auth: { initiator: account, current: account },
        turn: { id: "turn", sequence: 1 },
      },
    });
  const save = async (id: string, data: string) =>
    await eveGeneratedFileUploader(toolContext(id))(
      "output.png",
      Buffer.from(data),
      "image/png"
    );
  const output = await save("session", "first");
  expect(await save("session", "changed")).toEqual(output);
  const open = async (id: string) =>
    await withConversationFile(
      toolContext(id),
      output.fileId,
      async ({ read: readBlob }) => {
        const blob = await readBlob();
        return await blob.text();
      }
    );
  expect(await open("session")).toBe("first");
  await expect(open("other")).rejects.toThrow("unavailable");
  await expect(save("unbound", "never saved")).rejects.toThrow("unavailable");
  await publish("# Original");
  await publish("# Changed");
  const session = await getOwnedBranchSession("owner", branchId);
  expect(session).toBe("session");
  expect(await getOwnedBranchSession("other", branchId)).toBeNull();
  const key = JSON.stringify(["report", session, "call"]);
  const { fileId } = await generatedFileMetadata("owner", branchId, key);
  expect(await canReadEveFile(fileId, "owner")).toEqual({
    allowed: true,
    managed: true,
  });
  expect(await canReadEveFile(fileId, "other")).toEqual({
    allowed: false,
    managed: true,
  });
  const { getPublishedReport } =
    await import("@/chatjs/plugins/research-reports/report-queries");
  const lookup = { branchId, callId: "call" };
  expect(await getPublishedReport("owner", lookup)).toMatchObject({
    fileId,
    url: `/api/files/${fileId}`,
  });
  expect(await getPublishedReport("other", lookup)).toBeNull();
  expect(
    await getPublishedReport("owner", { ...lookup, branchId: sibling })
  ).toBeNull();
  const { publishedToolFiles } = await import("./published-tool-files");
  const { sharedEvePart } = await import("../eve/shared-messages");
  const { eveCopyResources } = await import("../eve/copy-transcript");
  const result = { format: "report", title: "Brief", callId: "call" };
  const request = { name: "deepResearch", callId: "call", output: result };
  const resolve = await publishedToolFiles("owner", branchId, "session");
  const projected = sharedEvePart(
    {
      ...request,
      type: "tool",
      kind: "tool",
      label: "Research",
      stepIndex: 0,
      input: {},
      state: "completed",
      output: {
        kind: "chatjs.tool-result",
        version: 1,
        status: "success",
        output: result,
      },
    },
    resolve
  );
  expect(eveCopyResources(projected).fileKeys).toEqual([fileId]);
  expect(resolve({ ...request, callId: "unrelated" })).toBeUndefined();
  const copied = {
    ...request,
    callId: "imported",
    output: { ...result, publishedFile: { fileId } },
  };
  expect(resolve(copied)).toEqual(fileId);
  const other = await publishedToolFiles("owner", sibling, "other");
  expect(other(copied)).toBeUndefined();
  const body = await downloadFile(fileId);
  expect(await body.text()).toBe("# Original");
  await expect(generatedFileMetadata("owner", sibling, key)).rejects.toThrow(
    "unavailable"
  );
  await expect(generatedFileMetadata("other", branchId, key)).rejects.toThrow(
    "unavailable"
  );
  await postgres.query('delete from "EveFileReference" where key=$1', [fileId]);
  await expect(generatedFileMetadata("owner", branchId, key)).rejects.toThrow(
    "unavailable"
  );
}, 30_000);
