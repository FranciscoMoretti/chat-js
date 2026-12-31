import { afterEach, expect, it, vi } from "vitest";
import { publishResearchReport } from "@/chatjs/plugins/research-reports/delivery";
import { observePublication } from "@/chatjs/plugins/research-reports/publication";

vi.mock("@/lib/db/file-storage-keys", () => ({}));
vi.mock("@/lib/db/owned-chats", () => ({}));
vi.mock("@/lib/db/eve-session-binding", () => ({
  readEveSessionMapping: async () =>
    await Promise.resolve({
      state: "bound",
      id: "branch",
      sessionId: "session",
      ownerId: "owner",
    }),
}));
vi.mock("@/integrations/chat/server", async () => {
  const { default: reports } =
    await import("@/chatjs/plugins/research-reports/conversation/lifecycle");
  return { chat: reports };
});
const upload = vi.hoisted(() => vi.fn());
vi.mock("@/lib/eve/published-files", () => ({
  generatedFileUploader: () => upload,
}));
vi.mock("@/chatjs/providers/storage-options", () => ({
  storageId: "vercel-blob",
  storageOptions: {},
  storageEnvRequirements: [{ options: [["BLOB_READ_WRITE_TOKEN"]] }],
}));

afterEach(() => {
  vi.unstubAllEnvs();
  upload.mockReset();
});

const account = {
  authenticator: "chatjs-gateway",
  principalId: "owner",
  principalType: "user",
  attributes: {},
};
const publish = async (
  current: typeof account | null,
  text = "# Report",
  callId = "call",
  path = "/reports/run-call/report.md"
) =>
  await publishResearchReport({
    sessionId: "session",
    ownerId: "owner",
    callId: "call",
    outcome: "completed",
    output: {
      kind: "chatjs.tool-result",
      version: 1,
      status: "success",
      output: {
        format: "report",
        title: "Report",
        mediaType: "text/markdown",
        callId,
        path,
      },
    },
    getSandbox: async () =>
      await Promise.resolve({
        resolvePath: (name) => `/${name}`,
        readTextFile: async () => await Promise.resolve(text),
      }),
    session: {
      id: "session",
      parent: undefined,
      auth: { current, initiator: account },
    },
  });

it("publishes only for the initiating Chat account with configured storage", async () => {
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
  await expect(publish(account)).resolves.toBe("unconfigured");
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "fixture");
  await expect(publish(null)).resolves.toBe("rejected");
  await expect(publish({ ...account, principalId: "other" })).resolves.toBe(
    "rejected"
  );
  await expect(publish({ ...account, principalType: "service" })).resolves.toBe(
    "rejected"
  );
  expect(upload).not.toHaveBeenCalled();
  await expect(publish(account)).resolves.toBe("accepted");
  expect(upload).toHaveBeenCalledExactlyOnceWith(
    "report.md",
    "# Report",
    "text/plain"
  );
});

it("rejects another call, an unbound path and oversized reports", async () => {
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "fixture");
  await expect(publish(account, "text", "other")).resolves.toBe("rejected");
  await expect(publish(account, "text", "call", "/secrets")).resolves.toBe(
    "rejected"
  );
  await expect(publish(account, "a".repeat(72_001))).resolves.toBe("too-large");
  expect(upload).not.toHaveBeenCalled();
});

it("propagates an unexpected upload error once to the optional hook", async () => {
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "fixture");
  upload.mockRejectedValue(new Error("offline"));
  await expect(publish(account)).rejects.toThrow("offline");
  expect(upload).toHaveBeenCalledOnce();
});

it("observes expected and unexpected failures without exposing credentials or failing the turn", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {
    /* Capture only. */
  });
  try {
    await observePublication("call", Promise.resolve("skipped"));
    await observePublication("call", Promise.resolve("unconfigured"));
    await observePublication("call", Promise.resolve("accepted"));
    expect(warn).not.toHaveBeenCalled();
    await observePublication("call", Promise.resolve("rejected"));
    await observePublication(
      "call",
      Promise.reject(new Error("sensitive storage details"))
    );
    expect(warn.mock.calls).toEqual([
      ["Report publication skipped", { callId: "call", outcome: "rejected" }],
      ["Report publication failed", { callId: "call" }],
    ]);
  } finally {
    warn.mockRestore();
  }
});

it("refuses a child, invalid payloads, or a caller-supplied destination", async () => {
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "fixture");
  const { default: reports } =
    await import("@/chatjs/plugins/research-reports/conversation/lifecycle");
  const scope = {
    pluginId: "research-reports",
    ownerId: "owner",
    branchId: "branch",
    sessionId: "session",
    isChild: false,
  };
  const report = { callId: "call", markdown: "# Report" };
  await expect(
    reports.onAccountActivity({ ...scope, isChild: true }, report, undefined)
  ).resolves.toBe("rejected");
  await expect(
    reports.onAccountActivity(
      scope,
      { ...report, markdown: " ".repeat(5) },
      undefined
    )
  ).rejects.toThrow();
  await expect(
    reports.onAccountActivity(
      scope,
      {
        ...report,
        markdown: "a".repeat(72_001),
      },
      undefined
    )
  ).rejects.toThrow();
  await expect(
    reports.onAccountActivity(scope, { ...report, ownerId: "other" }, undefined)
  ).rejects.toThrow();
  expect(upload).not.toHaveBeenCalled();
});
