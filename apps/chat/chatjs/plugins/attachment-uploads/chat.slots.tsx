"use client";

import type { ComposerControlProps } from "@/components/composer/control";
import { AttachFilesControl, TakePhotoControl } from "./controls";

export const ComposerAttachments = (props: ComposerControlProps) => (
  <>
    <AttachFilesControl {...props} />
    <TakePhotoControl {...props} />
  </>
);
