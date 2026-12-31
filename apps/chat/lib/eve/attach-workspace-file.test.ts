import type * as GeneratedFiles from "@/chatjs/shared/chat/generated-files";
import { beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { testToolContext } from "../../tests/helpers/eve-tool-context";
import {
  attachWorkspaceFileInput,
  importFileInput,
} from "@/chatjs/tools/attach-workspace-file/schemas";
import {
  import_file,
  attach_workspace_file,
} from "@/chatjs/tools/attach-workspace-file/tool";

const mocks = vi.hoisted(() => ({
  resolve: vi.fn(),
  publish: vi.fn(),
  uploader: vi.fn(),
  access: vi.fn(),
  import: vi.fn(),
}));
vi.mock("../db/eve-files", () => ({ withEveConversationFile: mocks.access }));
vi.mock("../file-storage", () => ({
  downloadFile: vi.fn(),
  getFileMetadata: vi.fn(),
}));
vi.mock("@/chatjs/tools/attach-workspace-file/import", () => ({
  importStoredFile: mocks.import,
}));
vi.mock("./conversation-scope", () => ({
  resolveEveConversationScope: mocks.resolve,
}));
vi.mock("@/chatjs/shared/chat/generated-files", async (original) => ({
  ...(await original<typeof GeneratedFiles>()),
  eveGeneratedFileUploader: mocks.uploader,
}));
vi.mock("@/chatjs/tools/attach-workspace-file/attach", () => ({
  attachSandboxFile: mocks.publish,
}));

const owner = {
  attributes: {},
  authenticator: "chatjs-gateway",
  principalId: "owner",
  principalType: "user" as const,
};
const contextFor = (current: typeof owner | null = owner) =>
  testToolContext({
    toolName: "import_file",
    session: {
      id: "native-session",
      turn: { id: "turn", sequence: 1 },
      auth: { initiator: owner, current },
    },
  });
beforeEach(() => {
  vi.resetAllMocks();
});

test("workspace file tools keep Unicode validation out of model schemas", () => {
  expect(
    JSON.stringify(z.toJSONSchema(attachWorkspaceFileInput))
  ).not.toContain("pattern");
  expect(JSON.stringify(z.toJSONSchema(importFileInput))).not.toContain(
    "pattern"
  );
  expect(
    attachWorkspaceFileInput.parse({ path: "/workspace/résumé.md" })
  ).toEqual({ path: "/workspace/résumé.md" });
  expect(
    attachWorkspaceFileInput.safeParse({ path: "report\n.md" }).success
  ).toBe(false);
  expect(
    attachWorkspaceFileInput.safeParse({
      path: "report.md",
      name: "dir/report.md",
    }).success
  ).toBe(false);
  expect(
    importFileInput.safeParse({
      fileId: "abcdefghijklmnopqrstuvwx",
      name: "report\u0085.md",
    }).success
  ).toBe(false);
});

test.each([
  null,
  { ...owner, principalId: "stranger" },
  { ...owner, authenticator: "slack-webhook" },
])(
  "publication rejects a caller without the owner's authority",
  async (current) => {
    await expect(
      attach_workspace_file.execute({ path: "report.csv" }, contextFor(current))
    ).rejects.toThrow("authority");
    expect(mocks.resolve).not.toHaveBeenCalled();
    expect(mocks.publish).not.toHaveBeenCalled();
  }
);

test("publication checks the conversation boundary before acquiring the sandbox", async () => {
  mocks.resolve.mockRejectedValue(new Error("Conversation deleted"));
  await expect(
    attach_workspace_file.execute({ path: "report.csv" }, contextFor())
  ).rejects.toThrow("Conversation deleted");
  expect(mocks.resolve).toHaveBeenCalledWith(
    "owner",
    "native-session",
    expect.any(AbortSignal)
  );
  expect(mocks.uploader).not.toHaveBeenCalled();
  expect(mocks.publish).not.toHaveBeenCalled();
});

const imported = { fileId: "abcdefghijklmnopqrstuvwx", name: "budget.xlsx" };
test.each([
  null,
  { ...owner, principalId: "stranger" },
  { ...owner, authenticator: "slack-webhook" },
])(
  "file import rejects callers without the current owner's authority",
  async (current) => {
    await expect(
      import_file.execute(imported, contextFor(current))
    ).rejects.toThrow("authority");
    expect(mocks.access).not.toHaveBeenCalled();
    expect(mocks.import).not.toHaveBeenCalled();
  }
);

test("file import checks the current conversation reference before reading storage or acquiring a sandbox", async () => {
  mocks.resolve.mockResolvedValue({
    ownerId: "owner",
    branchId: "conversation",
  });
  mocks.access.mockRejectedValue(
    new Error("File unavailable in this conversation")
  );
  await expect(import_file.execute(imported, contextFor())).rejects.toThrow(
    "unavailable"
  );
  expect(mocks.access).toHaveBeenCalledWith(
    "owner",
    {
      sessionId: "native-session",
      reservationId: undefined,
      allowPending: false,
    },
    imported.fileId,
    expect.any(Function)
  );
  expect(mocks.import).not.toHaveBeenCalled();
});

test("file import copies an authorized artifact without requiring its original sandbox", async () => {
  mocks.resolve.mockResolvedValue({
    ownerId: "owner",
    branchId: "conversation",
  });
  mocks.access.mockResolvedValue({
    sessionId: "native-session",
    ownerId: "owner",
    key: imported.fileId,
    mediaType: "application/octet-stream",
    content: "YQ==",
  });
  mocks.import.mockResolvedValue({
    ...imported,
    path: "/workspace/new-copy.xlsx",
    size: 12,
    mediaType: "application/octet-stream",
  });
  await expect(
    import_file.execute(imported, contextFor())
  ).resolves.toMatchObject({ path: "/workspace/new-copy.xlsx" });
  expect(mocks.import).toHaveBeenCalledWith(imported, expect.anything());
  expect(mocks.publish).not.toHaveBeenCalled();
});
