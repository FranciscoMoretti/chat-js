import { resolveAgentCapabilities } from "./agent-capabilities";
import { applications } from "./applications";
import type { Application } from "./define-application";
import type { AppPlugins } from "./infrastructure";
import { resolveInfrastructure } from "./infrastructure";
import { targetPlugins } from "./installation";
import type { InstallationSelection } from "./installation";

export const isBoardSync = (id: string) =>
  applications.board.optional.some(
    (item) => item.id === id && "syncProvider" in item
  );

// Callers parse at their input boundary. Only selection is editable and
// serialized. Distribution describes the files installed for that selection.
export const resolveProject = (
  selection: InstallationSelection,
  plugins?: AppPlugins
) => {
  const id = selection.app?.kind ?? "chat";
  const descriptor: Application = applications[id];
  const distribution = {
    ...selection,
    plugins: [...selection.plugins, ...targetPlugins(selection)],
  };
  const infrastructure = resolveInfrastructure(selection, plugins);
  const capabilities = resolveAgentCapabilities(id, distribution);
  const issues = [
    ...infrastructure.issues,
    ...capabilities.excluded.map(({ id: item, issue }) => `${item}: ${issue}`),
  ];
  // Board owns sync. Only the worker project can install EVE modules.
  const workerItems = infrastructure.channelOnly
    ? [
        ...(selection.channels ?? []),
        ...(selection.eve ?? []).filter((source) => !isBoardSync(source)),
        ...(selection.agent ? ["agent settings"] : []),
      ]
    : [];
  if (workerItems.length > 0) {
    issues.push(
      `Configure ${workerItems.join(", ")} in the worker project or choose Board’s own worker.`
    );
  }
  return {
    issues,
    id,
    descriptor,
    selection,
    distribution,
    infrastructure,
    workerItems,
    capabilities: infrastructure.channelOnly
      ? {
          ...capabilities,
          selected: capabilities.selected.filter(isBoardSync),
          required: [],
          native: [],
        }
      : capabilities,
  };
};
