import { imageArtifactsSchema } from "@/chatjs/integrations/artifacts/images";
import { keyFromFileUrl } from "@/lib/file-url";
import { generateImage, generateText } from "ai";
import type { FileUIPart } from "ai";
import type { FileUploader } from "@/lib/file-storage";
import type { ImageModelSelection } from "./image-model";
import type { ToolModelProvider } from "@/chatjs/integrations/media/tool-context";
import type { MediaGeneration } from "@/chatjs/integrations/media/media-generation";
import { createModuleLogger } from "@/lib/logger";
import { collectEditImages } from "./image-input";
import type { generateImageResult } from "./schemas";
import type { z } from "zod";

const log = createModuleLogger("ai.tools.generate-image");
const EMPTY_IMAGE_BYTES = 0;
const GENERATED_IMAGE_COUNT = 1;
const NO_GENERATED_IMAGES = 0;
type ReadonlyNativeSurface<Value> = Value extends
  | string
  | number
  | bigint
  | boolean
  | symbol
  | null
  | undefined
  ? Value
  : Value extends (...parameters: readonly never[]) => unknown
    ? Value
    : Value extends abstract new (...parameters: readonly never[]) => unknown
      ? Value
      : Value extends object
        ? {
            readonly [Property in keyof Value]: ReadonlyNativeSurface<
              Value[Property]
            >;
          }
        : Value;
type ImageStoreFile = (
  filename: string,
  body: ReadonlyNativeSurface<Buffer>,
  mediaType?: string
) => ReturnType<FileUploader>;
type ImageMode = "edit" | "generate";
interface ImageGenerationOptions {
  readonly mode: ImageMode;
  readonly prompt: string;
  readonly imageParts: readonly Readonly<Pick<FileUIPart, "url">>[];
  readonly lastGeneratedImage: Readonly<{
    imageUrl: string;
    name: string;
  }> | null;
  readonly startMs: number;
  readonly costAccumulator?: Readonly<MediaGeneration["costAccumulator"]>;
  readonly abortSignal?: Readonly<AbortSignal>;
  readonly readFile: MediaGeneration["readFile"];
  readonly storeFile: ImageStoreFile;
  readonly modelProvider: Readonly<ToolModelProvider>;
}
type GeneratedImageResult = z.infer<typeof generateImageResult> & {
  fileId: string;
};
const traditionalPrompt = async (
  options: Readonly<ImageGenerationOptions>
): Promise<string | { text: string; images: Buffer[] }> => {
  if (options.mode !== "edit") {
    return options.prompt;
  }
  log.debug(
    {
      attachmentCount: options.imageParts.length,
      lastGeneratedCount: options.lastGeneratedImage
        ? GENERATED_IMAGE_COUNT
        : NO_GENERATED_IMAGES,
      note: "OpenAI edit mode",
    },
    "generateImage: preparing edit images"
  );
  return { images: await collectEditImages(options), text: options.prompt };
};
const storeImage = async (
  options: Readonly<ImageGenerationOptions>,
  image: Readonly<{
    buffer: ReadonlyNativeSurface<Buffer>;
    filename: string;
    mediaType: string;
  }>,
  model: Readonly<{ modelId: string; multimodal: boolean }>
): Promise<GeneratedImageResult> => {
  const result = await options.storeFile(
    image.filename,
    image.buffer,
    image.mediaType
  );
  log.info(
    {
      imageUrl: result.url,
      mode: options.mode,
      ms: Date.now() - options.startMs,
      uploadedFilename: image.filename,
      ...(model.multimodal ? { modelId: model.modelId } : {}),
    },
    model.multimodal
      ? "generateImage: multimodal success"
      : "generateImage: success"
  );
  const assets = imageArtifactsSchema.safeParse([
    {
      id: "image",
      name: options.prompt.trim().slice(0, 100) || "Generated image",
      source: {
        kind: "file",
        key: keyFromFileUrl(result.url),
        mediaType: image.mediaType,
      },
    },
  ]);
  return {
    ...(assets.success && { imageArtifacts: assets.data }),
    fileId: result.fileId,
    imageUrl: result.url,
    prompt: options.prompt,
  };
};
const runGenerateImageTraditional = async (
  options: Readonly<ImageGenerationOptions>,
  modelId: string
): Promise<GeneratedImageResult> => {
  const prompt = await traditionalPrompt(options);
  const res = await generateImage({
    abortSignal: options.abortSignal,
    maxRetries: 0,
    model: options.modelProvider.createImageModel(modelId),
    prompt,
  });
  const [firstImage] = res.images;
  log.debug(
    {
      base64Length: firstImage?.base64?.length ?? EMPTY_IMAGE_BYTES,
      mode: options.mode,
    },
    "generateImage: provider response received"
  );
  const buffer = Buffer.from(firstImage.base64, "base64");
  const filename = `generated-image-${Date.now()}.png`;
  // Provider usage remains billable if the subsequent storage upload fails.
  const { costAccumulator } = options;
  if (costAccumulator) {
    costAccumulator.addImageCost(
      modelId,
      res.images.length,
      res.usage ?? {},
      "generateImage-traditional"
    );
  }
  return await storeImage(
    options,
    { buffer, filename, mediaType: "image/png" },
    { modelId, multimodal: false }
  );
};
interface ImageContent {
  image: Readonly<Buffer>;
  type: "image";
}
interface TextContent {
  text: string;
  type: "text";
}
const multimodalContent = async (
  options: Readonly<ImageGenerationOptions>
): Promise<(ImageContent | TextContent)[]> => {
  const buffers =
    options.mode === "edit" ? await collectEditImages(options) : [];
  const images = buffers.map(
    (image: ReadonlyNativeSurface<Buffer>): ImageContent => ({
      image,
      type: "image",
    })
  );
  return [
    ...images,
    {
      text:
        options.mode === "edit"
          ? `Based on the provided image(s), ${options.prompt}`
          : `Generate an image: ${options.prompt}`,
      type: "text",
    },
  ];
};
const storeMultimodalImage = async (
  options: Readonly<ImageGenerationOptions>,
  selection: Readonly<Extract<ImageModelSelection, { multimodal: true }>>,
  imageFile: ReadonlyNativeSurface<{
    mediaType: string;
    base64: string;
    uint8Array: Uint8Array;
  }>
): Promise<GeneratedImageResult> => {
  log.debug(
    {
      hasBase64: Boolean(imageFile.base64),
      mediaType: imageFile.mediaType,
      mode: options.mode,
    },
    "generateImage: multimodal response received"
  );
  const buffer = Buffer.from(imageFile.uint8Array);
  const timestamp = Date.now();
  const [, subtype] = imageFile.mediaType.split("/");
  const ext = typeof subtype === "string" && subtype !== "" ? subtype : "png";
  return await storeImage(
    options,
    {
      buffer,
      filename: `generated-image-${timestamp}.${ext}`,
      mediaType: imageFile.mediaType,
    },
    selection
  );
};
const multimodalProviderOptions = (
  modelId: string
): {
  google?: { responseModalities: string[] };
  openai?: { modalities: string[] };
} => ({
  ...((modelId.startsWith("google/") || modelId.includes("gemini")) && {
    google: { responseModalities: ["TEXT", "IMAGE"] },
  }),
  ...(modelId.startsWith("openai/") && {
    openai: { modalities: ["text", "image"] },
  }),
});
const runGenerateImageMultimodal = async (
  options: Readonly<ImageGenerationOptions>,
  selection: Readonly<Extract<ImageModelSelection, { multimodal: true }>>
): Promise<GeneratedImageResult> => {
  const userContent = await multimodalContent(options);
  log.debug(
    {
      imageCount: userContent.filter(
        (part: Readonly<{ type: string }>): boolean => part.type === "image"
      ).length,
      mode: options.mode,
      modelId: selection.modelId,
    },
    "generateImage: using multimodal model"
  );
  const res = await generateText({
    abortSignal: options.abortSignal,
    maxRetries: 0,
    messages: [{ content: userContent, role: "user" }],
    model: options.modelProvider.createLanguageModel(selection.modelId),
    providerOptions: multimodalProviderOptions(selection.modelId),
  });
  const { costAccumulator } = options;
  if (costAccumulator) {
    costAccumulator.addLLMCost(
      selection.usageModelId,
      res.usage,
      "generateImage-multimodal"
    );
  }
  const imageFile = (res.files ?? []).find(
    (file: Readonly<{ mediaType: string }>): boolean =>
      file.mediaType.startsWith("image/")
  );
  if (!imageFile) {
    throw new Error("No image generated by multimodal model");
  }
  return await storeMultimodalImage(options, selection, imageFile);
};
export { runGenerateImageTraditional, runGenerateImageMultimodal };
export type { ImageGenerationOptions, GeneratedImageResult };
