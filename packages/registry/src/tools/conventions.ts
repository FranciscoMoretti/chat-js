import { mapToolFiles, toolEntries } from "../../item-conventions";

import sources from "../source-files.generated.json" with { type: "json" };

export { toolNames } from "../../item-conventions";

const composers = new Map(Object.entries(sources.composers));
type ToolId = keyof typeof sources.tools;
export const toolFiles = (id: ToolId) => mapToolFiles(id, sources.tools[id]);
export const singleTool = (id: ToolId, configKey?: string) =>
  toolEntries(id, sources.tools[id], configKey, composers.get(id));
