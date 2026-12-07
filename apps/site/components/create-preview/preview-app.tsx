"use client";

import { ChatPreview } from "./chat-preview";
import { usePreviewDesignSystem } from "./design-system-context";
import { FactoryPreview } from "./factory-preview";
import { isBoardPreviewScene } from "./preview-capabilities";
import { PreviewModelPreference } from "./preview-runtime";
import { PreviewUiLibraryContext } from "./preview-ui-library";
import { isUiBase } from "../../../../packages/registry/ui-bases";

export const PreviewApp = () => {
  const [{ item, base }] = usePreviewDesignSystem();
  return (
    <PreviewUiLibraryContext value={isUiBase(base) ? base : "base"}>
      {isBoardPreviewScene(item) ? (
        <FactoryPreview />
      ) : (
        <PreviewModelPreference>
          <ChatPreview />
        </PreviewModelPreference>
      )}
    </PreviewUiLibraryContext>
  );
};
