import path from "node:path";
import ts from "typescript";
import type { ImportEdge } from "./file-ownership";

const pluginSubject = /plugin/iu;
const resultKind = /^chatjs\.(?<plugin>[a-z0-9-]+)-result$/u;

// Inspect plugin decisions, not content or unrelated fields named "search", "sharing", etc.
const pluginReference = (
  literal: ts.StringLiteralLike,
  ids: ReadonlySet<string>
) => {
  const { parent, text } = literal;
  const kind = resultKind.exec(text)?.groups?.plugin;
  if (kind !== undefined && ids.has(kind)) {
    return kind;
  }
  if (!ids.has(text)) {
    return null;
  }
  if (ts.isCallExpression(parent) || ts.isElementAccessExpression(parent)) {
    return pluginSubject.test(parent.expression.getText()) ? text : null;
  }
  if (ts.isCaseClause(parent)) {
    return pluginSubject.test(parent.parent.parent.expression.getText())
      ? text
      : null;
  }
  if (ts.isBinaryExpression(parent) && pluginSubject.test(parent.getText())) {
    return text;
  }
  return null;
};

/** Track the original binding even when a consumer renames or re-exports it. */
const importBindings = (
  source: string,
  file: string,
  paths?: ts.MapLike<string[]>,
  pluginIds?: ReadonlySet<string>
) => {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  let directive: string | undefined;
  for (const statement of ast.statements) {
    if (
      !ts.isExpressionStatement(statement) ||
      !ts.isStringLiteral(statement.expression)
    ) {
      break;
    }
    if (["use client", "use server"].includes(statement.expression.text)) {
      directive = statement.expression.text;
      break;
    }
  }
  const pluginReferences = new Set<string>();
  let referencesGatewaySecret = false;
  const imports = new Map<string, Set<string>>();
  const runtime = new Set<string>();
  const aliases = Object.keys(paths ?? {}).map((alias) => alias.split("*"));
  const add = (specifier: string, name: string, typeOnly = false) => {
    if (
      !specifier.startsWith(".") &&
      !specifier.startsWith("@/") &&
      !aliases.some(([prefix = "", suffix]) =>
        suffix === undefined
          ? prefix === specifier
          : specifier.length >= prefix.length + suffix.length &&
            specifier.startsWith(prefix) &&
            specifier.endsWith(suffix)
      )
    ) {
      return;
    }
    const names = imports.get(specifier) ?? new Set<string>();
    names.add(name);
    imports.set(specifier, names);
    if (!typeOnly) {
      runtime.add(specifier);
    }
  };
  const staticBindings = (
    node: ts.ImportDeclaration | ts.ExportDeclaration
  ) => {
    if (!node.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier)) {
      return;
    }
    const id = node.moduleSpecifier.text;
    const imported = ts.isImportDeclaration(node);
    const typeOnly = imported
      ? node.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword
      : node.isTypeOnly;
    const bindings = imported
      ? node.importClause?.namedBindings
      : node.exportClause;
    const hasDefault = imported && node.importClause?.name !== undefined;
    if (hasDefault) {
      add(id, "default", typeOnly);
    }
    if (
      bindings &&
      (ts.isNamedImports(bindings) || ts.isNamedExports(bindings)) &&
      bindings.elements.length > 0
    ) {
      for (const binding of bindings.elements) {
        add(
          id,
          (binding.propertyName ?? binding.name).text,
          typeOnly || binding.isTypeOnly
        );
      }
    } else if (bindings || !hasDefault) {
      add(id, "*", typeOnly);
    }
  };
  const recordLoader = (node: ts.CallExpression) => {
    if (!(
      node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) && node.expression.text === "require")
    )) {
      return;
    }
    const argument = node.arguments.at(0);
    if (argument && ts.isStringLiteralLike(argument)) {
      add(argument.text, "*");
      return;
    }
    // Local validation imports the installed validator chosen by each descriptor.
    if (file !== "scripts/installed-environment-validation.ts") {
      add("./<computed-module>", "*");
    }
  };
  const visit = (node: ts.Node): void => {
    if (pluginIds && ts.isStringLiteralLike(node)) {
      const reference = pluginReference(node, pluginIds);
      if (reference !== null) {
        pluginReferences.add(reference);
      }
    }
    if (
      (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) &&
      node.text === "EVE_GATEWAY_SECRET"
    ) {
      referencesGatewaySecret = true;
    }
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      staticBindings(node);
    }
    if (ts.isCallExpression(node)) {
      recordLoader(node);
    }
    if (
      ts.isExternalModuleReference(node) &&
      ts.isStringLiteralLike(node.expression)
    ) {
      add(node.expression.text, "*");
    }
    if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteral(node.argument.literal)
    ) {
      let name = node.qualifier;
      while (name && ts.isQualifiedName(name)) {
        name = name.left;
      }
      add(node.argument.literal.text, name?.text ?? "*", true);
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  return {
    imports,
    runtime,
    directive,
    referencesGatewaySecret,
    pluginReferences,
  };
};

const localImportTarget = (relativePath: string): string | undefined => {
  const target = relativePath.replaceAll("\\", "/");
  return path.win32.isAbsolute(target) ||
    path.posix.isAbsolute(target) ||
    target === ".." ||
    target.startsWith("../") ||
    target.includes("node_modules/")
    ? undefined
    : target;
};

const resolveImports = (
  file: string,
  source: string,
  root: string,
  options: ts.CompilerOptions,
  host: ts.ModuleResolutionHost = ts.sys,
  pluginIds?: ReadonlySet<string>
): {
  edges: ImportEdge[];
  unresolved: string[];
  directive?: string;
  referencesGatewaySecret?: boolean;
  pluginReferences?: readonly string[];
} => {
  const edges: ImportEdge[] = [];
  const unresolved: string[] = [];
  const {
    imports,
    runtime,
    directive,
    referencesGatewaySecret,
    pluginReferences,
  } = importBindings(source, file, options.paths, pluginIds);
  for (const [specifier, names] of imports) {
    const resolved = ts.resolveModuleName(
      specifier,
      path.join(root, file),
      options,
      host
    ).resolvedModule;
    let filename = resolved?.resolvedFileName;
    if (filename === undefined && specifier.endsWith(".css")) {
      const css = path.resolve(root, path.dirname(file), specifier);
      if (host.fileExists(css)) {
        filename = css;
      }
    }
    if (filename === undefined) {
      unresolved.push(specifier);
      continue;
    }
    const target = localImportTarget(path.relative(root, filename));
    if (target !== undefined) {
      edges.push({
        from: file.replaceAll("\\", "/"),
        to: target,
        names: [...names],
        runtime: runtime.has(specifier),
      });
    }
  }
  return {
    edges,
    unresolved,
    ...(pluginReferences.size
      ? { pluginReferences: [...pluginReferences] }
      : {}),
    ...(referencesGatewaySecret ? { referencesGatewaySecret } : {}),
    ...(directive === undefined ? {} : { directive }),
  };
};

export { importBindings, localImportTarget, resolveImports };
