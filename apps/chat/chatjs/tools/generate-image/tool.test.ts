import type * as GeneratedFiles from "@/chatjs/shared/chat/generated-files";
import { MockImageModelV3, MockLanguageModelV3 } from "ai/test";
import { beforeEach, expect, it, vi } from "vitest";
import { generateImageResult } from "./schemas";
import { generateImageTool } from "./tool";
import { testToolContext } from "@/tests/helpers/eve-tool-context";
import { toolResultSchema } from "@/lib/eve/tool-result";

const mocks = vi.hoisted(() => ({
  catalog: vi.fn(),
  definition: vi.fn(),
  download: vi.fn(),
  access: vi.fn(),
  resolve: vi.fn(),
  image: vi.fn(),
  images: vi.fn(),
  languageModel: vi.fn(),
  text: vi.fn(),
  upload: vi.fn(),
}));
vi.mock(import("ai"), async (original) => ({
  ...(await original()),
  generateImage: mocks.image,
  generateText: mocks.text,
}));
vi.mock("@/chatjs/shared/media/tool-models", () => ({
  eveToolModelProvider: {
    createImageModel: (): MockImageModelV3 => new MockImageModelV3(),
    createLanguageModel: (id: string): MockLanguageModelV3 => {
      mocks.languageModel(id);
      return new MockLanguageModelV3();
    },
    getModelDefinition: mocks.definition,
  },
}));
vi.mock("@/lib/db/eve-files", () => ({
  withEveConversationFile: mocks.access,
}));
vi.mock("@/lib/eve/conversation-scope", () => ({
  resolveEveConversationScope: mocks.resolve,
}));
vi.mock("@/chatjs/shared/chat/generated-files", async (original) => ({
  ...(await original<typeof GeneratedFiles>()),
  eveGeneratedFileUploader: () => mocks.upload,
}));
vi.mock("@/lib/eve/tool-image-context", () => ({
  readToolImages: mocks.images,
}));
vi.mock("@/lib/ai/model-catalog", () => ({
  loadModelCatalog: mocks.catalog,
}));
vi.mock("@/lib/agent-config", () => ({
  agentConfig: { tools: { image: { default: "test-image" } } },
}));
vi.mock("@/lib/file-storage", () => ({ downloadFile: mocks.download }));

vi.mock("@/lib/url", () => ({
  getBaseUrl: (): string => "https://example.com",
}));

const execute = async (
  context: ReturnType<typeof testToolContext> = testToolContext()
): Promise<ReturnType<typeof toolResultSchema.parse>> =>
  toolResultSchema.parse(
    await generateImageTool.execute({ prompt: "Blue sky" }, context)
  );
beforeEach(() => {
  vi.resetAllMocks();
  mocks.catalog.mockResolvedValue([
    { id: "test-image", pricing: { image: "0.04" } },
    { id: "selected", pricing: { input: "0.000001", output: "0.000002" } },
  ]);
  mocks.definition.mockResolvedValue({ output: { image: false } });
  mocks.image.mockResolvedValue({
    images: [{ base64: "aW1hZ2U=" }],
    usage: { inputTokens: 10, outputTokens: 20 },
  });
  mocks.upload.mockResolvedValue({
    fileId: "file",
    url: "/api/files/generated",
  });
  mocks.images.mockReturnValue({ attachments: [], lastGeneratedImage: null });
});
it("uses native image context for editing and persists provider cost", async () => {
  mocks.images.mockReturnValue({
    attachments: [
      {
        mediaType: "image/png",
        type: "file",
        url: "data:image/png;base64,YXR0YWNobWVudA==",
      },
    ],
    lastGeneratedImage: {
      imageUrl: "data:image/png;base64,cHJldmlvdXM=",
      name: "previous",
    },
  });
  const result = await execute();
  expect(mocks.image).toHaveBeenCalledOnce();
  expect(mocks.image).toHaveBeenCalledWith(
    expect.objectContaining({
      prompt: {
        images: [Buffer.from("previous"), Buffer.from("attachment")],
        text: "Blue sky",
      },
    })
  );
  expect(result).toMatchObject({
    output: { imageUrl: "/api/files/generated" },
    status: "success",
    usage: { costUsd: 0.04 },
  });
});
it("generates from a prompt without edit images", async () => {
  await execute();
  expect(mocks.image).toHaveBeenCalledOnce();
  expect(mocks.image).toHaveBeenCalledWith(
    expect.objectContaining({ maxRetries: 0, prompt: "Blue sky" })
  );
});
it("retains provider cost if authorized storage fails", async () => {
  mocks.upload.mockRejectedValue(new Error("Private storage details"));
  expect(await execute()).toMatchObject({
    output: null,
    status: "error",
    usage: { costUsd: 0.04 },
  });
});
it("forwards cancellation to EVE", async () => {
  const controller = new AbortController();
  mocks.image.mockImplementation(
    async ({
      abortSignal,
    }: {
      readonly abortSignal: Readonly<
        Pick<AbortSignal, "addEventListener" | "reason">
      >;
    }) => {
      const pending = Promise.withResolvers<never>();
      abortSignal.addEventListener(
        "abort",
        () => {
          pending.reject(abortSignal.reason);
        },
        { once: true }
      );
      return await pending.promise;
    }
  );
  const result = execute(testToolContext({ abortSignal: controller.signal }));
  await vi.waitFor(() => {
    expect(mocks.image).toHaveBeenCalledOnce();
  });
  controller.abort();
  await expect(result).rejects.toBe(controller.signal.reason);
  expect(mocks.upload).not.toHaveBeenCalled();
});
it("uses the selected native model and accounts nested model tokens", async () => {
  const expectedTokenCostUsd = 0.000011;
  mocks.definition.mockResolvedValue({
    apiModelId: "google/image",
    id: "selected",
    output: { image: true },
  });
  mocks.text.mockResolvedValue({
    files: [{ mediaType: "image/png", uint8Array: Buffer.from("image") }],
    usage: { inputTokens: 3, outputTokens: 4 },
  });
  const context = testToolContext();
  const current = {
    attributes: { modelId: "selected" },
    authenticator: "test",
    principalId: "owner",
    principalType: "user",
  };
  const result = await execute({
    ...context,
    session: { ...context.session, auth: { current, initiator: current } },
  });
  expect(mocks.languageModel).toHaveBeenCalledWith("google/image");
  expect(mocks.text).toHaveBeenCalledWith(
    expect.objectContaining({ maxRetries: 0 })
  );
  expect(result.usage.costUsd).toBeCloseTo(expectedTokenCostUsd);
  expect(mocks.image).not.toHaveBeenCalled();
});
it.each([
  "http://127.0.0.1/private",
  "https://attacker.example/image.png",
  "https://attacker.example/api/files/abcdefghijklmnopqrstuvwx.png",
])(
  "rejects an unapproved image URL %s before provider work",
  async (imageUrl) => {
    mocks.images.mockReturnValue({
      attachments: [],
      lastGeneratedImage: { imageUrl, name: "image" },
    });
    await expect(execute()).rejects.toThrow("Image editing only accepts");
    expect(mocks.download).not.toHaveBeenCalled();
    expect(mocks.image).not.toHaveBeenCalled();
  }
);
const storedImage = "/api/files/abcdefghijklmnopqrstuvwx.png";
const imageOwner = {
  authenticator: "chatjs-gateway",
  attributes: {},
  principalId: "owner",
  principalType: "user" as const,
};
const editStoredImage = async (principalId = "owner") => {
  mocks.images.mockReturnValue({
    attachments: [],
    lastGeneratedImage: { imageUrl: storedImage, name: "image" },
  });
  mocks.resolve.mockResolvedValue({ ownerId: "owner", branchId: "branch" });
  return await execute(
    testToolContext({
      session: {
        id: "session",
        turn: { id: "turn", sequence: 1 },
        auth: {
          current: { ...imageOwner, principalId },
          initiator: imageOwner,
        },
      },
    })
  );
};
it("reads an edit image inside the owner's active conversation", async () => {
  const lookup = vi.fn(() => "locked-file");
  mocks.access.mockImplementation(
    async (
      _owner,
      _branch,
      _key,
      read: (key: typeof lookup) => Promise<Buffer>
    ) => await read(lookup)
  );
  mocks.download.mockResolvedValue(new Blob(["stored"]));
  await editStoredImage();
  expect(mocks.resolve).toHaveBeenCalledWith(
    "owner",
    "session",
    expect.any(AbortSignal)
  );
  expect(mocks.access).toHaveBeenCalledWith(
    "owner",
    "branch",
    "abcdefghijklmnopqrstuvwx.png",
    expect.any(Function)
  );
  expect(mocks.download).toHaveBeenCalledWith(
    "abcdefghijklmnopqrstuvwx.png",
    undefined,
    lookup
  );
});
it("rejects a changed principal before reading an edit image", async () => {
  await expect(editStoredImage("other")).rejects.toThrow("authority");
  expect(mocks.resolve).not.toHaveBeenCalled();
  expect(mocks.download).not.toHaveBeenCalled();
  expect(mocks.image).not.toHaveBeenCalled();
});
it("never downloads an edit image outside the conversation", async () => {
  mocks.access.mockRejectedValue(
    new Error("File is unavailable in this conversation.")
  );
  await expect(editStoredImage()).rejects.toThrow("unavailable");
  expect(mocks.download).not.toHaveBeenCalled();
  expect(mocks.image).not.toHaveBeenCalled();
});
it("missing provider pricing stays unknown", async () => {
  mocks.catalog.mockRejectedValue(new Error("Catalog unavailable"));
  const result = await execute();
  expect(result.usage.costUsd).toBeUndefined();
});
it("accepts saved results without file IDs", () => {
  const saved = {
    imageUrl: "/api/files/abcdefghijklmnopqrstuvwx",
    prompt: "Example",
  };
  expect(generateImageResult.parse(saved)).toEqual(saved);
});
