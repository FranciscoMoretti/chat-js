import { missingToolConfiguration } from "./tool-configuration";
import { defineState } from "eve/context";

import type { UiToolName } from "@/lib/ai/types";
import { selectedEveTools } from "./selected-tools";

// Set only by turn.started. Approval/reconnect authentication must not change it.
const eveTurnTool = defineState<UiToolName | null>(
  "chatjs.turn-tool",
  () => null
);

const eveTurnAccount = defineState<boolean>("chatjs.turn-account", () => false);

const eveInstalledToolEnabled = (
  name: string,
  appStorageReady?: boolean
): boolean =>
  missingToolConfiguration(name, process.env, appStorageReady).length === 0;

/** Remote discovery only runs for signed-in, automatic turns. */
export const allowRemoteTools = (): boolean =>
  eveTurnAccount.get() && eveTurnTool.get() === null;

const filterEveTools = <T extends object>(
  tools: T,
  appStorageReady?: boolean
): Partial<T> => {
  const selected = selectedEveTools(eveTurnTool.get());
  const snapshot = { ...tools };
  const available: Partial<T> = {};
  for (const name of Reflect.ownKeys(snapshot)) {
    if (
      typeof name === "string" &&
      (!eveInstalledToolEnabled(name, appStorageReady) ||
        !eveTurnAccount.get() ||
        (selected && !selected.includes(name)))
    ) {
      continue;
    }
    // Keep spread's data-property semantics for symbols and special names.
    const descriptor = Object.getOwnPropertyDescriptor(snapshot, name);
    if (descriptor) {
      Object.defineProperty(available, name, descriptor);
    }
  }
  return available;
};
export { eveInstalledToolEnabled, eveTurnAccount, eveTurnTool, filterEveTools };
