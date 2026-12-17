import type { ComponentPropsWithRef, RefObject } from "react";
import type { DraftAttachment } from "@/lib/eve/draft";

/** Installed once; only filters the picker. Core retains catalog and eligibility. */
type ModelVisibility = (
  defaultEnabledIds: ReadonlySet<string>
) => ReadonlySet<string>;

/** Headless upload policy and delivery; callers own attachment state and UI. */
interface AttachmentUploadInput {
  readonly attachmentCount: number;
  readonly onError?: (message: string) => void;
  readonly onUploaded: (attachment: Readonly<DraftAttachment>) => void;
}

interface AttachmentUploadBehavior {
  readonly enabled: boolean;
  readonly busy: boolean;
  readonly uploadQueue: readonly string[];
  readonly errors: readonly string[];
  readonly enqueue: (files: readonly File[]) => Promise<void>;
}

interface AttachmentUploadIntegration {
  usePicker: (input: {
    target: RefObject<HTMLElement | null>;
    disabled: boolean;
    onFiles: AttachmentUploadBehavior["enqueue"];
  }) => {
    inputProps: ComponentPropsWithRef<"input">;
    open: (accept: string, capture?: "user" | "environment") => void;
  } | null;
  useUploads: (input: AttachmentUploadInput) => AttachmentUploadBehavior;
}

/** Optional startup registrations; core lifecycle runs independently. */
type InstrumentationRegistration = () => void | Promise<void>;
export type {
  ModelVisibility,
  AttachmentUploadBehavior,
  AttachmentUploadInput,
  AttachmentUploadIntegration,
  InstrumentationRegistration,
};
