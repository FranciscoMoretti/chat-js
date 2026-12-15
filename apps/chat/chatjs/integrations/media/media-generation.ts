import { eveGeneratedFileUploader } from "@/chatjs/integrations/chat/generated-files";
import { createEveToolCost } from "./tool-cost";
import { eveToolModelProvider } from "./tool-models";
import { executeWithToolUsage } from "@/lib/eve/tool-usage";
import type { ToolOutput } from "@/lib/eve/tool-result";
import type { FileUploader } from "@/lib/file-storage";

export interface MediaContext {
  readonly abortSignal: Readonly<AbortSignal>;
  readonly session: {
    readonly id: string;
    readonly auth: {
      readonly current: {
        readonly attributes: Readonly<Record<string, unknown>>;
      } | null;
      readonly initiator: { readonly principalId: string } | null;
    };
  };
}

export interface MediaGeneration {
  readonly costAccumulator: ReturnType<typeof createEveToolCost>;
  readonly modelProvider: typeof eveToolModelProvider;
  readonly selectedModel?: string;
  readonly storeFile: FileUploader;
}

/** Settle provider costs even if saving the generated file fails. */
export const withMediaGeneration = async <Output extends ToolOutput>(
  context: MediaContext,
  generate: (media: MediaGeneration) => Promise<Output>
) =>
  await executeWithToolUsage(context, async (usage) => {
    const upload = eveGeneratedFileUploader(context);
    const selected = context.session.auth.current?.attributes.modelId;
    return await generate({
      costAccumulator: createEveToolCost(usage),
      modelProvider: eveToolModelProvider,
      selectedModel: typeof selected === "string" ? selected : undefined,
      storeFile: async (filename, body, contentType) => {
        try {
          return await upload(filename, body, contentType);
        } catch {
          return usage.fail();
        }
      },
    });
  });
