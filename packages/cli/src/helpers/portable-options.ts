import ts from "typescript";
import { agentConfigurationSchema } from "../../../registry/agent-configuration";

const unsupported = () =>
  new Error(
    'Expected a self-contained defineAgent({ model: "provider/model", ... }) in agent/agent.ts or agentOptions in agent/options.ts. Keep application bindings, custom workflows and dynamic model selection in the destination entry.'
  );

const parse = (file: string, text: string) =>
  ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
const checkBindings = (file: ts.SourceFile) => {
  // A closure that needs other root declarations cannot safely move.
  for (const statement of file.statements) {
    if (ts.isVariableStatement(statement)) {
      continue;
    }
    if (
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      ((statement.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword &&
        statement.moduleSpecifier.text === "eve") ||
        (namedImport(statement)?.name === "gatewayModelDefaults" &&
          statement.moduleSpecifier.text ===
            "../chatjs/providers/gateway-defaults"))
    ) {
      continue;
    }
    throw unsupported();
  }
};

export const nativeOptions = (source: string) => {
  const file = parse("agent/options.ts", source);
  checkBindings(file);
  const statements = file.statements.filter(ts.isVariableStatement);
  const declaration = statements[0]?.declarationList.declarations[0];
  if (
    statements.length !== 1 ||
    statements[0].declarationList.declarations.length !== 1 ||
    statements[0].modifiers?.some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword
    ) !== true ||
    declaration?.name.getText() !== "agentOptions" ||
    !declaration.initializer
  ) {
    throw unsupported();
  }
  let value = declaration.initializer;
  while (ts.isAsExpression(value) || ts.isSatisfiesExpression(value)) {
    value = value.expression;
  }
  if (!ts.isObjectLiteralExpression(value)) {
    throw unsupported();
  }
  return value;
};

const namedImport = (statement: ts.Statement) => {
  if (
    !ts.isImportDeclaration(statement) ||
    !ts.isStringLiteral(statement.moduleSpecifier) ||
    statement.attributes
  ) {
    return null;
  }
  const clause = statement.importClause;
  const bindings = clause?.namedBindings;
  if (
    !bindings ||
    !ts.isNamedImports(bindings) ||
    clause.name ||
    clause.phaseModifier !== undefined ||
    bindings.elements.length !== 1
  ) {
    return null;
  }
  const [binding] = bindings.elements;
  if (binding.isTypeOnly || binding.propertyName) {
    return null;
  }
  return { name: binding.name.text, from: statement.moduleSpecifier.text };
};

// Recognize only the standard binding, independent of import order and quotes.
// An optional public configuration remains ordinary source in agent/lib/.
export const boardEntry = (source: string) => {
  const file = parse("agent/agent.ts", source);
  const required = new Map([
    ["eve", "defineAgent"],
    ["./options", "agentOptions"],
    ["./lib/board-threads/standalone", "withBoardThreads"],
  ]);
  let argument = "";
  for (const statement of file.statements.slice(0, -2)) {
    const item = namedImport(statement);
    if (!item) {
      return false;
    }
    if (required.get(item.from) === item.name) {
      required.delete(item.from);
    } else if (
      argument === "" &&
      /^\.\/lib\/[\w/-]+(?:\.ts)?$/u.test(item.from) &&
      !item.from.startsWith("./lib/board-threads/")
    ) {
      argument = `, ${item.name}`;
    } else {
      return false;
    }
  }
  const printer = ts.createPrinter();
  const [bind, define] = file.statements
    .slice(-2)
    .map((statement) =>
      printer.printNode(ts.EmitHint.Unspecified, statement, file)
    );
  return (
    required.size === 0 &&
    bind ===
      `export const board = withBoardThreads(agentOptions${argument});` &&
    define === "export default defineAgent(board.agent);"
  );
};

export const inlineOptions = (text: string) => {
  const file = parse("agent/agent.ts", text);
  const [use, definition] = file.statements;
  const imported = file.statements.length === 2 ? namedImport(use) : null;
  if (
    imported?.from !== "eve" ||
    imported.name !== "defineAgent" ||
    !ts.isExportAssignment(definition) ||
    !ts.isCallExpression(definition.expression) ||
    definition.expression.expression.getText() !== "defineAgent"
  ) {
    throw unsupported();
  }
  const [options] = definition.expression.arguments;
  if (
    definition.expression.arguments.length !== 1 ||
    !ts.isObjectLiteralExpression(options)
  ) {
    throw unsupported();
  }
  return options;
};

const onlyField = (value: ts.Expression, name: string) => {
  if (!ts.isObjectLiteralExpression(value) || value.properties.length !== 1) {
    throw unsupported();
  }
  const [field] = value.properties;
  if (
    !ts.isPropertyAssignment(field) ||
    !(ts.isIdentifier(field.name) || ts.isStringLiteral(field.name)) ||
    field.name.text !== name
  ) {
    throw unsupported();
  }
  return field.initializer;
};

const checkWorkflow = (value: ts.Expression) => {
  const world = onlyField(onlyField(value, "workflow"), "world");
  if (!ts.isStringLiteral(world) || world.text !== "@workflow/world-postgres") {
    throw unsupported();
  }
};

// Only accept decisions we can prove do not request a human in unattended apps.
const unattended = (value: ts.Expression): boolean => {
  if (ts.isParenthesizedExpression(value)) {
    return unattended(value.expression);
  }
  if (ts.isConditionalExpression(value)) {
    return unattended(value.whenTrue) && unattended(value.whenFalse);
  }
  return (
    (ts.isIdentifier(value) && value.text === "undefined") ||
    (ts.isStringLiteral(value) &&
      ["approved", "denied", "not-applicable"].includes(value.text))
  );
};

const mayPrompt = (value: ts.Expression) => {
  if (!ts.isArrowFunction(value) && !ts.isFunctionExpression(value)) {
    throw unsupported();
  }
  if (!ts.isBlock(value.body)) {
    return !unattended(value.body);
  }
  const [statement] = value.body.statements;
  return (
    value.body.statements.length !== 1 ||
    !ts.isReturnStatement(statement) ||
    (statement.expression !== undefined && !unattended(statement.expression))
  );
};

export const usesGatewayDefault = (value: ts.Expression) =>
  ts.isPropertyAccessExpression(value) &&
  value.name.text === "defaultModel" &&
  ts.isIdentifier(value.expression) &&
  value.expression.text === "gatewayModelDefaults" &&
  value.getSourceFile().statements.some((statement) => {
    const binding = namedImport(statement);
    return (
      binding?.name === "gatewayModelDefaults" &&
      binding.from === "../chatjs/providers/gateway-defaults"
    );
  });

// Keep executable policy as source. Never evaluate a project to read its defaults.
export const portableDefaults = (
  options: ts.ObjectLiteralExpression,
  gatewayModel?: string
) => {
  const fields = new Map<string, string>();
  let interactive = false;
  const selection: Record<string, unknown> = {};
  for (const property of options.properties) {
    if (
      !ts.isPropertyAssignment(property) ||
      !(ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))
    ) {
      throw unsupported();
    }
    const name = property.name.text;
    const value = property.initializer;
    if (fields.has(name)) {
      throw unsupported();
    }
    // A generated Postgres workflow belongs to the deployment, not the agent.
    if (name === "experimental") {
      checkWorkflow(value);
      continue;
    }
    if (
      name === "model" &&
      gatewayModel !== undefined &&
      usesGatewayDefault(value)
    ) {
      selection.model = gatewayModel;
      fields.set(name, `model: ${JSON.stringify(gatewayModel)}`);
      continue;
    }
    if (name === "approval") {
      interactive = mayPrompt(value);
    } else if (name === "model" || name === "reasoning") {
      if (!ts.isStringLiteral(value)) {
        throw unsupported();
      }
      selection[name] = value.text;
    } else if (name === "defaultTools") {
      if (
        value.kind !== ts.SyntaxKind.TrueKeyword &&
        value.kind !== ts.SyntaxKind.FalseKeyword
      ) {
        throw unsupported();
      }
      selection.defaultTools = value.kind === ts.SyntaxKind.TrueKeyword;
    } else if (!["limits", "compaction"].includes(name)) {
      throw unsupported();
    }
    fields.set(name, property.getText());
  }
  if (!fields.has("model")) {
    throw unsupported();
  }
  const native = [...fields.values()].join(",\n  ");
  if (ts.preProcessFile(native, true, true).importedFiles.length > 0) {
    throw unsupported();
  }
  return {
    fields,
    interactive,
    selection: agentConfigurationSchema.parse(selection),
  };
};
