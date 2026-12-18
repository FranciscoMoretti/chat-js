import { readFile, writeFile } from "node:fs/promises";
import nodePath from "node:path";
import { format } from "oxfmt";
import ts from "typescript";
import { installationCatalog } from "../installation-catalog";
import { registryItems } from "../registry-items";

// Keep the prose authored in Blume. Only replace the named TypeScript fences.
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
