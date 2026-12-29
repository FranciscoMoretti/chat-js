import { expect, test, vi } from "vitest";
import { eveMessageInput } from "./message-input";
import { prepareEveMessage } from "./prepare-message";

const mocks = vi.hoisted(() => ({ download: vi.fn(), model: vi.fn() }));
vi.mock("../file-storage", () => ({ downloadFile: mocks.download }));
vi.mock("../url", () => ({ getBaseUrl: () => "https://chat.example.com" }));
vi.mock("./model-selection", () => ({ loadEveModelDefinition: mocks.model }));
vi.mock("../config", () => ({
  config: {
    attachments: { maxBytes: 1024, allowWorkspaceFiles: true },
    features: { attachments: true },
  },
}));

const attachment = {
  data: "/api/files/abcdefghijklmnopqrstuvwx.png",
  filename: "image.png",
  mediaType: "image/png",
  type: "file",
};

test("only accepts supported ChatJS attachment references", () => {
  expect(eveMessageInput.safeParse([attachment]).success).toBe(true);
  for (const data of [
    "https://evil.test/api/files/abcdefghijklmnopqrstuvwx.png",
    "http://127.0.0.1/private",
    "data:image/png;base64,eA==",
    "/api/files/../../secret",
  ]) {
    expect(eveMessageInput.safeParse([{ ...attachment, data }]).success).toBe(
      false
    );
  }
  expect(
    eveMessageInput.safeParse([{ ...attachment, mediaType: "text/html" }])
      .success
  ).toBe(false);
});

test("reads verified bytes from storage and rejects mismatched types and unsupported models", async () => {
  mocks.model.mockResolvedValue({ input: { image: true, pdf: false } });
  mocks.download.mockResolvedValue(
    new Blob(["image bytes"], { type: "image/png" })
  );
  const input = eveMessageInput.parse([attachment]);
  await expect(prepareEveMessage(input, "vision")).resolves.toEqual([
    {
      data: "https://chat.example.com/api/files/abcdefghijklmnopqrstuvwx.png",
      filename: "image.png",
      mediaType: "image/png",
      type: "file",
    },
  ]);
  expect(mocks.download).toHaveBeenCalledWith("abcdefghijklmnopqrstuvwx.png");
  mocks.download.mockResolvedValue(
    new Blob(["not an image"], { type: "text/html" })
  );
  await expect(prepareEveMessage(input, "vision")).rejects.toThrow(
    "content type"
  );
  mocks.download.mockResolvedValue(
    new Blob([new Uint8Array(1025)], { type: "image/png" })
  );
  await expect(prepareEveMessage(input, "vision")).rejects.toThrow("size");
  mocks.model.mockResolvedValue({ input: { image: false, pdf: false } });
  await expect(prepareEveMessage(input, "text")).rejects.toThrow(
    "does not support"
  );
});

test.each([
  ["notes.md", "text/markdown"],
  ["data.csv", "application/octet-stream"],
])(
  "passes owned %s to EVE without requiring vision",
  async (filename, mediaType) => {
    mocks.model.mockResolvedValue({ input: { image: false, pdf: false } });
    mocks.download.mockResolvedValue(new Blob(["data"], { type: mediaType }));
    const part = {
      ...attachment,
      data: "/api/files/abcdefghijklmnopqrstuvwx",
      filename,
      mediaType,
    };
    await expect(
      prepareEveMessage(eveMessageInput.parse([part]), "text")
    ).resolves.toEqual([
      { ...part, data: `https://chat.example.com${part.data}` },
    ]);
  }
);
