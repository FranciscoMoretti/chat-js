"use client";

import type { ReactNode } from "react";
import { defineSlot } from "@/chatjs/core/ui/slots";

/** A display reference, not an access grant. URLs retain their server authorization. */
export interface FileReference {
  readonly fileId?: string;
  readonly url: string;
  readonly name: string;
  /** A MIME type, or a family such as image/* when the producer omits the subtype. */
  readonly mediaType: string;
}

export interface FileViewerProps {
  readonly file: FileReference;
  /** Supply a custom trigger, such as a button over an attachment thumbnail. */
  readonly renderTrigger?: (open: () => void) => ReactNode;
  /** Let the originating surface pause playback before a viewer opens. */
  readonly onOpen?: () => void;
}

export const FileViewerActions = defineSlot<FileViewerProps>();
