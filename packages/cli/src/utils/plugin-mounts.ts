import path from "node:path";
import ts from "typescript";
import { hasPluginEntry } from "../../../registry/plugin-entry";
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
const slotModule = /(?:^|\/)chat-slots(?:\.tsx?)?$/u;

const readBindings = (file: string) => {
  const source = ts.sys.readFile(file);
  if (source === undefined || !source.includes("chat-slots")) {
    return null;
  }
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const local = new Map<string, string>();
  const namespaces = new Set<string>();
  for (const node of ast.statements) {
    if (
      !ts.isImportDeclaration(node) ||
      !ts.isStringLiteral(node.moduleSpecifier) ||
      !slotModule.test(node.moduleSpecifier.text) ||
      node.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword
    ) {
      continue;
    }
    const bindings = node.importClause?.namedBindings;
    if (!bindings) {
      continue;
    }
    if (ts.isNamespaceImport(bindings)) {
      namespaces.add(bindings.name.text);
    } else {
      for (const item of bindings.elements) {
        if (!item.isTypeOnly) {
          local.set(item.name.text, (item.propertyName ?? item.name).text);
        }
      }
    }
  }
  return { ast, local, namespaces };
};

const requiredMounts = (cwd: string, plugins: readonly PluginDefinition[]) => {
  const required = new Map<string, Set<string>>();
  for (const plugin of plugins) {
    if (!hasPluginEntry(plugin, "app-ui.ts")) {
      continue;
    }
    const bindings = readBindings(
      path.join(cwd, "chatjs/plugins", plugin.id, "app-ui.ts")
    );
    if (!bindings) {
      continue;
    }
    const { ast, local } = bindings;
    const visit = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "slot"
      ) {
        const target = node.arguments.at(0);
        if (target && ts.isIdentifier(target)) {
          const name = local.get(target.text);
          if (name !== undefined) {
            const consumers = required.get(name) ?? new Set<string>();
            consumers.add(plugin.id);
            required.set(name, consumers);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(ast);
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
      if (!node.exportClause || !ts.isNamedExports(node.exportClause)) {
        missing.clear();
      } else {
        for (const item of node.exportClause.elements) {
          if (!item.isTypeOnly) {
            missing.delete((item.propertyName ?? item.name).text);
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
      if (namespaces.has(node.text)) {
        if (ts.isPropertyAccessExpression(node.parent)) {
          missing.delete(node.parent.name.text);
        } else {
          missing.clear();
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
};

export const warnMissingChatMounts = (
  cwd: string,
  plugins: readonly PluginDefinition[],
  app: { readonly kind: string } | undefined
) => {
  if (app?.kind !== "chat") {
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
  for (const [name, ids] of missing) {
    process.stderr.write(
      `Warning: ${[...ids].join(", ")}: could not find <${name} /> in application code. Restore the typed mount from @/components/chat-slots in your layout or verify your custom wrapper.\n`
    );
  }
};
