"use client";

import { usePreviewDesignSystem } from "./design-system-context";
import { previewApplication } from "./preview-capabilities";
import { PreviewUiLibraryContext } from "./preview-ui-library";
import { isUiBase } from "../../../../packages/registry/ui-bases";

import { previews } from "./previews.generated";

export const PreviewApp = () => {
  const [{ item, base }] = usePreviewDesignSystem();
  const Preview = previews[previewApplication(item)];
  return (
    <PreviewUiLibraryContext value={isUiBase(base) ? base : "base"}>
      <Preview />
    </PreviewUiLibraryContext>
  );
};
