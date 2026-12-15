import { withMediaGeneration } from "@/chatjs/integrations/media/media-generation";
import type {
  MediaContext,
  MediaGeneration,
} from "@/chatjs/integrations/media/media-generation";
import { validateToolOutput } from "@/chatjs/core/tools/validate-output";
import { defineTool } from "eve/tools";
import { experimental_generateVideo as generateVideo } from "ai";

import { agentConfig } from "@/lib/agent-config";
import { createModuleLogger } from "@/lib/logger";

import { generateVideoInput, generateVideoResult } from "./schemas";
import { toolResultToModelOutput } from "@/lib/eve/tool-model-output";

// Fixed estimate — not yet available from provider API
const COST_CENTS = 50;

const log = createModuleLogger("ai.tools.generate-video");
const DEFAULT_ASPECT_RATIO = "16:9";
const DEFAULT_DURATION_SECONDS = 5;
const FIRST_SUBTYPE_INDEX = 0;
const FIRST_PARAMETER_INDEX = 0;
const videoExtensions: ReadonlyMap<string, string> = new Map([
  ["mp4", "mp4"],
  ["webm", "webm"],
  ["mov", "mov"],
  ["quicktime", "mov"],
]);

const resolveVideoExtension = (mediaType?: string): string => {
  if (!(typeof mediaType === "string" && mediaType !== "")) {
    return "mp4";
  }

  const [, subtypeWithParams] = mediaType.split("/");
  if (!subtypeWithParams) {
    return "mp4";
  }

  const subtype = (subtypeWithParams.split(";").at(FIRST_SUBTYPE_INDEX) ?? "")
    .trim()
    .toLowerCase();
  if (!(typeof subtype === "string" && subtype !== "")) {
    return "mp4";
  }

  return videoExtensions.get(subtype) ?? "mp4";
};

const resolveVideoModel = async (
  modelProvider: MediaGeneration["modelProvider"],
  selectedModel?: string
): Promise<string> => {
  if (typeof selectedModel === "string" && selectedModel !== "") {
    try {
      const model = await modelProvider.getModelDefinition(selectedModel);
      if (model.output.video) {
        return model.apiModelId;
      }
    } catch {
      // Not in app models registry, fall through
    }
  }
  const modelId = agentConfig.tools.video.default;
  if (typeof modelId !== "string") {
    throw new TypeError(
      "Set ai.tools.video.default to a video model supported by your gateway."
    );
  }
  return modelId;
};
type GenerationOptions = Readonly<{
  abortSignal: Readonly<AbortSignal>;
  aspectRatio: "16:9" | "9:16" | "1:1";
  durationSeconds: number;
  prompt: string;
  startMs: number;
}>;
type Input = Readonly<{
  prompt: string;
  aspectRatio?: "16:9" | "9:16" | "1:1";
  durationSeconds?: number;
}>;
const videoRequest = (
  modelId: string,
  options: GenerationOptions,
  modelProvider: MediaGeneration["modelProvider"],
  isGoogleModel: boolean
): Parameters<typeof generateVideo>[typeof FIRST_PARAMETER_INDEX] => ({
  abortSignal: options.abortSignal,
  maxRetries: 0,
  aspectRatio: options.aspectRatio,
  duration: options.durationSeconds,
  model: modelProvider.createVideoModel(modelId),
  prompt: options.prompt,
  providerOptions: {
    ...(isGoogleModel && {
      google: { aspectRatio: options.aspectRatio },
    }),
  },
});
const generateAndStoreVideo = async (
  modelId: string,
  options: GenerationOptions,
  media: MediaGeneration
): Promise<{ fileId: string; prompt: string; videoUrl: string }> => {
  const isGoogleModel =
    modelId.startsWith("google/") || modelId.includes("gemini");
  log.debug({ modelId }, "generateVideo: resolved model");
  const { video } = await generateVideo(
    videoRequest(modelId, options, media.modelProvider, isGoogleModel)
  );
  const hasVideo = Boolean(video);
  if (!hasVideo) {
    throw new Error("No video generated");
  }
  // Provider usage is billable even if the subsequent storage upload fails.
  media.costAccumulator.addAPICost("generateVideo", COST_CENTS);
  const buffer = Buffer.from(video.uint8Array);
  const uploadArguments = [
    `generated-video-${Date.now()}.${resolveVideoExtension(video.mediaType)}`,
    buffer,
    video.mediaType,
  ] as const;
  const uploaded = await media.storeFile(...uploadArguments);
  log.info(
    { modelId, ms: Date.now() - options.startMs, videoUrl: uploaded.url },
    "generateVideo: success"
  );
  return {
    fileId: uploaded.fileId,
    prompt: options.prompt,
    videoUrl: uploaded.url,
  };
};
const throwVideoFailure = (
  error: unknown,
  startMs: number,
  selectedModel?: string
): never => {
  const errorMessage = error instanceof Error ? error.message : "";
  const isUnsupportedVideoGateway = errorMessage.includes(
    "does not support video models"
  );

  log.error(
    {
      error:
        error instanceof Error
          ? { message: error.message, name: error.name }
          : error,
      ms: Date.now() - startMs,
      selectedModel,
    },
    "generateVideo: failure"
  );

  if (isUnsupportedVideoGateway) {
    throw new Error(
      "Video generation is not available for the active gateway.",
      { cause: error }
    );
  }

  throw error;
};

export const generateVideoTool = defineTool({
  description:
    "Generate a short video clip from a text prompt. Use this when the user asks to create, make, or generate a video.",
  execute: async (
    { prompt, aspectRatio, durationSeconds }: Input,
    context: MediaContext
  ) =>
    await withMediaGeneration(context, async (media) => {
      const options = {
        abortSignal: context.abortSignal,
        aspectRatio: aspectRatio ?? DEFAULT_ASPECT_RATIO,
        durationSeconds: durationSeconds ?? DEFAULT_DURATION_SECONDS,
        prompt,
        startMs: Date.now(),
      };
      log.info(
        {
          aspectRatio: options.aspectRatio,
          durationSeconds: options.durationSeconds,
          promptLength: prompt.length,
          selectedModel: media.selectedModel,
        },
        "generateVideo: start"
      );
      try {
        const hasModelProvider = Boolean(media.modelProvider);
        if (!hasModelProvider) {
          throw new Error("Video generation requires model provider context.");
        }
        const modelId = await resolveVideoModel(
          media.modelProvider,
          media.selectedModel
        );
        return validateToolOutput(
          generateVideoResult,
          await generateAndStoreVideo(modelId, options, media)
        );
      } catch (error) {
        return throwVideoFailure(error, options.startMs, media.selectedModel);
      }
    }),
  inputSchema: generateVideoInput,
  toModelOutput: toolResultToModelOutput,
});
