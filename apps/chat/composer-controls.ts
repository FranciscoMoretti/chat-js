import { toolControl } from "@/components/composer/tool-controls";
import { nativeMenuTools } from "@/integrations/tools/catalog";
import type { ComposerControl } from "@/components/composer/control";

export const composerControls: ComposerControl[] = [
  ...nativeMenuTools.map((name) => ({
    id: name,
    Component: toolControl(name),
  })),
  { Component: toolControl("generateImage"), id: "image" },
  { Component: toolControl("generateVideo"), id: "video" },
];
