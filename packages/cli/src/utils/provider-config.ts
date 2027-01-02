import path from "node:path";
import { readFile } from "node:fs/promises";

import ts from "typescript";

// Preserve the compiler's callable guards/node methods while reading its fields.
type ReadonlyNative<Value> = Value extends (
  ...args: readonly never[]
) => unknown
  ? Value
  : Value extends object
    ? { readonly [Key in keyof Value]: ReadonlyNative<Value[Key]> }
    : Value;

const unwrap = (expression: ReadonlyNative<ts.Expression>): ts.Expression => {
  let value = expression;
  while (
    ts.isSatisfiesExpression(value) ||
    ts.isAsExpression(value) ||
    ts.isTypeAssertionExpression(value) ||
    ts.isParenthesizedExpression(value)
  ) {
    value = value.expression;
  }
  return value;
};

// Read generated data without importing or executing application code.
const literalValue = (input: ReadonlyNative<ts.Expression>): unknown => {
  const value = unwrap(input);
  if (ts.isStringLiteralLike(value)) {
    return value.text;
  }
  if (ts.isNumericLiteral(value)) {
    return Number(value.text);
  }
  if (
    ts.isPrefixUnaryExpression(value) &&
    value.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(value.operand)
  ) {
    return -Number(value.operand.text);
  }
  if (value.kind === ts.SyntaxKind.NullKeyword) {
    return null;
  }
  if (value.kind === ts.SyntaxKind.TrueKeyword) {
    return true;
  }
  if (value.kind === ts.SyntaxKind.FalseKeyword) {
    return false;
  }
  if (ts.isArrayLiteralExpression(value)) {
    return value.elements.map(literalValue);
  }
  if (ts.isObjectLiteralExpression(value)) {
    return Object.fromEntries(
      value.properties.map(
        (property: ReadonlyNative<ts.ObjectLiteralElementLike>) => {
          if (
            !ts.isPropertyAssignment(property) ||
            !(
              ts.isIdentifier(property.name) ||
              ts.isStringLiteralLike(property.name)
            )
          ) {
            throw new Error("Provider data must use literal properties.");
          }
          return [property.name.text, literalValue(property.initializer)];
        }
      )
    );
  }
  throw new Error(
    "Provider data must use literal values. Integrate this provider manually."
  );
};

const parseProviderLiteral = (
  source: string,
  file: string,
  name: string
): unknown => {
  const parsed = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true
  );
  const declaration = parsed.statements
    .filter(ts.isVariableStatement)
    .flatMap(
      (statement: ReadonlyNative<ts.VariableStatement>) =>
        statement.declarationList.declarations
    )
    .find(
      (item: { readonly name: Readonly<Pick<ts.Node, "getText">> }) =>
        item.name.getText(parsed) === name
    );
  if (!declaration || !declaration.initializer) {
    throw new Error(
      `Missing ${name} in ${file}. Reinstall the provider before adding dependent tools.`
    );
  }
  return literalValue(declaration.initializer);
};
const readProviderLiteral = async (
  cwd: string,
  file: string,
  name: string
): Promise<unknown> =>
  parseProviderLiteral(
    await readFile(path.join(cwd, file), "utf-8"),
    file,
    name
  );

const readProviderId = async (
  cwd: string,
  kind: "gateway" | "storage" | "sandbox"
): Promise<string | undefined> => {
  let file = "chatjs/providers/storage-options.ts";
  let name = "storageId";
  if (kind === "gateway") {
    file = "chatjs/providers/gateway-defaults.ts";
    name = "gatewayType";
  }
  if (kind === "sandbox") {
    file = "agent/sandbox.ts";
  }
  const source = await readFile(path.join(cwd, file), "utf-8").catch(
    (error: unknown): string => {
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        return "";
      }
      throw error;
    }
  );
  const parsed = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true
  );
  if (kind === "sandbox") {
    const imports = new Set(
      parsed.statements
        .filter(ts.isImportDeclaration)
        .flatMap((entry) =>
          ts.isStringLiteral(entry.moduleSpecifier)
            ? [entry.moduleSpecifier.text]
            : []
        )
    );
    if (imports.has("eve/sandbox/just-bash")) {
      return "just-bash";
    }
    if (imports.has("eve/sandbox/vercel")) {
      return "vercel";
    }
    if (imports.has("eve/sandbox/docker")) {
      return "docker";
    }
    if (
      parsed.statements
        .filter(ts.isImportDeclaration)
        .some(
          (entry) =>
            entry.importClause?.namedBindings !== undefined &&
            ts.isNamedImports(entry.importClause.namedBindings) &&
            entry.importClause.namedBindings.elements.some(
              (item) =>
                (item.propertyName ?? item.name).text === "DefaultSandbox"
            )
        )
    ) {
      return "default";
    }
    return source.trim() ? "custom" : undefined;
  }
  const declaration = parsed.statements
    .filter(ts.isVariableStatement)
    .flatMap(
      (statement: ReadonlyNative<ts.VariableStatement>) =>
        statement.declarationList.declarations
    )
    .find(
      (item: ReadonlyNative<ts.VariableDeclaration>): boolean =>
        item.name.getText(parsed) === name
    );
  if (!source.trim()) {
    return undefined;
  }
  const value =
    declaration && declaration.initializer && unwrap(declaration.initializer);
  if (!value || !ts.isStringLiteralLike(value)) {
    throw new Error(
      `Cannot determine the installed ${kind} in ${file}. Use a literal ${name} before automatic replacement, or integrate the provider manually.`
    );
  }
  return value.text;
};

export { readProviderId, readProviderLiteral, parseProviderLiteral };
