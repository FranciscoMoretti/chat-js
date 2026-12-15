import sources from "../source-files.generated.json" with { type: "json" };

const composers = new Map(Object.entries(sources.composers));
type ToolId = keyof typeof sources.tools;
export const toolFiles = (id: ToolId) =>
  sources.tools[id].map((file) => ({
    path: `src/tools/${id}/${file}`,
    target: file.startsWith("agent/")
      ? `~/${file}`
      : `~/chatjs/tools/${id}/${file}`,
    type: "registry:file" as const,
  }));

export const toolNames = (id: string) => {
  const stem = id
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("");
  const key = stem.charAt(0).toLowerCase() + stem.slice(1);
  return {
    key,
    toolExport: `${key}Tool`,
    rendererExport: `${stem}Renderer`,
    availabilityExport: `${key}Availability`,
  };
};

// A bundle with several tools must map each named export explicitly.
export const singleTool = (id: ToolId, configKey?: string) => {
  const files = sources.tools[id];
  const names = toolNames(id);
  if (!files.includes("tool.ts")) {
    throw new Error(`Missing tool.ts for ${id}`);
  }
  if (configKey !== undefined && !files.includes("configuration-schema.ts")) {
    throw new Error(`Missing configuration-schema.ts for ${id}`);
  }
  return {
    ...(files.includes("configuration-schema.ts") && {
      config: { key: configKey ?? names.key },
    }),
    ...(files.includes("availability.ts") && {
      availabilityExport: names.availabilityExport,
    }),
    tools: [
      {
        composer: composers.get(id),
        toolExport: names.toolExport,
        ...(files.includes("renderer.tsx") && {
          rendererExport: names.rendererExport,
        }),
      },
    ],
  };
};
