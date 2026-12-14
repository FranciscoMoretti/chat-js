"use client";

import { ChatPreview } from "./chat-preview";
import { usePreviewDesignSystem } from "./design-system-context";
import { FactoryPreview } from "./factory-preview";
import type { WebApplicationId } from "../../../../packages/registry/applications";
import type { ComponentType } from "react";
import { previewApplication } from "./preview-capabilities";
import { PreviewModelPreference } from "./preview-runtime";
import { PreviewUiLibraryContext } from "./preview-ui-library";
import { isUiBase } from "../../../../packages/registry/ui-bases";

const previews = {
  chat: () => (
    <PreviewModelPreference>
      <ChatPreview />
    </PreviewModelPreference>
  ),
  board: FactoryPreview,
} satisfies Record<WebApplicationId, ComponentType>;

export const PreviewApp = () => {
  const [{ item, base }] = usePreviewDesignSystem();
  const Preview = previews[previewApplication(item)];
  return (
    <PreviewUiLibraryContext value={isUiBase(base) ? base : "base"}>
      <Preview />
    </PreviewUiLibraryContext>
  );
};
