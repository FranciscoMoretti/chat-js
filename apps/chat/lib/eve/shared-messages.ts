import { isNonEmptyString } from "@/lib/is-non-empty-string";
import type {
  EveMessage,
  EveMessagePart,
  SessionStreamEvent,
} from "eve/client";
import type {
  ReadonlyEveMessage,
  ReadonlyEveMessageMetadata,
  ReadonlyEveMessagePart,
} from "@/lib/eve/readonly-message-types";
import { conversationOf } from "eve/client";
import { eveMessageTool, eveToolMetadata } from "./message-tool-selection";
import type { ToolOutput } from "./tool-result";
import { hasEveToolReceipt, toolOutputSchema } from "./tool-result";
import { projectEveMessageDisplay } from "./message-display";
import type { EveMessageDisplayReceipt } from "./message-display";
import {
  recordedResponseModel,
  responseModelReferences,
} from "./response-model";

export type ResolveToolFile = (part: {
  readonly name: string;
  readonly callId: string;
  readonly output: unknown;
}) => string | undefined;

const isToolRecord = (
  value: ToolOutput
): value is Readonly<Record<string, ToolOutput | undefined>> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

interface SharedEveMessage {
  id: string;
  parts: EveMessagePart[];
  role: EveMessage["role"];
  metadata?:
    | (ReadonlyEveMessageMetadata & {
        custom: ReturnType<typeof eveToolMetadata>;
        modelId?: undefined;
      })
    | (ReadonlyEveMessageMetadata & { modelId: string; custom?: undefined });
}

/**
 * Keep visible tool content, never the owner's approval or runtime identities.
 * @param {ReadonlyNativeSurface<EveDynamicToolPart>} part - Native tool state whose display content may be shared.
 * @returns {EveMessagePart} A display part with approval IDs and receipt-only identities removed.
 */
const sharedTool = (
  part: Extract<ReadonlyEveMessagePart, { type: "tool" }>,
  resolveFile?: ResolveToolFile
): EveMessagePart => {
  const base = {
    type: "tool" as const,
    callId: part.callId,
    name: part.name,
    label: part.label,
    kind: part.kind,
    stepIndex: 0,
  };
  if (part.state === "streaming") {
    return { ...base, state: "streaming", inputText: part.inputText };
  }
  const publicPart = {
    ...base,
    state: part.state,
    input: part.input,
    output: part.output,
    error:
      part.error === undefined
        ? undefined
        : {
            code: part.error.code,
            message: part.error.message,
          },
  };
  if (part.state !== "completed" || !hasEveToolReceipt(part.output)) {
    return publicPart;
  }
  const result = toolOutputSchema.safeParse(part.output);
  if (!result.success) {
    return {
      ...base,
      input: part.input,
      state: "failed",
      error: {
        code: "unavailable_shared_result",
        message: "This tool result is unavailable in the shared conversation.",
      },
    };
  }
  const receipt = result.data;
  const { output } = receipt;
  if (receipt.status === "success" && isToolRecord(output)) {
    const fileId = resolveFile?.({
      name: part.name,
      callId: part.callId,
      output,
    });
    if (fileId !== undefined || "publishedFile" in output) {
      const clean = { ...output };
      if ("publishedFile" in clean) {
        delete clean.publishedFile;
      }
      receipt.output =
        fileId === undefined ? clean : { ...clean, publishedFile: { fileId } };
    }
  }
  return {
    ...base,
    input: part.input,
    state: "completed",
    output: receipt,
  };
};

const sharedEvePart = (
  part: ReadonlyEveMessagePart,
  resolveFile?: ResolveToolFile
): EveMessagePart[] => {
  if (part.type === "text" || part.type === "reasoning") {
    return [{ state: part.state, text: part.text, type: part.type }];
  }
  if (part.type === "file") {
    return [
      {
        filename: part.filename,
        mediaType: part.mediaType,
        size: part.size,
        type: "file",
        url: part.url,
      },
    ];
  }
  if (part.type === "tool") {
    const parts: EveMessagePart[] = [sharedTool(part, resolveFile)];
    if (part.interaction?.request.kind === "question") {
      parts.push({ type: "text", text: part.interaction.request.prompt });
      const { answer } = part.interaction;
      const text =
        answer?.text ??
        part.interaction.request.options?.find(
          (option) => option.id === answer?.optionId
        )?.label;
      if (text !== undefined) {
        parts.push({
          type: "text",
          text: `Response: ${text}`,
        });
      }
    }
    return parts;
  }
  // Connection challenges can contain owner-only authorization URLs and codes.
  return [{ text: "An account connection was requested.", type: "text" }];
};

const sharedEveMessages = (
  events: readonly SessionStreamEvent[],
  receipts: readonly EveMessageDisplayReceipt[] = [],
  resolveFile?: ResolveToolFile
): SharedEveMessage[] => {
  let state = conversationOf(events);
  state = projectEveMessageDisplay(state, events, receipts);
  const models = responseModelReferences(events);
  return state.messages.map((message: ReadonlyEveMessage): SharedEveMessage => {
    const modelId =
      message.role === "assistant"
        ? recordedResponseModel(models, message.metadata)
        : undefined;
    const selectedTool =
      message.role === "user" ? (eveMessageTool(message) ?? "") : "";
    return {
      ...(selectedTool === ""
        ? {}
        : { metadata: { custom: eveToolMetadata(selectedTool) } }),
      ...(isNonEmptyString(modelId) ? { metadata: { modelId } } : {}),
      id: message.id,
      parts: message.parts.flatMap((part) => sharedEvePart(part, resolveFile)),
      role: message.role,
    };
  });
};
export { sharedEveMessages, sharedEvePart };
