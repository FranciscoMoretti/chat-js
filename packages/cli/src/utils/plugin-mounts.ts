import path from "node:path";
import ts from "typescript";
import { projectConfig } from "./project-imports";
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
  /(?:^|\/)(?<surface>integrations\/[^/]+\/slots)(?:\.tsx?)?$/u;
const moduleName = (source: string) =>
  source.endsWith("/chatjs/core/ui/slots")
    ? "slots"
    : slotModule.exec(source)?.groups?.surface;
const slotResolver = (cwd: string) => {
  const { options } = projectConfig(cwd);
  const prefixes = Object.keys(options.paths ?? {})
    .filter((key) => key !== "@/*")
    .map((key) => key.split("*")[0]);
  const resolve = (file: string, specifier: string) => {
    const direct = moduleName(specifier);
    if (
      direct !== undefined ||
      !prefixes.some((prefix) => specifier.startsWith(prefix))
    ) {
      return direct;
    }
    const resolved = ts.resolveModuleName(
      specifier,
      file,
      options,
      ts.sys
    ).resolvedModule;
    return (
      resolved &&
      moduleName(
        resolved.resolvedFileName.replaceAll("\\", "/").replace(/\.tsx?$/u, "")
      )
    );
  };
  return { resolve, prefixes };
};
type SlotResolver = ReturnType<typeof slotResolver>;

const readBindings = (
  file: string,
  { resolve, prefixes }: SlotResolver,
  proposed?: ReadonlyMap<string, string>
) => {
  const source = proposed?.get(file) ?? ts.sys.readFile(file);
  if (
    source === undefined ||
    !(
      source.includes("/slots") ||
      prefixes.some((prefix) => source.includes(prefix))
    )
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
    const surface = resolve(file, node.moduleSpecifier.text);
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

const requiredMounts = (
  cwd: string,
  plugins: readonly PluginDefinition[],
  resolver: SlotResolver,
  proposed?: ReadonlyMap<string, string>
) => {
  const required = new Map<string, Set<string>>();
  for (const plugin of plugins) {
    for (const { file } of pluginRoutes(plugin)) {
      if (file !== "app-ui.ts" && file !== "layout-ui.ts") {
        continue;
      }
      const bindings = readBindings(
        path.join(cwd, "chatjs/plugins", plugin.id, file),
        resolver,
        proposed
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
const accountForMounts = (
  file: string,
  missing: Map<string, Set<string>>,
  resolver: SlotResolver
) => {
  const bindings = readBindings(file, resolver);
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
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const surface = resolver.resolve(file, node.moduleSpecifier.text);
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

export const inspectPluginMounts = (
  cwd: string,
  plugins: readonly PluginDefinition[],
  app: { readonly kind: string } | undefined,
  proposed?: ReadonlyMap<string, string>
) => {
  if (app?.kind === "none" || !plugins.length) {
    return [];
  }
  const resolver = slotResolver(cwd);
  const required = requiredMounts(cwd, plugins, resolver, proposed);
  if (!required.size) {
    return [];
  }
  const missing = new Map(required);
  const files = ts.sys.readDirectory(
    cwd,
    [".ts", ".tsx", ".js", ".jsx"],
    excluded
  );
  for (const file of files) {
    accountForMounts(file, missing, resolver);
    if (!missing.size) {
      break;
    }
  }
  return [...required].flatMap(([key, ids]) => {
    const [surface, slot] = key.split("#");
    return [...ids].map((plugin) => ({
      plugin,
      surface,
      slot,
      missing: missing.has(key),
    }));
  });
};

export const mountWarnings = (mounts: ReturnType<typeof inspectPluginMounts>) =>
  mounts
    .filter((mount) => mount.missing)
    .map(
      ({ plugin, slot, surface }) =>
        `Warning: ${plugin}: could not find <${slot} /> in application code. Restore the typed mount from @/${surface} in your layout or verify your custom wrapper.`
    );

export const warnMissingPluginMounts = (
  ...args: Parameters<typeof inspectPluginMounts>
) => {
  for (const warning of mountWarnings(inspectPluginMounts(...args))) {
    process.stderr.write(`${warning}\n`);
  }
};
