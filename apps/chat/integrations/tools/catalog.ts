import { nativeToolControls } from "@/chatjs/generated/installed";
import { toolDefinitions } from "./definitions";
import {
  installedToolNames as registeredToolNames,
  installedSelectableToolNames,
} from "@/chatjs/generated/installed-tools";

export const nativeMenuTools: readonly string[] = nativeToolControls;
export const installedToolNames: ReadonlySet<string> = new Set([
  ...registeredToolNames,
  ...nativeToolControls,
  ...toolDefinitions.map((definition) => definition.name),
]);

// Display metadata does not itself grant selection or execution capabilities.
export const selectableToolNames: ReadonlySet<string> = new Set([
  ...installedSelectableToolNames,
  ...nativeToolControls,
  ...toolDefinitions
    .filter((definition) => definition.selectable === true)
    .map((definition) => definition.name),
]);
