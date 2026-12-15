import path from "node:path";
import ts from "typescript";
import type { ImportEdge } from "./file-ownership";

/** Track the original binding even when a consumer renames or re-exports it. */
const importBindings = (source: string, file: string) => {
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
  let referencesGatewaySecret = false;
  const imports = new Map<string, Set<string>>();
  const runtime = new Set<string>();
  const add = (specifier: string, name: string, typeOnly = false) => {
    if (!specifier.startsWith(".") && !specifier.startsWith("@/")) {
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
    if (
      !(
        node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === "require")
      )
    ) {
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
  return { imports, runtime, directive, referencesGatewaySecret };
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
  options: ts.CompilerOptions
): {
  edges: ImportEdge[];
  unresolved: string[];
  directive?: string;
  referencesGatewaySecret?: boolean;
} => {
  const edges: ImportEdge[] = [];
  const unresolved: string[] = [];
  const { imports, runtime, directive, referencesGatewaySecret } =
    importBindings(source, file);
  for (const [specifier, names] of imports) {
    const resolved = ts.resolveModuleName(
      specifier,
      path.join(root, file),
      options,
      ts.sys
    ).resolvedModule;
    let filename = resolved?.resolvedFileName;
    if (filename === undefined && specifier.endsWith(".css")) {
      const css = path.resolve(root, path.dirname(file), specifier);
      if (ts.sys.fileExists(css)) {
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
    ...(referencesGatewaySecret ? { referencesGatewaySecret } : {}),
    ...(directive === undefined ? {} : { directive }),
  };
};

export { importBindings, localImportTarget, resolveImports };
