import path from "node:path";
import ts from "typescript";
import { pluginRoutes } from "../../../registry/plugin-entry";
import type { PluginDefinition } from "../../../registry/metadata";

const excluded = [
  "node_modules",
  ".next",
  ".output",
  ".git",
  "dist",
  "tests",
  "**/*.test.*",
  "**/*.spec.*",
  "chatjs",
  "agent",
];

const modulePath = (cwd: string, file: string, specifier: string) => {
  if (!specifier.startsWith(".") && !specifier.startsWith("@/")) {
    return null;
  }
  const local = specifier.startsWith(".")
    ? path.relative(cwd, path.resolve(path.dirname(file), specifier))
    : specifier.slice(2);
  return local.startsWith("..")
    ? null
    : `@/${local.replaceAll(path.sep, "/").replace(/\.[jt]sx?$/u, "")}`;
};

interface Binding {
  specifier: string;
  name: string;
}

const readBindings = (cwd: string, file: string, hints: readonly string[]) => {
  const source = ts.sys.readFile(file);
  if (source === undefined || !hints.some((hint) => source.includes(hint))) {
    return null;
  }
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const local = new Map<string, Binding>();
  const namespaces = new Map<string, string>();
  for (const node of ast.statements) {
    if (
      !ts.isImportDeclaration(node) ||
      !ts.isStringLiteral(node.moduleSpecifier) ||
      node.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword
    ) {
      continue;
    }
    const specifier = modulePath(cwd, file, node.moduleSpecifier.text);
    const bindings = node.importClause?.namedBindings;
    if (specifier === null || !bindings) {
      continue;
    }
    if (ts.isNamespaceImport(bindings)) {
      namespaces.set(bindings.name.text, specifier);
    } else {
      for (const item of bindings.elements) {
        if (!item.isTypeOnly) {
          local.set(item.name.text, {
            specifier,
            name: (item.propertyName ?? item.name).text,
          });
        }
      }
    }
  }
  const resolve = (node?: ts.Node) => {
    if (node && ts.isIdentifier(node)) {
      return local.get(node.text);
    }
    if (
      node &&
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression)
    ) {
      const specifier = namespaces.get(node.expression.text);
      if (specifier !== undefined) {
        return { specifier, name: node.name.text };
      }
    }
    return null;
  };
  return { ast, resolve, namespaces };
};

const requiredMounts = (cwd: string, plugins: readonly PluginDefinition[]) => {
  const required = new Map<string, Map<string, Set<string>>>();
  for (const plugin of plugins) {
    for (const { file: entry } of pluginRoutes(plugin)) {
      if (entry !== "app-ui.ts" && entry !== "layout-ui.ts") {
        continue;
      }
      const bindings = readBindings(
        cwd,
        path.join(cwd, "chatjs/plugins", plugin.id, entry),
        ["slots"]
      );
      if (!bindings) {
        continue;
      }
      const { ast, resolve } = bindings;
      const visit = (node: ts.Node): void => {
        if (ts.isCallExpression(node)) {
          const fn = resolve(node.expression);
          const target = resolve(node.arguments.at(0));
          if (
            fn?.specifier === "@/chatjs/core/ui/slots" &&
            fn.name === "slot" &&
            target
          ) {
            const exports =
              required.get(target.specifier) ?? new Map<string, Set<string>>();
            const ids = exports.get(target.name) ?? new Set<string>();
            ids.add(plugin.id);
            exports.set(target.name, ids);
            required.set(target.specifier, exports);
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(ast);
    }
  }
  return required;
};

// Treat forwarded bindings as possible mounts. Never reject an unfamiliar layout.
const accountForMounts = (
  cwd: string,
  file: string,
  hints: readonly string[],
  missing: ReturnType<typeof requiredMounts>
) => {
  const bindings = readBindings(cwd, file, hints);
  if (!bindings) {
    return;
  }
  const { ast, resolve, namespaces } = bindings;
  const forward = (node: ts.ExportDeclaration) => {
    if (
      !node.isTypeOnly &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const specifier = modulePath(cwd, file, node.moduleSpecifier.text);
      const names = specifier === null ? undefined : missing.get(specifier);
      if (!node.exportClause || !ts.isNamedExports(node.exportClause)) {
        names?.clear();
      } else {
        for (const item of node.exportClause.elements) {
          if (!item.isTypeOnly) {
            names?.delete((item.propertyName ?? item.name).text);
          }
        }
      }
    }
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) {
      return;
    }
    if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      forward(node);
      return;
    }
    if (
      ts.isPropertyAccessExpression(node) &&
      node.name.text === "useHasContent"
    ) {
      return;
    }
    const target = resolve(node);
    if (target) {
      missing.get(target.specifier)?.delete(target.name);
      return;
    }
    if (ts.isIdentifier(node)) {
      const specifier = namespaces.get(node.text);
      if (specifier !== undefined) {
        missing.get(specifier)?.clear();
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
};

export const missingPluginMounts = (
  cwd: string,
  plugins: readonly PluginDefinition[]
) => {
  const missing = requiredMounts(cwd, plugins);
  if (!missing.size) {
    return [];
  }
  const hints = [...missing.keys()].map((specifier) =>
    path.basename(specifier)
  );
  for (const file of ts.sys.readDirectory(
    cwd,
    [".ts", ".tsx", ".js", ".jsx"],
    excluded
  )) {
    accountForMounts(cwd, file, hints, missing);
    if ([...missing.values()].every((names) => !names.size)) {
      return [];
    }
  }
  return [...missing].flatMap(([specifier, names]) =>
    [...names].map(
      ([name, ids]) =>
        `${[...ids].join(", ")}: could not find <${name} /> in application code. Restore the typed mount from ${specifier} in your layout or verify your custom wrapper.`
    )
  );
};

export const warnMissingPluginMounts = (
  cwd: string,
  plugins: readonly PluginDefinition[],
  app: { readonly kind: string } | undefined
) => {
  if (app?.kind === "none") {
    return;
  }
  for (const warning of missingPluginMounts(cwd, plugins)) {
    process.stderr.write(`Warning: ${warning}\n`);
  }
};
