import { FilesError } from "files-sdk";
import { beforeEach, expect, test, vi } from "vitest";

import { POST } from "./route";

const HTTP_STATUS = {
  badRequest: 400,
  contentTooLarge: 413,
  internalServerError: 500,
  ok: 200,
};

const FIRST_MULTIPART_CHUNK_NUMBER = 1;
const MAX_UPLOAD_KIB = 64;
const BYTES_PER_KIB = 1024;
const MULTIPART_UPLOAD_LIMIT_BYTES = MAX_UPLOAD_KIB * BYTES_PER_KIB;
const MULTIPART_REQUEST_OVERHEAD_BYTES = 11;
const EXPECTED_MULTIPART_CHUNK_COUNT = 2;

const mocks = vi.hoisted(() => ({
  log: vi.fn(),
  allowWorkspaceFiles: false,
  register: vi.fn(),
  upload: vi.fn(),
  lookup: (id: string) => `owned/${id}`,
}));
vi.mock("@/lib/logger", () => ({
  createModuleLogger: () => ({ error: mocks.log }),
}));
vi.mock("next/headers", () => ({ headers: (): Headers => new Headers() }));

vi.mock("@/lib/auth", () => ({
  getAppSession: () => ({ user: { id: "owner" } }),
}));
vi.mock(import("@/lib/eve/attachment-type"), async (original) => {
  const actual = await original();
  return {
    ...actual,
    attachmentPolicy: {
      ...actual.attachmentPolicy,
      get allowWorkspaceFiles() {
        return mocks.allowWorkspaceFiles;
      },
      maxBytes: 10,
    },
  };
});
vi.mock("@/lib/env", () => ({
  env: { WORKFLOW_POSTGRES_URL: "postgresql://localhost/fixture" },
}));
vi.mock("@/lib/db/eve-files", () => ({
  reserveEveUpload: mocks.register,
  writeEveUpload: async (
    _owner: string,
    _key: string,
    write: (lookup: typeof mocks.lookup) => Promise<unknown>
  ): Promise<unknown> => await write(mocks.lookup),
}));

vi.mock("@/lib/file-storage", () => ({
  createFileId: (): string => "abcdefghijklmnopqrstuvwx.png",
  uploadFileAtKey: mocks.upload,
}));

const key = "abcdefghijklmnopqrstuvwx.png";
beforeEach(() => {
  vi.resetAllMocks();
  mocks.allowWorkspaceFiles = false;
  mocks.upload.mockResolvedValue({
    contentType: "image/png",
    pathname: "fixture.png",
    url: `/api/files/${key}`,
  });
});

const request = (): Request => {
  const form = new FormData();
  form.append(
    "file",
    new Blob(["fixture"], { type: "image/png" }),
    "fixture.png"
  );
  return new Request("http://localhost/api/files/upload", {
    body: form,
    method: "POST",
  });
};

test("records the authenticated owner of a server-created storage key before returning it", async () => {
  const response = await POST(request());
  expect(response.status).toBe(HTTP_STATUS.ok);
  expect(mocks.register).toHaveBeenCalledWith("owner", key);
  expect(await response.json()).toMatchObject({
    url: `/api/files/${key}`,
  });
});

test("does not return a usable upload when ownership registration fails", async () => {
  mocks.register.mockRejectedValue(new Error("database unavailable"));
  const response = await POST(request());
  expect(response.status).toBe(HTTP_STATUS.internalServerError);
  expect(await response.json()).toEqual({
    error: "We couldn’t attach this file. Try again.",
  });
  expect(mocks.upload).not.toHaveBeenCalled();
});

test("waits for durable ownership before starting storage I/O", async () => {
  const gate: PromiseWithResolvers<void> = Promise.withResolvers();
  mocks.register.mockReturnValue(gate.promise);
  const response = POST(request());
  await vi.waitFor(() => {
    expect(mocks.register).toHaveBeenCalledWith("owner", key);
  });
  expect(mocks.upload).not.toHaveBeenCalled();
  gate.resolve();
  const resolvedResult1 = await response;
  expect(resolvedResult1.status).toBe(HTTP_STATUS.ok);
  expect(mocks.upload).toHaveBeenCalledWith(
    key,
    "fixture.png",
    expect.any(ArrayBuffer),
    "image/png",
    { lookup: mocks.lookup }
  );
});

test("retains the reserved identity after an uncertain storage failure", async () => {
  mocks.upload.mockRejectedValue(new Error("storage response lost"));
  const response = await POST(request());
  expect(response.status).toBe(HTTP_STATUS.internalServerError);
  expect(mocks.register).toHaveBeenCalledExactlyOnceWith("owner", key);
  expect(mocks.upload).toHaveBeenCalledExactlyOnceWith(
    key,
    "fixture.png",
    expect.any(ArrayBuffer),
    "image/png",
    { lookup: mocks.lookup }
  );
});

test.each([
  new File(["fixture"], "unsupported.txt", { type: "text/plain" }),
  new File(["oversized fixture"], "large.png", { type: "image/png" }),
])(
  "enforces retained upload type and byte limits before reserving storage: %p",
  async (file) => {
    const form = new FormData();
    form.append("file", file);
    const response = await POST(
      new Request("http://localhost/api/files/upload", {
        body: form,
        method: "POST",
      })
    );
    expect(response.status).toBe(HTTP_STATUS.badRequest);
    expect(mocks.register).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  }
);

test.each([undefined, "not multipart"])(
  "rejects malformed upload body %s before storage admission",
  async (body) => {
    const response = await POST(
      new Request("http://localhost/api/files/upload", { body, method: "POST" })
    );
    expect(response.status).toBe(HTTP_STATUS.badRequest);
    expect(mocks.register).not.toHaveBeenCalled();
  }
);

test("rejects a declared oversized request without reading its body", async () => {
  const uploadRequest = request();
  uploadRequest.headers.set(
    "content-length",
    String(MULTIPART_UPLOAD_LIMIT_BYTES + MULTIPART_REQUEST_OVERHEAD_BYTES)
  );
  const response = await POST(uploadRequest);
  expect(response.status).toBe(HTTP_STATUS.contentTooLarge);
  expect(uploadRequest.bodyUsed).toBe(false);
  expect(mocks.register).not.toHaveBeenCalled();
});

test.each([undefined, "1"])(
  "bounds multipart consumption with content-length %s and cancels the source",
  async (contentLength) => {
    let chunksRead = 0;
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>(
      {
        cancel,
        pull(
          controller: Readonly<ReadableStreamDefaultController<Uint8Array>>
        ): void {
          chunksRead += FIRST_MULTIPART_CHUNK_NUMBER;
          controller.enqueue(
            chunksRead === FIRST_MULTIPART_CHUNK_NUMBER
              ? new TextEncoder().encode(
                  '--upload\r\nContent-Disposition: form-data; name="file"; filename="large.png"\r\nContent-Type: image/png\r\n\r\n'
                )
              : new Uint8Array(
                  MULTIPART_UPLOAD_LIMIT_BYTES +
                    MULTIPART_REQUEST_OVERHEAD_BYTES
                )
          );
        },
      },
      { highWaterMark: 0 }
    );
    const uploadHeaders = new Headers({
      "content-type": "multipart/form-data; boundary=upload",
    });
    if (contentLength !== undefined) {
      uploadHeaders.set("content-length", contentLength);
    }
    const init = {
      body,
      duplex: "half",
      headers: uploadHeaders,
      method: "POST",
    };
    const response = await POST(
      new Request("http://localhost/api/files/upload", init)
    );
    expect(response.status).toBe(HTTP_STATUS.contentTooLarge);
    expect(chunksRead).toBe(EXPECTED_MULTIPART_CHUNK_COUNT);
    await vi.waitFor(() => {
      expect(cancel).toHaveBeenCalledOnce();
    });
    expect(mocks.register).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  }
);

test("accepts a file at the configured byte limit with multipart overhead", async () => {
  const form = new FormData();
  form.append(
    "file",
    new File(["0123456789"], "limit.png", { type: "image/png" })
  );
  const response = await POST(
    new Request("http://localhost/api/files/upload", {
      body: form,
      method: "POST",
    })
  );
  expect(response.status).toBe(HTTP_STATUS.ok);
});

test.each([
  ["notes.md", "text/plain", "text/markdown"],
  ["archive.zip", "application/zip", "application/octet-stream"],
  ["page.html", "text/html", "application/octet-stream"],
  ["icon.svg", "image/svg+xml", "application/octet-stream"],
])(
  "stores %s with a safe media type even on direct POST",
  async (name, type, stored) => {
    mocks.allowWorkspaceFiles = true;
    const form = new FormData();
    form.append("file", new Blob(["fixture"], { type }), name);
    const response = await POST(
      new Request("http://localhost/api/files/upload", {
        method: "POST",
        body: form,
      })
    );
    expect(response.status).toBe(HTTP_STATUS.ok);
    expect(mocks.upload).toHaveBeenCalledWith(
      key,
      name,
      expect.any(ArrayBuffer),
      stored,
      { lookup: mocks.lookup }
    );
  }
);

test("a storage outage gives actionable guidance and logs only safe provider metadata", async () => {
  class BlobStoreSuspendedError extends Error {
    override name = "BlobStoreSuspendedError";
  }
  mocks.allowWorkspaceFiles = true;
  mocks.upload.mockRejectedValue(
    new FilesError(
      "Provider",
      "private provider details",
      new BlobStoreSuspendedError("secret")
    )
  );
  const form = new FormData();
  form.append(
    "file",
    new Blob(["private"], { type: "text/markdown" }),
    "private.md"
  );
  const response = await POST(
    new Request("http://localhost/api/files/upload", {
      body: form,
      method: "POST",
    })
  );
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({
    code: "storage_unavailable",
    error:
      "File uploads are temporarily unavailable. Paste the text into your message or try again later.",
  });
  expect(mocks.log).toHaveBeenCalledExactlyOnceWith(
    {
      errorType: "FilesError",
      storageCode: "Provider",
      providerError: "BlobStoreSuspendedError",
    },
    "Attachment upload failed"
  );
});
