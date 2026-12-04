import type { ComponentType } from "react";
import type { UiToolName } from "@/lib/ai/types";
import { Wrench } from "@/components/app-icons";

import { composerTools } from "@/integrations/tools/composer";
import { installedToolNames } from "@/integrations/tools/catalog";

export const getToolDisplay = (
  tool: UiToolName,
  available: ReadonlySet<string> = installedToolNames
):
  | {
      icon: ComponentType;
      name: string;
      shortName: string;
    }
  | undefined =>
  available.has(tool)
    ? (composerTools[tool] ?? { icon: Wrench, name: tool, shortName: tool })
    : undefined;
