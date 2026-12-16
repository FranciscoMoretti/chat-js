import { afterEach, expect, it, vi } from "vitest";
import { publishResearchReport } from "@/agent/lib/research/delivery";
import { testToolContext } from "../../tests/helpers/eve-tool-context";

vi.mock("@/lib/db/file-storage-keys", () => ({}));
const upload = vi.hoisted(() => vi.fn());
vi.mock("@/chatjs/integrations/chat/generated-files", () => ({
  eveGeneratedFileUploader: () => upload,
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
const publish = async (current: typeof account) => {
  const context = testToolContext();
  return await publishResearchReport(
    {
      ...context,
      session: {
        ...context.session,
        auth: { current, initiator: account },
      },
    },
    "# Report"
  );
};

it("publishes only for the initiating Chat account with configured storage", async () => {
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
  await expect(publish(account)).resolves.toBeNull();
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "fixture");
  await expect(
    publish({ ...account, principalId: "other" })
  ).resolves.toBeNull();
  await expect(
    publish({ ...account, principalType: "service" })
  ).resolves.toBeNull();
  expect(upload).not.toHaveBeenCalled();
  upload.mockResolvedValue({
    fileId: "file",
    contentType: "text/plain",
    pathname: "report.md",
    url: "/api/files/file",
  });
  await expect(publish(account)).resolves.toMatchObject({
    fileId: "file",
    name: "report.md",
    size: 8,
    url: "/api/files/file",
  });
  expect(upload).toHaveBeenCalledExactlyOnceWith(
    "report.md",
    "# Report",
    "text/plain"
  );
});
