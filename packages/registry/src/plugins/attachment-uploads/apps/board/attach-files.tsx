"use client";

import type { ComponentProps } from "react";
import type { BoardAttachmentControls } from "@/integrations/board/slots";
import { Paperclip } from "@/components/app-icons";
import { Button } from "@/components/ui/button";
import { useAttachmentPicker } from "@/chatjs/plugins/attachment-uploads/use-attachment-picker";
import { fileBatch } from "@/chatjs/plugins/attachment-uploads/file-batch";

export const AttachFiles = ({
  target,
  disabled,
  maxFiles,
  maxBytes,
  count,
  onFiles,
}: ComponentProps<typeof BoardAttachmentControls>) => {
  const picker = useAttachmentPicker({
    target,
    disabled,
    onFiles: (input) => {
      const batch = fileBatch(input, maxBytes, maxFiles - count);
      let error: string | undefined;
      if (batch.rejected.length > 0) {
        error = `Attachments must be between 1 byte and ${maxBytes / (1024 * 1024)} MB.`;
      } else if (batch.overflow) {
        error = `You can attach up to ${maxFiles} files.`;
      }
      onFiles(batch.files, error);
    },
  });
  return (
    <>
      <input {...picker.inputProps} aria-label="Select files" />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Attach files"
        disabled={disabled}
        onClick={() => {
          picker.open("");
        }}
      >
        <Paperclip />
      </Button>
    </>
  );
};
