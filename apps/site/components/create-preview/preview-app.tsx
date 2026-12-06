"use client";

import { ChatPreview } from "./chat-preview";
import { usePreviewDesignSystem } from "./design-system-context";
import { FactoryPreview } from "./factory-preview";
import { isBoardPreviewScene } from "./preview-capabilities";
import { PreviewModelPreference } from "./preview-runtime";
import { PreviewUiLibraryContext } from "./preview-ui-library";

export const PreviewApp = () => {
  const [{ item, base }] = usePreviewDesignSystem();
  return (
    <PreviewUiLibraryContext value={base === "radix" ? "radix" : "base"}>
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
