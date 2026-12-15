import type { toolNameSchema } from "@/chatjs/core/tools/tool-definition";

import { selectableToolNames } from "@/integrations/tools/selection";
import { z } from "zod";

type ToolName = z.infer<typeof toolNameSchema>;

const frontendToolsSchema = z.enum([...selectableToolNames]);

type UiToolName = z.infer<typeof frontendToolsSchema>;

export { frontendToolsSchema };
export type { ToolName, UiToolName };

export { toolNameSchema } from "@/chatjs/core/tools/tool-definition";
