/** Lifecycle, not edit permission. Files outside installation claims are application code. */
export type InstallationFileKind =
  | "application"
  | "source"
  | "generated"
  | "record";

export const installationRecordPaths = [
  "chatjs/agent-recipe.json",
  "chatjs/installed-source.json",
  "chatjs/installed-source-content.json",
  "chatjs/installed-dependencies.json",
  "chatjs/retained-plugin-schemas.json",
] as const;

const records = new Set<string>(installationRecordPaths);

export const installationFileKind = (
  file: string,
  sourcePaths: ReadonlySet<string>
): InstallationFileKind => {
  if (records.has(file)) {
    return "record";
  }
  if (file.startsWith("chatjs/generated/")) {
    return "generated";
  }
  if (
    file.startsWith("integrations/") ||
    file === "app.config.ts" ||
    file === "agent/options.ts" ||
    file === "lib/model-policy.ts" ||
    file === ".env.example"
  ) {
    return "application";
  }
  return sourcePaths.has(file) ? "source" : "application";
};
