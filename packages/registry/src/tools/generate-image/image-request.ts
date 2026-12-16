import { withMediaGeneration } from "@/chatjs/integrations/media/media-generation";
import type {
  MediaContext,
  MediaGeneration,
} from "@/chatjs/integrations/media/media-generation";
import { validateToolOutput } from "@/chatjs/core/tools/validate-output";
import { generateImageResult } from "./schemas";
import {
  getErrorDebugInfo,
  resolveError,
  serializeError,
} from "./image-errors";
import type {
  GeneratedImageResult,
  ImageGenerationOptions,
} from "./image-generation";
import { createModuleLogger } from "@/lib/logger";
import { readToolImages } from "@/lib/eve/tool-image-context";
import {
  runGenerateImageMultimodal,
  runGenerateImageTraditional,
} from "./image-generation";
import { resolveImageModel } from "./image-model";

const log = createModuleLogger("ai.tools.generate-image");
const NO_IMAGE_ATTACHMENTS = 0;
interface ImageRequest {
  readonly options: Readonly<ImageGenerationOptions>;
  readonly selectedModel: string | undefined;
}
const createImageRequest = (
  prompt: string,
  context: Readonly<MediaContext>,
  {
    costAccumulator,
    modelProvider,
    readFile,
    selectedModel,
    storeFile,
  }: MediaGeneration
): ImageRequest => {
  const { attachments, lastGeneratedImage } = readToolImages();
  const startMs = Date.now();
  const imageParts = attachments.filter(
    (part: Readonly<{ type: string; mediaType?: string }>): boolean =>
      part.type === "file" && (part.mediaType ?? "").startsWith("image/")
  );
  return {
    options: {
      abortSignal: context.abortSignal,
      costAccumulator,
      imageParts,
      lastGeneratedImage,
      mode:
        imageParts.length > NO_IMAGE_ATTACHMENTS || lastGeneratedImage !== null
          ? "edit"
          : "generate",
      modelProvider,
      prompt,
      readFile,
      startMs,
      storeFile,
    },
    selectedModel,
  };
};
const executeImageRequest = async (
  request: Readonly<ImageRequest>
): Promise<GeneratedImageResult> => {
  const { options, selectedModel } = request;
  log.info(
    {
      attachmentCount: options.imageParts.length,
      hasLastGeneratedImage: options.lastGeneratedImage !== null,
      mode: options.mode,
      promptLength: options.prompt.length,
      selectedModel,
    },
    "generateImage: start"
  );
  try {
    const selection = await resolveImageModel(
      options.modelProvider,
      selectedModel
    );

    if (selection.multimodal) {
      return await runGenerateImageMultimodal(options, selection);
    }
    return await runGenerateImageTraditional(options, selection.modelId);
  } catch (error) {
    const resolvedError = await resolveError(error);
    log.error(
      {
        error: serializeError(resolvedError),
        mode: options.mode,
        ms: Date.now() - options.startMs,
        selectedModel,
        ...getErrorDebugInfo(resolvedError),
      },
      "generateImage: failure"
    );
    throw resolvedError;
  }
};
const runImageRequest = async (
  prompt: string,
  context: Readonly<MediaContext>
) =>
  await withMediaGeneration(context, async (media) =>
    validateToolOutput(
      generateImageResult,
      await executeImageRequest(createImageRequest(prompt, context, media))
    )
  );
export { runImageRequest };
