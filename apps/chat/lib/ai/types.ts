import { selectableToolNames } from "@/integrations/tools/catalog";
import { z } from "zod";

export const frontendToolsSchema = z.enum([...selectableToolNames]);
export type UiToolName = z.infer<typeof frontendToolsSchema>;
