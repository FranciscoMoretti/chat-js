import path from "node:path";
import type ts from "typescript";
import type { ResolvedItem } from "../registry/resolved-items";
import {
  inventoryFiles,
  classifyImport,
} from "../../../registry/src/file-ownership";
import { itemClaims } from "../../../registry/src/installation-ownership";
import {
  localImportTarget,
  resolveImports,
} from "../../../registry/src/ownership-imports";
import {
  browserViolations,
  canReadGatewaySecret,
  commandViolations,
  crossingStatus,
} from "../../../registry/src/ownership-policy";

const localSources = (cwd: string, program: ts.Program) => {
  const sources = new Map<string, string>();
  for (const source of program.getSourceFiles()) {
    const file = localImportTarget(path.relative(cwd, source.fileName));
    if (
      file !== undefined &&
      !source.isDeclarationFile &&
      !file.startsWith(".next/")
    ) {
      sources.set(file, source.text);
    }
  }
  return sources;
};

// The compiler host sees the same proposed files as the target type check. Only
// inspect imports belonging to the proposal. Follow runtime edges into the app.
export const checkTargetImports = (
  cwd: string,
  resolved: readonly ResolvedItem[],
  program: ts.Program,
  host: ts.CompilerHost
) => {
  const sources = localSources(cwd, program);
  // Local paths, registry addresses and URLs may all denote a declared dependency.
  // Resolve by the exact source chosen by the planner before comparing ownership.
  const names = new Map(
    resolved.map(({ source, item }) => [source, item.name])
  );
  const items = resolved.map(({ item }) => ({
    ...item,
    files: item.files?.flatMap((file) =>
      file.target?.startsWith("~/") === true
        ? [{ ...file, target: path.posix.normalize(file.target) }]
        : []
    ),
    registryDependencies: item.registryDependencies?.map((address) => {
      const name = names.get(address);
      return name === undefined ? address : `@chatjs/${name}`;
    }),
  }));
  const inventory = inventoryFiles(
    [...sources.keys()],
    items.flatMap(itemClaims)
  );
  const byPath = new Map(inventory.map((file) => [file.path, file]));
  const graph = new Map<string, readonly string[]>();
  const clients: string[] = [];
  const warnings = new Set<string>();
  const errors = new Set<string>();
  const commandIssues: string[] = [];
  for (const [file, source] of sources) {
    const from = byPath.get(file);
    if (!from) {
      continue;
    }
    const { edges, directive, referencesGatewaySecret, unresolved } =
      resolveImports(file, source, cwd, program.getCompilerOptions(), host);
    commandIssues.push(...commandViolations(file, edges, directive));
    if (directive === "use client") {
      clients.push(file);
    }
    if (directive !== "use server") {
      graph.set(
        file,
        edges.filter((edge) => edge.runtime).map((edge) => edge.to)
      );
    }
    if (from.kind !== "installable") {
      continue;
    }
    if (referencesGatewaySecret === true && !canReadGatewaySecret(from)) {
      errors.add(`${file}: use scoped sessions instead of EVE_GATEWAY_SECRET.`);
    }
    if (unresolved.includes("./<computed-module>")) {
      errors.add(
        `${file}: use a literal module path so ChatJS can verify the dependency.`
      );
    }
    for (const edge of edges) {
      const to = byPath.get(edge.to);
      if (!to) {
        continue;
      }
      const rule = classifyImport(from, to);
      if (!rule) {
        continue;
      }
      for (const name of edge.names) {
        const status = crossingStatus(from, to, false, items, name);
        if (status === "implementation-dependency") {
          warnings.add(
            `${file} depends on ${edge.to}#${name}, an implementation detail that may change between releases. Prefer a documented application API.`
          );
        }
        if (status !== "needs-review") {
          continue;
        }
        const remedy =
          rule === "cross-installable" ||
          /^chatjs\/(?:plugins|tools|ui|integrations)\//u.test(edge.to)
            ? "Declare the registry dependency or use an application API."
            : "Use a documented application API or keep the implementation in your item.";
        errors.add(`${file} imports unsupported ${edge.to}#${name}. ${remedy}`);
      }
    }
  }
  for (const issue of [
    ...commandIssues,
    ...browserViolations(clients, graph),
  ]) {
    errors.add(issue);
  }
  for (const warning of [...warnings].toSorted()) {
    process.stderr.write(`Warning: ${warning}\n`);
  }
  if (errors.size) {
    throw new Error(
      ["Registry integration check failed.", ...[...errors].toSorted()].join(
        "\n"
      )
    );
  }
};
