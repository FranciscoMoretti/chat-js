import type { ToolContext } from "eve/tools";
import {
  eveGeneratedFileUploader,
  withConversationFile,
} from "@/chatjs/shared/chat/generated-files";
import { createEveToolCost } from "./tool-cost";
import { eveToolModelProvider } from "./tool-models";
import { executeWithToolUsage } from "@/lib/eve/tool-usage";
import type { ToolOutput } from "@/lib/eve/tool-result";
import type { FileUploader } from "@/chatjs/shared/chat/generated-files";

export type MediaContext = Readonly<
  Pick<ToolContext, "abortSignal" | "session" | "toolName" | "callId">
>;

export interface MediaGeneration {
  readonly costAccumulator: ReturnType<typeof createEveToolCost>;
  readonly modelProvider: typeof eveToolModelProvider;
  readonly selectedModel?: string;
  readonly readFile: (key: string) => Promise<Buffer>;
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
      readFile: async (key) =>
        await withConversationFile(context, key, async ({ read }) => {
          context.abortSignal.throwIfAborted();
          const file = await read();
          return Buffer.from(await file.arrayBuffer());
        }),
      storeFile: async (filename, body, contentType) => {
        try {
          return await upload(filename, body, contentType);
        } catch {
          return usage.fail();
        }
      },
    });
  });
