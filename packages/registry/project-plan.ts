import { resolveAgentCapabilities } from "./agent-capabilities";
import { applications } from "./applications";
import type { Application } from "./define-application";
import type { AppPlugins } from "./infrastructure";
import { resolveInfrastructure } from "./infrastructure";
import { targetPlugins } from "./installation";
import type { InstallationSelection } from "./installation";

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
  const capabilities = resolveAgentCapabilities(id, distribution);
  const infrastructure = resolveInfrastructure(selection, plugins);
  const issues = [
    ...infrastructure.issues,
    ...capabilities.excluded.map(({ id: item, issue }) => `${item}: ${issue}`),
  ];
  return {
    issues,
    id,
    descriptor,
    selection,
    distribution,
    infrastructure,
    capabilities,
  };
};
