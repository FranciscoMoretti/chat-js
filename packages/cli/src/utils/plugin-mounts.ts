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
const slotModule =
  /(?:^|\/)(?<surface>(?:chat|board|account|layout)-slots|file-viewer-actions)(?:\.tsx?)?$/u;
const moduleName = (source: string) => slotModule.exec(source)?.groups?.surface;

const readBindings = (file: string) => {
  const source = ts.sys.readFile(file);
  if (
    source === undefined ||
    !(source.includes("-slots") || source.includes("file-viewer-actions"))
  ) {
    return null;
  }
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const local = new Map<string, string>();
  const namespaces = new Map<string, string>();
  for (const node of ast.statements) {
    if (
      !ts.isImportDeclaration(node) ||
      !ts.isStringLiteral(node.moduleSpecifier) ||
      node.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword
    ) {
      continue;
    }
    const surface =
      moduleName(node.moduleSpecifier.text) ??
      (node.moduleSpecifier.text === "@/chatjs/core/ui/slots"
        ? "slots"
        : undefined);
    if (surface === undefined) {
      continue;
    }
    const bindings = node.importClause?.namedBindings;
    if (!bindings) {
      continue;
    }
    if (ts.isNamespaceImport(bindings)) {
      namespaces.set(bindings.name.text, surface);
    } else {
      for (const item of bindings.elements) {
        if (!item.isTypeOnly) {
          local.set(
            item.name.text,
            `${surface}#${(item.propertyName ?? item.name).text}`
          );
        }
      }
    }
  }
  return { ast, local, namespaces };
};

const binding = (
  node: ts.Expression,
  { local, namespaces }: NonNullable<ReturnType<typeof readBindings>>
): string | undefined => {
  if (ts.isIdentifier(node)) {
    return local.get(node.text);
  }
  if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
    const surface = namespaces.get(node.expression.text);
    if (surface !== undefined) {
      return `${surface}#${node.name.text}`;
    }
  }
  return undefined;
};

const requiredMounts = (cwd: string, plugins: readonly PluginDefinition[]) => {
  const required = new Map<string, Set<string>>();
  for (const plugin of plugins) {
    for (const { file } of pluginRoutes(plugin)) {
      if (file !== "app-ui.ts" && file !== "layout-ui.ts") {
        continue;
      }
      const bindings = readBindings(
        path.join(cwd, "chatjs/plugins", plugin.id, file)
      );
      if (!bindings) {
        continue;
      }
      const visit = (node: ts.Node): void => {
        if (
          ts.isCallExpression(node) &&
          binding(node.expression, bindings) === "slots#slot"
        ) {
          const target = node.arguments.at(0);
          const name = target && binding(target, bindings);
          if (name !== undefined && !name.startsWith("slots#")) {
            const consumers = required.get(name) ?? new Set<string>();
            consumers.add(plugin.id);
            required.set(name, consumers);
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(bindings.ast);
    }
  }
  return required;
};

// Treat forwarded bindings as possible mounts. Never reject an unfamiliar layout.
const accountForMounts = (file: string, missing: Map<string, Set<string>>) => {
  const bindings = readBindings(file);
  if (!bindings) {
    return;
  }
  const { ast, local, namespaces } = bindings;
  const forwarded = (surface: string) => {
    for (const key of missing.keys()) {
      if (key.startsWith(`${surface}#`)) {
        missing.delete(key);
      }
    }
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) {
      return;
    }
    if (
      ts.isExportDeclaration(node) &&
      !node.isTypeOnly &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      slotModule.test(node.moduleSpecifier.text)
    ) {
      const surface = moduleName(node.moduleSpecifier.text);
      if (surface === undefined) {
        return;
      }
      if (!node.exportClause || !ts.isNamedExports(node.exportClause)) {
        forwarded(surface);
      } else {
        for (const item of node.exportClause.elements) {
          if (!item.isTypeOnly) {
            missing.delete(
              `${surface}#${(item.propertyName ?? item.name).text}`
            );
          }
        }
      }
      return;
    }
    if (
      ts.isPropertyAccessExpression(node) &&
      node.name.text === "useHasContent"
    ) {
      return;
    }
    if (ts.isIdentifier(node)) {
      const name = local.get(node.text);
      if (name !== undefined) {
        missing.delete(name);
      }
      const surface = namespaces.get(node.text);
      if (surface !== undefined) {
        if (ts.isPropertyAccessExpression(node.parent)) {
          missing.delete(`${surface}#${node.parent.name.text}`);
        } else {
          forwarded(surface);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
};

export const warnMissingPluginMounts = (
  cwd: string,
  plugins: readonly PluginDefinition[],
  app: { readonly kind: string } | undefined
) => {
  if (app?.kind === "none") {
    return;
  }
  const missing = requiredMounts(cwd, plugins);
  if (!missing.size) {
    return;
  }
  const files = ts.sys.readDirectory(
    cwd,
    [".ts", ".tsx", ".js", ".jsx"],
    excluded
  );
  for (const file of files) {
    accountForMounts(file, missing);
    if (!missing.size) {
      return;
    }
  }
  for (const [key, ids] of missing) {
    const [surface, name] = key.split("#");
    process.stderr.write(
      `Warning: ${[...ids].join(", ")}: could not find <${name} /> in application code. Restore the typed mount from @/components/${surface} in your layout or verify your custom wrapper.\n`
    );
  }
};
