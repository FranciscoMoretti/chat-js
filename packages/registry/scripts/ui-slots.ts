import ts from "typescript";
import type { PluginDefinition } from "../metadata";
import { isSlotName, slotRegistration, uiEntries } from "../plugin-entry";

// Only explicit named exports are bindings. No module loading or wildcard traversal.
export const slotExports = (file: string, source: string): string[] => {
  const ast = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const names = new Set<string>();
  const error = new Error(
    `${file}: explicitly export named slot components, e.g. export { Button as OrderActions }. Keep helpers private.`
  );
  const add = (name: string | undefined) => {
    if (name === undefined || !isSlotName(name) || names.has(name)) {
      throw error;
    }
    names.add(name);
  };
  const readExport = (node: ts.ExportDeclaration) => {
    if (node.isTypeOnly) {
      return;
    }
    if (!node.exportClause || !ts.isNamedExports(node.exportClause)) {
      throw error;
    }
    for (const spec of node.exportClause.elements) {
      if (!spec.isTypeOnly) {
        add(spec.name.text);
      }
    }
  };
  for (const node of ast.statements) {
    if (ts.isExportAssignment(node)) {
      throw error;
    }
    if (ts.isExportDeclaration(node)) {
      readExport(node);
    } else if (ts.canHaveModifiers(node)) {
      const modifiers = ts.getModifiers(node) ?? [];
      if (
        !modifiers.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ||
        ts.isTypeAliasDeclaration(node) ||
        ts.isInterfaceDeclaration(node)
      ) {
        continue;
      }
      if (modifiers.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) {
        throw error;
      }
      if (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) {
        add(node.name?.text);
      } else if (ts.isVariableStatement(node)) {
        for (const declaration of node.declarationList.declarations) {
          add(declaration.name.getText(ast));
        }
      } else {
        throw error;
      }
    }
  }
  if (names.size === 0) {
    throw error;
  }
  return [...names];
};

export interface SlotModule {
  readonly surface: string;
  readonly names: readonly string[];
  readonly source: string;
}

// Emit ordinary typed slot(...) calls in the existing client list. Previews
// resolve source paths differently but use the same contracts and imports.
export const uiBindings = (scope: "installed-app-ui" | "installed-layout") => {
  const hosts = new Map<string, string>();
  const imports: string[] = [];
  const bind = (
    plugin: PluginDefinition,
    local: string,
    slots: readonly SlotModule[],
    resolve: (file: string) => string
  ) => {
    const modules = slots.filter(
      ({ surface }) => slotRegistration(surface) === scope
    );
    const bindings = modules.flatMap(({ surface, source, names }) => {
      let host = hosts.get(surface);
      if (host === undefined) {
        host = `${surface.replaceAll("-", "_")}Slots`;
        hosts.set(surface, host);
        imports.push(
          `import * as ${host} from "@/integrations/${surface}/slots";`
        );
      }
      const alias = (name: string) =>
        modules.length === 1 ? `${local}_${name}` : `${local}_${host}_${name}`;
      imports.push(
        `import { ${names.map((name) => `${name} as ${alias(name)}`).join(", ")} } from ${JSON.stringify(source)};`
      );
      return names.map((name) => `slot(${host}.${name}, ${alias(name)})`);
    });
    const fields = [
      `id: ${JSON.stringify(plugin.id)}`,
      `slots: [${bindings.join(", ")}]`,
    ];
    if (scope === "installed-app-ui") {
      for (const { file, key } of uiEntries) {
        if (plugin.files.includes(`chatjs/plugins/${plugin.id}/${file}`)) {
          const name = `${local}_${key}`;
          imports.push(`import ${name} from ${JSON.stringify(resolve(file))};`);
          fields.push(`${key}: ${name}`);
        }
      }
    }
    return `{ ${fields.join(", ")} }`;
  };
  return {
    bind,
    imports: () =>
      hosts.size
        ? ['import { slot } from "@/chatjs/core/ui/slots";', ...imports]
        : imports,
  };
};
