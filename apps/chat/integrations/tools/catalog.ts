import { toolDefinitions } from "./definitions";
import {
  installedToolNames as registeredToolNames,
  installedSelectableToolNames,
} from "@/chatjs/generated/installed-tools";

export const installedToolNames: ReadonlySet<string> = new Set([
  ...registeredToolNames,
  ...toolDefinitions.map((definition) => definition.name),
]);

// Display metadata does not itself grant selection or execution capabilities.
export const selectableToolNames: ReadonlySet<string> = new Set([
  ...installedSelectableToolNames,
  ...toolDefinitions
    .filter((definition) => definition.selectable === true)
    .map((definition) => definition.name),
]);
