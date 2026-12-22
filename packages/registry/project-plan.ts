import { resolveAgentCapabilities } from "./agent-capabilities";
import { applications } from "./applications";
import type { Application } from "./define-application";
import { resolveInfrastructure } from "./infrastructure";
import { targetPlugins } from "./installation";
import type { InstallationSelection } from "./installation";
import { distributeReports, threadReportTools } from "./report-capabilities";

// Callers parse at their input boundary. Only selection is editable and
// serialized. Distribution describes the files installed for that selection.
export const resolveProject = (selection: InstallationSelection) => {
  const id = selection.app?.kind ?? "chat";
  const descriptor: Application = applications[id];
  const distribution = distributeReports(
    {
      ...selection,
      plugins: [...selection.plugins, ...targetPlugins(selection)],
    },
    descriptor.reports
  );
  const capabilities = resolveAgentCapabilities(id, distribution);
  const infrastructure = resolveInfrastructure(selection);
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
    reportTools:
      descriptor.reports === "thread"
        ? threadReportTools(selection.eve ?? [])
        : [],
    infrastructure,
    capabilities,
  };
};
