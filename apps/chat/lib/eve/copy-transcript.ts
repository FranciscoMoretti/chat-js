import type { ResolveToolFile } from "./shared-messages";
import { z } from "zod";
import { activeTurn, idle, session, turns } from "eve/events";
import { conversationOf } from "eve/client";
import { EveForkBoundaryError } from "./fork-boundary-error";
import { isNonEmptyString } from "@/lib/is-non-empty-string";

import type { EveMessageDisplayReceipt } from "./message-display";
import type { SessionStreamEvent } from "eve/client";
import { FILES_PATH, isFileStorageKey, keyFromFileUrl } from "@/lib/file-url";
import { eveMessageTool, eveToolMetadata } from "./message-tool-selection";
import type { EveCopySeed } from "./copy-seed";
import type {
  ReadonlyEveMessagePart,
  ReadonlyEveMessageMetadata,
} from "./readonly-message-types";
import { sharedEveMessages } from "./shared-messages";

type Seed = EveCopySeed;
type UserPart = Extract<
  Seed["messages"][number],
  { role: "user" }
>["parts"][number];
type AssistantPart = Extract<
  Seed["messages"][number],
  { role: "assistant" }
>["parts"][number];
const toolInput = z.record(z.string(), z.json());
const MIN_FILE_URL_LENGTH = 1;
const EMPTY_CONTENT_LENGTH = 0;

const RESOURCE_TOKEN = /[^\s<>()"'`[\]]+/gu;
const SENTENCE_END = /[.,;:!?]+$/u;
class EveCopyNotReadyError extends Error {
  public constructor() {
    super(
      "Wait for the conversation to finish successfully before copying it."
    );
    this.name = "EveCopyNotReadyError";
  }
}

const settledText = (
  part: Extract<ReadonlyEveMessagePart, { type: "text" }>
): Extract<UserPart, { type: "text" }>[] => {
  if (part.state === "streaming") {
    throw new EveCopyNotReadyError();
  }
  return part.text.trim() ? [{ type: "text", text: part.text }] : [];
};

const settledTool = (
  part: Extract<ReadonlyEveMessagePart, { type: "tool" }>
): Extract<AssistantPart, { type: "tool" }> => {
  const value = z.json().parse(part.input === undefined ? {} : part.input);
  const input = toolInput.safeParse(value);
  const tool = {
    type: "tool" as const,
    name: part.name,
    input: input.success ? input.data : { input: value },
  };
  if (part.state === "completed") {
    return { ...tool, output: z.json().parse(part.output) };
  }
  if (part.state === "failed" || part.state === "rejected") {
    const fallback =
      part.state === "failed" ? "Tool failed." : "Tool execution was denied.";
    const error = part.error?.message.trim();
    return { ...tool, error: isNonEmptyString(error) ? error : fallback };
  }
  throw new EveCopyNotReadyError();
};

const visitStrings = (
  value: unknown,
  rewrite: (text: string, field?: string) => string,
  mutate = false,
  parentField?: string,

  seen: {
    readonly has: (value: object) => boolean;
    readonly add: (value: object) => unknown;
  } = new WeakSet<object>()
): void => {
  if (typeof value !== "object" || value === null) {
    return;
  }
  if (seen.has(value)) {
    return;
  }
  seen.add(value);
  for (const key of Object.keys(value)) {
    const item: unknown = Reflect.get(value, key);
    if (typeof item === "string") {
      const replacement = rewrite(
        item,
        Array.isArray(value) ? parentField : key
      );
      if (mutate) {
        Reflect.set(value, key, replacement);
      }
    } else {
      visitStrings(item, rewrite, mutate, key, seen);
    }
  }
};
const transformFileReferences = (
  text: string,
  replace: (key: string) => string
): string =>
  text.replaceAll(RESOURCE_TOKEN, (token) => {
    const candidate = token.replace(SENTENCE_END, "");
    if (!candidate.includes(FILES_PATH)) {
      return token;
    }
    let url: URL;
    try {
      url = new URL(candidate, "https://chatjs.local");
    } catch {
      return token;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return token;
    }
    const key = keyFromFileUrl(url.href);

    if (key !== null) {
      return replace(key) + token.slice(candidate.length);
    }
    return token;
  });
/** Collect authorized file references from a completed transcript. */
const eveCopyResources = (value: unknown): { fileKeys: string[] } => {
  const files = new Set<string>();
  visitStrings({ value }, (text, field) => {
    if ((field === "fileId" || field === "fileIds") && isFileStorageKey(text)) {
      files.add(text);
    }
    transformFileReferences(text, (key) => {
      files.add(key);
      return key;
    });
    return text;
  });
  return { fileKeys: [...files].toSorted() };
};
const copyUserSeedMessage = (message: {
  readonly role: string;
  readonly parts: readonly ReadonlyEveMessagePart[];
  readonly metadata?: ReadonlyEveMessageMetadata;
}): Seed["messages"][number] => {
  const selectedTool = eveMessageTool(message);
  return {
    role: "user",
    ...(selectedTool === null
      ? {}
      : { metadata: eveToolMetadata(selectedTool) }),
    parts: message.parts.flatMap((part): UserPart[] => {
      if (part.type === "text") {
        return settledText(part);
      }
      if (part.type === "file") {
        return [
          {
            type: "file",
            data: z.string().min(MIN_FILE_URL_LENGTH).parse(part.url),
            mediaType: part.mediaType,
            filename: part.filename,
          },
        ];
      }
      throw new Error("Unsupported shared user content.");
    }),
  };
};

const copyAssistantSeedMessage = (message: {
  readonly parts: readonly ReadonlyEveMessagePart[];
  readonly metadata?: ReadonlyEveMessageMetadata;
}): Seed["messages"][number] => ({
  role: "assistant",
  ...(isNonEmptyString(message.metadata?.modelId)
    ? { modelId: message.metadata.modelId }
    : {}),
  parts: message.parts.flatMap((part): AssistantPart[] => {
    if (part.type === "text") {
      return settledText(part);
    }
    if (part.type === "tool") {
      return [settledTool(part)];
    }
    return [];
  }),
});

/**
 * Prepares a sanitized completed transcript without model calls or storage access.
 * @param {readonly SessionStreamEvent[]} events - Ordered native events whose latest copy boundary must be waiting or completed.
 * @param {readonly EveMessageDisplayReceipt[]} receipts - Owner-scoped positive bindings for display-only selection metadata.
 * @param {string} beforeMessageId - Optional user message to replace; only the preceding transcript is seeded.
 * @returns {{ seed: Seed; resources: ReturnType<typeof eveCopyResources>; }} The seed, and application resources to allocate; incomplete content throws.
 */
const prepareEveCopyTranscript = (
  events: readonly SessionStreamEvent[],
  receipts: readonly EveMessageDisplayReceipt[] = [],
  beforeMessageId?: string,
  resolveFile?: ResolveToolFile
): {
  seed: Seed;
  resources: ReturnType<typeof eveCopyResources>;
} => {
  const { view } = conversationOf(events);
  const lastTurn = turns(view).at(-1);
  if (!idle(view) || activeTurn(view) || session(view).outcome === "failed") {
    throw new EveCopyNotReadyError();
  }
  const transcript = sharedEveMessages(events, receipts, resolveFile);
  const boundaryIndex =
    beforeMessageId === undefined
      ? transcript.length
      : transcript.findIndex((message) => message.id === beforeMessageId);
  if (
    beforeMessageId !== undefined &&
    (boundaryIndex < 0 || transcript[boundaryIndex]?.role !== "user")
  ) {
    throw new EveForkBoundaryError();
  }
  if (lastTurn && lastTurn.outcome !== "completed") {
    // Only a prefix ending before the interrupted turn is safe. In particular,
    // editing its prompt discards the stopped reply, while a full copy or a
    // later steering message could include partial output.
    const firstInput = events.find(
      (event) =>
        event.type === "delivery.consumed" &&
        event.data.turnId === lastTurn.turnId
    );
    if (
      firstInput?.type !== "delivery.consumed" ||
      boundaryIndex >
        transcript.findIndex(
          (message) => message.id === `${firstInput.data.deliveryId}:user`
        )
    ) {
      throw new EveCopyNotReadyError();
    }
  }
  const messages: Seed["messages"] = transcript
    .slice(0, boundaryIndex)
    .map(
      (message: {
        readonly id: string;
        readonly role: string;
        readonly parts: readonly ReadonlyEveMessagePart[];
        readonly metadata?: ReadonlyEveMessageMetadata;
      }): Seed["messages"][number] => {
        if (message.role === "user") {
          return copyUserSeedMessage(message);
        }
        return copyAssistantSeedMessage(message);
      }
    );
  if (
    beforeMessageId === undefined &&
    messages.every((message) => message.parts.length === EMPTY_CONTENT_LENGTH)
  ) {
    throw new EveCopyNotReadyError();
  }
  const seed: Seed = { messages };
  return {
    seed,
    resources: eveCopyResources(seed),
  };
};
export { EveCopyNotReadyError, eveCopyResources, prepareEveCopyTranscript };
