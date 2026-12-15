import { defineState } from "eve/context";

import type { FileUIPart } from "ai";
import type { eveImageContext } from "./image-context";

// Only image references needed by the next tool call enter durable state.
export const eveToolImageContext = defineState<
  ReturnType<typeof eveImageContext>
>("chatjs.tool-image-context", () => ({
  attachments: [],
  lastGeneratedImage: null,
}));

/** Only the host may replace durable turn state. */
export const readToolImages = (): {
  readonly attachments: readonly Readonly<
    Pick<FileUIPart, "url" | "type" | "mediaType">
  >[];
  readonly lastGeneratedImage: Readonly<{
    imageUrl: string;
    name: string;
  }> | null;
} => eveToolImageContext.get();
