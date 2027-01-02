import { mkdir, writeFile } from "node:fs/promises";
import { inlineOptions, nativeOptions } from "./portable-options";
import { standaloneModel } from "../../../agent/application.mts";
import path from "node:path";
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

const renderEntry = (
  settings: readonly string[],
  web: boolean,
  inheritGateway = false
) => {
  const fields = settings.join(",\n  ");
  return web
    ? `import type { defineAgent } from "eve";
${inheritGateway ? 'import { gatewayModelDefaults } from "../chatjs/providers/gateway-defaults";\n' : ""}
export const agentOptions = {
  ${fields},
} satisfies Partial<Parameters<typeof defineAgent>[0]>;
`
    : `import { defineAgent } from "eve";

export default defineAgent({
  ${fields},
});
`;
};

/** Keep the target's gateway settings and deployment configuration. */
export const applyPortableDefaults = (
  generated: string,
  fields: ReadonlyMap<string, string>,
  web: boolean
) => {
  const options = web ? nativeOptions(generated) : inlineOptions(generated);
  const settings = [...fields.values()];
  for (const property of options.properties) {
    if (
      property.name?.getText() === "experimental" ||
      (!fields.has("reasoning") &&
        property.name?.getText().replaceAll('"', "") === "reasoning")
    ) {
      settings.push(property.getText());
    }
  }
  return renderEntry(settings, web);
};

export const renderAgentConfiguration = (
  input: unknown,
  web = false,
  postgres = false
) => {
  const {
    approval,
    disabledDefaultTools,
    model,
    reasoning,
    defaultTools,
    ...rest
  } = agentConfigurationSchema.parse(input ?? {});
  const approvalPolicy = approvalExpressions[approval];
  const settings = {
    ...(reasoning !== "provider-default" && { reasoning }),
    ...(!defaultTools && { defaultTools }),
    ...rest,
  };
  const inheritGateway = web && model === undefined;
  const fields = [
    ...(postgres
      ? ['experimental: { workflow: { world: "@workflow/world-postgres" } }']
      : []),
    `model: ${inheritGateway ? "gatewayModelDefaults.defaultModel" : JSON.stringify(model ?? standaloneModel)}`,
    ...Object.entries(settings).map(
      ([key, value]) => `${key}: ${JSON.stringify(value)}`
    ),
    ...(approvalPolicy === undefined ? [] : [`approval: ${approvalPolicy}`]),
  ];
  const source = renderEntry(fields, web, inheritGateway);
  return { source, disabledDefaultTools };
};

export const writeAgentConfiguration = async (
  cwd: string,
  input: unknown,
  {
    web = false,
    postgres = false,
    channelOnly = false,
  }: {
    web?: boolean;
    postgres?: boolean;
    channelOnly?: boolean;
  } = {}
) => {
  const { source, disabledDefaultTools } = renderAgentConfiguration(
    input,
    web,
    postgres
  );
  if (channelOnly) {
    return;
  }
  await mkdir(path.join(cwd, "agent"), { recursive: true });
  await writeFile(
    path.join(cwd, web ? "agent/options.ts" : "agent/agent.ts"),
    source
  );
  await writeDisabledTools(cwd, disabledDefaultTools);
};
