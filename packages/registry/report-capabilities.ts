import type { Application } from "./define-application";
import type { InstallationSelection } from "./installation";

// Only installed, first-party producers opt into automatic publication.
// A tool returning similar JSON does not grant itself access to a destination.
export const researchCapability = {
  source: "@chatjs/deep-research",
  tool: "deepResearch",
  publication: {
    contractVersion: 1,
    format: "report",
    executionIdentities: ["user", "service"],
  },
} as const;
interface ReportProducer {
  source: string;
  tool: string;
  publication: {
    contractVersion: 1;
    format: "report";
    executionIdentities: readonly ("user" | "service")[];
  };
}
const producers: readonly ReportProducer[] = [researchCapability];

export const threadReportTools = (
  selected: readonly string[],
  trusted = producers
) =>
  trusted
    .filter(
      ({ source, publication }) =>
        selected.includes(source) &&
        publication.executionIdentities.includes("service")
    )
    .map(({ tool }) => tool);

// Chat's distribution adds the account uploader and file card to the native
// workflow. Resolve at install time so the editable agent stays portable.
export const distributeReports = (
  selection: InstallationSelection,
  destination: Application["reports"],
  trusted = producers
) => {
  const { eve } = selection;
  if (destination !== "account" || !eve || eve.length === 0) {
    return selection;
  }
  const sources = trusted
    .filter(
      ({ source, publication }) =>
        eve.includes(source) && publication.executionIdentities.includes("user")
    )
    .map(({ source }) => source);
  if (!sources.length) {
    return selection;
  }
  const installed = new Set<string>(sources);
  return {
    ...selection,
    eve: eve.filter((id) => !installed.has(id)),
    tools: [...new Set([...selection.tools, ...sources])],
  };
};
