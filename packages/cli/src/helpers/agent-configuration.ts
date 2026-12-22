import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { agentOptions as standaloneDefaults } from "../../../agent/scaffold/agent.config";
import { agentConfigurationSchema } from "../../../registry/agent-configuration";

const approvalExpressions = {
  never: undefined,
  always: '() => "user-approval"',
  consequential:
    '({ toolAnnotations }) => toolAnnotations?.readOnlyHint === true ? "approved" : "user-approval"',
};

export const writeDisabledTools = async (
  cwd: string,
  disabledDefaultTools: readonly string[] | undefined
) => {
  if (disabledDefaultTools !== undefined && disabledDefaultTools.length > 0) {
    const toolsDirectory = path.join(cwd, "agent/tools");
    await mkdir(toolsDirectory, { recursive: true });
    await Promise.all(
      disabledDefaultTools.map(async (id) => {
        await writeFile(
          path.join(toolsDirectory, `${id.slice("tool/".length)}.ts`),
          'import { disableTool } from "eve/tools";\n\nexport default disableTool();\n',
          { flag: "wx" }
        );
      })
    );
  }
};

export const renderAgentConfiguration = (
  input: unknown,
  aiSource?: string,
  postgres = false
) => {
  const { approval, modelIds, disabledDefaultTools, ...options } =
    agentConfigurationSchema.parse(input ?? {});
  const approvalPolicy = approvalExpressions[approval];
  const settings =
    aiSource === undefined ? { ...standaloneDefaults, ...options } : options;
  const source = [
    'import type { defineAgent } from "eve";',
    "",
    ...(aiSource === undefined ? [] : [aiSource]),
    "export const agentOptions = {",
    ...(postgres
      ? ['  experimental: { workflow: { world: "@workflow/world-postgres" } },']
      : []),
    ...Object.entries(settings).map(
      ([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)},`
    ),
    ...(approvalPolicy === undefined ? [] : [`  approval: ${approvalPolicy},`]),
    "} satisfies Partial<Parameters<typeof defineAgent>[0]>;",
    "",
  ].join("\n");
  return { source, modelIds, disabledDefaultTools };
};

/** Keep the authored worker intact. Only its configuration and tool overrides vary. */
export const writeAgentConfiguration = async (
  cwd: string,
  input: unknown,
  {
    aiSource,
    postgres = false,
    modelPicker = false,
  }: {
    aiSource?: string;
    postgres?: boolean;
    modelPicker?: boolean;
  } = {}
): Promise<void> => {
  const { source, modelIds, disabledDefaultTools } = renderAgentConfiguration(
    input,
    aiSource,
    postgres
  );
  await writeFile(path.join(cwd, "agent.config.ts"), source);
  await writeDisabledTools(cwd, disabledDefaultTools);
  if (!modelPicker) {
    return;
  }
  const picker =
    modelIds !== undefined && modelIds.length > 0
      ? `modelIds: ${JSON.stringify(modelIds)}`
      : "";
  await mkdir(path.join(cwd, "integrations"), { recursive: true });
  await writeFile(
    path.join(cwd, "integrations/models.ts"),
    `/** Omit modelIds to use the gateway catalog. */
export const webModels: { readonly model?: string; readonly modelIds?: readonly string[] } = {${picker}};
`
  );
};
