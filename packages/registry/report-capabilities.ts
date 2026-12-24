import { toolItems } from "./src/tools/catalog";
import type { Application } from "./define-application";
import type { InstallationSelection } from "./installation";

// Report delivery requires a trusted source and the destination's execution identity.
export const researchSource = "@chatjs/deep-research";
interface ReportProducer {
  source: string;
  tool: string;
  publication: {
    contractVersion: 1;
    format: "report";
    executionIdentities: readonly ("user" | "service")[];
  };
}
const producers: readonly ReportProducer[] = toolItems.flatMap((item) => {
  const source = `@chatjs/${item.name}`;
  const { publication, tools } = item.meta.chatjs;
  if (source !== researchSource || !publication) {
    return [];
  }
  return tools.flatMap((entry) =>
    entry.workflow ? [{ source, tool: entry.toolExport, publication }] : []
  );
});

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
