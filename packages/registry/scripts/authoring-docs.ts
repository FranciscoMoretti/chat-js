import { readFile, writeFile } from "node:fs/promises";
import nodePath from "node:path";
import { format } from "oxfmt";
import ts from "typescript";
import { installationCatalog } from "../installation-catalog";
import { pluginDefinitionSchema } from "../metadata";
import { pluginEntries } from "../plugin-entry";
import type { PluginEntry } from "../plugin-entry";
import { renderApplicationIndex } from "./application-api-docs";
import { registryItems } from "../registry-items";

// Keep the prose authored in Blume. Generate API types and discovery rules from source.
const root = nodePath.resolve(import.meta.dir, "..");
const docs = nodePath.resolve(root, "../../apps/docs");

// A single CLI ID can have multiple app integrations, such as Search.
// File storage is documented against the Files SDK's own provider catalog.
const catalog = installationCatalog(registryItems);
const catalogs = {
  gateway: "gateways/overview",
  tool: "tools/overview",
  plugin: "plugins/overview",
  sandbox: "sandboxes/providers",
};
await Promise.all(
  Object.entries(catalogs).map(async ([kind, page]) => {
    const body = await readFile(nodePath.resolve(docs, `${page}.mdx`), "utf-8");
    const expected = new Set(
      catalog.flatMap(({ definition }) =>
        definition?.kind === kind ? [definition.id] : []
      )
    );
    const seen = new Set<string>();
    for (const table of body.split(/\n\s*\n/u)) {
      const [header, , ...rows] = table.trim().split("\n");
      const column = header
        .split("|")
        .findIndex((cell) => cell.trim() === "CLI ID");
      if (column === -1) {
        continue;
      }
      for (const row of rows) {
        const id = row.split("|")[column]?.trim().replaceAll("`", "");
        if (!id || !expected.has(id) || seen.has(id)) {
          throw new Error(`${page}.mdx: unknown or duplicate CLI ID in ${row}`);
        }
        seen.add(id);
      }
    }
    const missing = [...expected].filter((id) => !seen.has(id));
    if (missing.length) {
      throw new Error(
        `${page}.mdx: add CLI IDs to the catalog: ${missing.join(", ")}`
      );
    }
  })
);

const entry = nodePath.resolve(root, "authoring.ts");
const provider = nodePath.resolve(
  root,
  "../agent/next/chatjs/core/gateway/gateway-provider.ts"
);
const pages = await Promise.all(
  ["gateway", "tool", "sandbox", "plugin"].map(async (name) => {
    const path = nodePath.resolve(docs, `reference/registry/${name}.mdx`);
    return { name, path, body: await readFile(path, "utf-8") };
  })
);

// Resolve snippets against this checkout even before the package has been built.
const snippets = new Map<string, string>();
for (const { name, body } of pages) {
  const examples = [
    ...body.matchAll(
      /```ts title="(?<file>[^"]+\/item\.ts)"\n(?<code>[\s\S]*?)\n```/gu
    ),
  ];
  if (!examples.length) {
    throw new Error(`Missing item.ts example in ${name}`);
  }
  for (const [index, [, file, code]] of examples.entries()) {
    snippets.set(
      nodePath.resolve(root, `${index}-${file.replaceAll("/", "-")}`),
      code
    );
  }
}
const options: ts.CompilerOptions = {
  strict: true,
  noEmit: true,
  skipLibCheck: true,
  types: [],
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  paths: { "@chat-js/registry": [entry] },
};
const host = ts.createCompilerHost(options);
const readSource = host.readFile.bind(host);
host.readFile = (file) => snippets.get(file) ?? readSource(file);
const program = ts.createProgram([entry, ...snippets.keys()], options, host);
const diagnostics = ts.getPreEmitDiagnostics(program);
if (diagnostics.length) {
  throw new Error(ts.formatDiagnostics(diagnostics, host));
}
const checker = program.getTypeChecker();
const source = program.getSourceFile(entry);
const symbol = source && checker.getSymbolAtLocation(source);
if (!symbol) {
  throw new Error("Missing registry exports");
}
const blocks = new Map<string, string>();
await Promise.all(
  checker.getExportsOfModule(symbol).map(async (helper) => {
    if (!helper.name.startsWith("define")) {
      return;
    }
    const [signature] = checker.getTypeOfSymbol(helper).getCallSignatures();
    const [parameter] = signature.getParameters();
    const fields = checker
      .getTypeOfSymbol(parameter)
      .getProperties()
      .map((field) => {
        const type = checker.typeToString(
          checker.getTypeOfSymbol(field),
          undefined,
          ts.TypeFormatFlags.NoTruncation
        );
        // oxlint-disable-next-line eslint/no-bitwise -- TypeScript encodes optionality in a symbol bitmask.
        const optional = (field.getFlags() & ts.SymbolFlags.Optional) !== 0;
        return `${field.name}${optional ? "?" : ""}: ${type.replaceAll(" | undefined", "")};`;
      });
    const name = helper.name.slice("define".length);
    const result = await format(
      "options.ts",
      `interface ${name}Options {\n${fields.join("\n")}\n}`,
      { printWidth: 80 }
    );
    if (result.errors.length) {
      throw new Error(`Could not format ${helper.name}`);
    }
    blocks.set(`${helper.name} options`, result.code.trim());
  })
);
const runtime = ts.createSourceFile(
  provider,
  await readFile(provider, "utf-8"),
  ts.ScriptTarget.Latest
);
const contract = runtime.statements.find(ts.isInterfaceDeclaration);
if (!contract || contract.name.text !== "GatewayProvider") {
  throw new Error("Missing GatewayProvider");
}
blocks.set("GatewayProvider", contract.getText(runtime));

const stale: string[] = [];
const purposes: Record<PluginEntry, string> = {
  "tool-ui.ts": "Renderer and composer for a declared native EVE tool",
  "markdown.ts": "Declared Streamdown providers",
  "tool-results.ts": "Ordered presenters for dynamic tool results",
  "router.ts": "tRPC router from `createTRPCRouter`",
  "instrumentation.ts": "Startup hook (`InstrumentationRegistration`)",
  "conversation/projects.ts":
    "Project membership and history (`ProjectSelection`)",
  "conversation/lifecycle.ts":
    "Callbacks, predicates and ownership claims (`ChatServerIntegration`)",
  "auth/signed-out.tsx": "Signed-out screen",
  "auth/session-profile.ts":
    "Native `SessionProfile` with a declared `sessionAuthenticator`",
  "cleanup.ts": 'Bounded cleanup (`CleanupTask["run"]`)',
  "billing.ts": "Admission and transactional debits (`UsageBilling`)",
  "auth/provider.ts": "Better Auth configuration (`AuthenticationIntegration`)",
  "navigation.ts": "Whether the app handles modified navigation",
  "auth/form.tsx": "Authentication form wrapper",
  "auth/sign-out.ts": "Sign-out handler",
  "board/agent-runtime.ts":
    "Named agent routing, profile configuration and EVE wake path (`BoardAgentRuntime`)",
  "conversation/uploads.ts": "Attachment handling",
  "conversation/model-visibility.ts": "Model picker visibility",
  "configuration-schema.ts": "Defaults and validation in `ai.tools`",
  "conversation/turn-models.ts":
    "Model picker with optional selection and recovery callbacks (`TurnModelContribution`)",
  "conversation/submit.ts": "Optional turn behavior (`TurnContribution`)",
  "conversation/create.ts":
    "Creation and saved requests (`CreationContribution`)",
};
const reference = nodePath.resolve(docs, "reference/plugin-api.mdx");
const contents = await readFile(reference, "utf-8");
// Type-checking item.ts snippets cannot catch stale hand-written plugin.json.
for (const [page, body] of [
  [reference, contents],
  [
    "plugins/build.mdx",
    await readFile(nodePath.resolve(docs, "plugins/build.mdx"), "utf-8"),
  ],
] as const) {
  for (const [, json] of body.matchAll(
    /```json\n(?<descriptor>[\s\S]*?)\n```/gu
  )) {
    const example: unknown = JSON.parse(json);
    if (
      example !== null &&
      typeof example === "object" &&
      "kind" in example &&
      example.kind === "plugin"
    ) {
      const result = pluginDefinitionSchema.safeParse(example);
      if (!result.success) {
        throw new Error(
          `Invalid plugin descriptor in ${page}: ${result.error.message}`
        );
      }
    }
  }
}
const contractsPath = nodePath.resolve(
  root,
  "../../apps/chat/chatjs/core/chat/contracts.ts"
);
const contracts = ts.createSourceFile(
  contractsPath,
  await readFile(contractsPath, "utf-8"),
  ts.ScriptTarget.Latest
);
const lifecycle = contracts.statements.find(
  (statement): statement is ts.InterfaceDeclaration =>
    ts.isInterfaceDeclaration(statement) &&
    statement.name.text === "ChatServerIntegration"
);
if (!lifecycle) {
  throw new Error("Missing ChatServerIntegration");
}
const serverSlots = await readFile(
  nodePath.resolve(docs, "reference/slots/server.mdx"),
  "utf-8"
);
const slotSection =
  serverSlots.split("## Slot contracts")[1]?.split("\n## ")[0] ?? "";
const documented = [...slotSection.matchAll(/^\| `(?<slot>\w+)` \|/gmu)]
  .map((match) => match.groups?.slot ?? "")
  .toSorted();
const expected = lifecycle.members
  .map((member) => member.name?.getText(contracts) ?? "")
  .toSorted();
if (documented.join(",") !== expected.join(",")) {
  throw new Error(
    `Update the slot contracts in reference/slots/server.mdx. Expected ${expected.join(", ")}. Found ${documented.join(", ")}.`
  );
}
const rows = pluginEntries.map(({ file, exports: names, app, composition }) => {
  const symbols = names.map((name) => `\`${name}\``).join(", ");
  return [
    `\`${file}\``,
    symbols,
    app === undefined ? "Web" : app.charAt(0).toUpperCase() + app.slice(1),
    composition,
    purposes[file],
  ].join(" | ");
});
const table = [
  "| Entry point | Export | Scope | Composition | Purpose |",
  "| --- | --- | --- | --- | --- |",
  "| `<surface>.slots.tsx` | Named components | Web | contribute | [App slots by export name](/reference/slots/client#named-slot-modules) |",
  ...rows.map((row) => `| ${row} |`),
].join("\n");
const marker = /^\| Entry point \|[^\n]*(?:\n\|[^\n]*)*/mu;
if (!marker.test(contents)) {
  throw new Error("Missing plugin entry table");
}
const updated = contents.replace(marker, table);
const apiPath = nodePath.resolve(docs, "reference/application-apis.mdx");
const apiPage = await readFile(apiPath, "utf-8");
const { code: index, errors: indexErrors } = await format(
  apiPath,
  await renderApplicationIndex(apiPage),
  { printWidth: 80, proseWrap: "never" }
);
if (indexErrors.length) {
  throw new Error("Invalid application API reference");
}
if (index !== apiPage) {
  if (process.argv.includes("--check")) {
    stale.push("application API index");
  } else {
    await writeFile(apiPath, index);
  }
}
if (updated !== contents) {
  if (process.argv.includes("--check")) {
    stale.push("plugin entries");
  } else {
    await writeFile(reference, updated);
  }
}

await Promise.all(
  pages.map(async ({ name, path, body }) => {
    const next = body.replaceAll(
      /```ts title="(?<title>define\w+ options|GatewayProvider)"\n[\s\S]*?\n```/gu,
      (_match, title: string) => {
        const block = blocks.get(title);
        if (block === undefined) {
          throw new Error(`Unknown or repeated API reference: ${title}`);
        }
        blocks.delete(title);
        return `\`\`\`ts title="${title}"\n${block}\n\`\`\``;
      }
    );
    if (next === body) {
      return;
    }
    if (process.argv.includes("--check")) {
      stale.push(name);
    } else {
      await writeFile(path, next);
    }
  })
);
if (blocks.size) {
  throw new Error(`Missing API reference for ${[...blocks.keys()].join(", ")}`);
}
if (stale.length) {
  throw new Error(
    `Stale API reference for ${stale.join(", ")}. Run bun docs:authoring.`
  );
}
