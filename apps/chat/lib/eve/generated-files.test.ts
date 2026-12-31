import { beforeEach, expect, test, vi } from "vitest";
import {
  eveGeneratedFileUploader,
  withConversationFile,
} from "@/chatjs/shared/chat/generated-files";

import {
  generatedFileMetadata,
  generatedFileUploader,
} from "./published-files";
import { testToolContext } from "@/tests/helpers/eve-tool-context";

const mocks = vi.hoisted(() => ({
  metadata: vi.fn(),
  lookup: vi.fn(),
  reserve: vi.fn(),
  binding: vi.fn(),
  upload: vi.fn(),
  write: vi.fn(),
}));
vi.mock("../db/eve-files", () => ({
  reserveEveGeneratedFile: mocks.reserve,
  withEveConversationFile: mocks.write,
}));

vi.mock("../file-storage", () => ({
  getFileMetadata: mocks.metadata,
  isFileStorageConfigured: () => true,
  downloadFile: async () =>
    await Promise.resolve(new Blob(["file"], { type: "image/png" })),
  uploadFileAtKey: mocks.upload,
}));

vi.mock("./operations/binding", () => ({
  confirmChatBinding: mocks.binding,
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.binding.mockResolvedValue({
    branchId: "conversation",
    ownerId: "owner",
  });
  mocks.write.mockImplementation(
    async (
      _owner,
      _conversation,
      _key,
      write: (lookup: typeof mocks.lookup) => Promise<unknown>
    ) => await write(mocks.lookup)
  );
  mocks.upload.mockImplementation(
    async (fileId: string) =>
      await Promise.resolve({
        fileId,
        pathname: "image.png",
        contentType: "image/png",
      })
  );
  mocks.metadata.mockResolvedValue({ size: 4 });
});

const account = {
  principalType: "user",
  authenticator: "chatjs-gateway",
  principalId: "owner",
  attributes: {},
};
const context = (signal = new AbortController().signal) =>
  testToolContext({
    abortSignal: signal,
    toolName: "generateImage",
    callId: "call",
    session: {
      auth: { initiator: account, current: account },
      id: "session",
      turn: { id: "turn", sequence: 1 },
    },
  });

test("reserves a recoverable key and enters the deletion lock before external upload", async () => {
  const file = await eveGeneratedFileUploader(context())(
    "image.png",
    "bytes",
    "image/png"
  );
  expect(file.url).toMatch(/^\/api\/files\//u);
  expect(mocks.reserve).toHaveBeenCalledWith(
    "owner",
    "conversation",
    expect.stringMatching(/^[a-zA-Z0-9_-]{24}$/u),
    { reuse: true }
  );
  expect(mocks.reserve.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.write.mock.invocationCallOrder[0]
  );
  expect(mocks.write.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.upload.mock.invocationCallOrder[0]
  );
});

test("reservation failure and cancellation prevent external upload", async () => {
  mocks.reserve.mockRejectedValueOnce(new Error("deleting"));
  await expect(
    eveGeneratedFileUploader(context())("image.png", "bytes")
  ).rejects.toThrow("deleting");
  expect(mocks.upload).not.toHaveBeenCalled();
  const abortedUploader = eveGeneratedFileUploader(
    context(AbortSignal.abort())
  );
  await expect(abortedUploader("image.png", "bytes")).rejects.toThrow();
  expect(mocks.upload).not.toHaveBeenCalled();
});

const publish = async (idempotencyKey: string) =>
  await generatedFileUploader(
    { ownerId: "owner", branchId: "conversation" },
    context().abortSignal,
    { idempotencyKey }
  )("report.md", "# Report", "text/plain");

test("reuses a file reservation on retry and separates distinct publication calls", async () => {
  await publish("research:first");
  await publish("research:first");
  await publish("research:second");
  const [first, retry, separate] = mocks.reserve.mock.calls;
  expect(first).toEqual([
    "owner",
    "conversation",
    expect.stringMatching(/^[a-zA-Z0-9_-]{24}$/u),
    { reuse: true },
  ]);
  expect(retry).toEqual(first);
  expect(separate[2]).not.toBe(first[2]);
});

test("report lookup uses the publication key and checks the branch before reading storage", async () => {
  const key = JSON.stringify(["report", "session", "call"]);
  await publish(key);
  const fileId: unknown = mocks.reserve.mock.calls[0][2];
  mocks.metadata.mockResolvedValue({ size: 42 });
  await expect(
    generatedFileMetadata("owner", "conversation", key)
  ).resolves.toEqual({ fileId, size: 42 });
  expect(mocks.metadata).toHaveBeenCalledWith(fileId, mocks.lookup);
  mocks.write.mockRejectedValueOnce(new Error("not owned"));
  await expect(
    generatedFileMetadata("someone-else", "conversation", key)
  ).rejects.toThrow("not owned");
  expect(mocks.write).toHaveBeenLastCalledWith(
    "someone-else",
    "conversation",
    fileId,
    expect.any(Function)
  );
  mocks.write.mockRejectedValueOnce(new Error("wrong branch"));
  await expect(generatedFileMetadata("owner", "another", key)).rejects.toThrow(
    "wrong branch"
  );
  expect(mocks.write.mock.calls.at(-1)?.[2]).not.toBe(fileId);
  expect(mocks.metadata).toHaveBeenCalledTimes(1);
});

test("tool retries preserve the original identity and isolate separate calls", async () => {
  const save = async (callId: string) =>
    await eveGeneratedFileUploader({ ...context(), callId })(
      "a.png",
      Buffer.from("image"),
      "image/png"
    );
  const original = await save("one");
  expect(await save("one")).toEqual(original);
  expect(await save("two")).not.toEqual(original);
  const bytes = await withConversationFile(
    context(),
    original.fileId,
    async ({ read }) => {
      const file = await read();
      return await file.text();
    }
  );
  expect(bytes).toBe("file");
  expect(mocks.write).toHaveBeenLastCalledWith(
    "owner",
    { sessionId: "session", allowPending: false, reservationId: undefined },
    original.fileId,
    expect.any(Function)
  );
});

test("rejects unknown tools, lost sessions, and caller-chosen storage destinations", async () => {
  const unknown = eveGeneratedFileUploader({
    ...context(),
    toolName: "uninstalled",
  });
  await expect(unknown("a.png", "content")).rejects.toThrow();
  mocks.binding.mockResolvedValueOnce({ code: "identity_deleted" });
  await expect(
    eveGeneratedFileUploader(context())("a.png", "content")
  ).rejects.toThrow("unavailable");
  const { chatFiles } = await import("./operations/files");
  await expect(
    chatFiles({
      kind: "upload",
      toolName: "generateImage",
      ownerId: "owner",
      sessionId: "session",
      callId: "call",
      filename: "a.png",
      content: "YQ==",
      publication: "one",
      key: "abcdefghijklmnopqrstuvwx",
    })
  ).rejects.toThrow();
  expect(mocks.reserve).not.toHaveBeenCalled();
  expect(mocks.upload).not.toHaveBeenCalled();
});

test("Chat media rejects a native caller before making a paid request", async () => {
  const { withMediaGeneration } =
    await import("@/chatjs/shared/media/media-generation");
  const generate = vi.fn(async () => await Promise.resolve("generated"));
  const native = { ...account, authenticator: "slack-webhook" };
  const authorized = context();
  await expect(
    withMediaGeneration(
      {
        ...authorized,
        session: {
          ...authorized.session,
          auth: { current: native, initiator: native },
        },
      },
      generate
    )
  ).rejects.toThrow("authority");
  expect(generate).not.toHaveBeenCalled();
  expect(mocks.upload).not.toHaveBeenCalled();
});
