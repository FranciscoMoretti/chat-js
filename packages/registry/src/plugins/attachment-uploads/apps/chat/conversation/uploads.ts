"use client";

import type {
  AttachmentUploadBehavior,
  AttachmentUploadInput,
  AttachmentUploadIntegration,
} from "@/chatjs/core/installation/contracts";

import { useEffect, useRef, useState } from "react";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";

import { attachmentPolicy } from "@/lib/eve/attachment-type";
import { useSession } from "@/providers/session-provider";

import { useAttachmentPicker } from "@/chatjs/plugins/attachment-uploads/use-attachment-picker";
import { uploadAttachment } from "../upload";
import { processFilesForUpload } from "../upload-prep";

const deliverFiles = async (
  files: readonly File[],
  attachmentCount: number,
  onUploaded: AttachmentUploadInput["onUploaded"],
  reportError: (message: string) => void
): Promise<void> => {
  try {
    const result = await processFilesForUpload(
      files,
      attachmentPolicy,
      attachmentCount
    );
    if (result.error !== undefined) {
      reportError(result.error);
    }
    for (const file of result.files) {
      try {
        // oxlint-disable-next-line eslint/no-await-in-loop -- Serialize uploads to preserve order and bound memory.
        const attachment = await uploadAttachment(file);
        onUploaded(attachment);
      } catch (error) {
        reportError(error instanceof Error ? error.message : "Upload failed.");
      }
    }
  } catch (error) {
    reportError(error instanceof Error ? error.message : "Upload failed.");
  }
};

export const useAttachmentUploads = ({
  onError,
  attachmentCount,
  onUploaded,
}: ReadonlyNativeSurface<AttachmentUploadInput>): AttachmentUploadBehavior => {
  const { data: session } = useSession();
  const [uploadQueue, setUploadQueue] = useState<string[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const reportError = (message: string): void => {
    setErrors((current) => [...current, message]);
    onError?.(message);
  };
  const lock = useRef(false);
  const currentCount = useRef(attachmentCount);
  useEffect((): void => {
    currentCount.current = attachmentCount;
  }, [attachmentCount]);
  const enqueue = async (files: readonly File[]): Promise<void> => {
    if (lock.current || files.length === 0) {
      return;
    }
    setErrors([]);
    if (!session?.user) {
      reportError("Sign in to attach files.");
      return;
    }
    lock.current = true;
    setUploadQueue(
      files.map((file: ReadonlyNativeSurface<File>): string => file.name)
    );
    await deliverFiles(
      files,
      currentCount.current,
      (attachment) => {
        currentCount.current += 1;
        onUploaded(attachment);
      },
      reportError
    ).finally(() => {
      lock.current = false;
      setUploadQueue([]);
    });
  };
  return {
    enabled: true,
    busy: uploadQueue.length > 0,
    uploadQueue,
    errors,
    enqueue,
  };
};

const attachmentUploads = {
  useUploads: useAttachmentUploads,
  usePicker: useAttachmentPicker,
} satisfies AttachmentUploadIntegration;

export default attachmentUploads;
