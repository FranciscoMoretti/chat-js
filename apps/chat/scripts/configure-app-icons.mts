import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";
import catalog from "./app-icon-catalog.json" with { type: "json" };

const iconLibraries = ["tabler", "hugeicons", "phosphor", "remixicon"] as const;
type IconLibrary = "lucide" | (typeof iconLibraries)[number];
const iconDefinitions: Readonly<Record<string, readonly string[]>> =
  catalog.icons;
const providers = [
  "@tabler/icons-react",
  "@hugeicons/core-free-icons",
  "@phosphor-icons/react",
  "@remixicon/react",
];
const fileHeader = "// Generated from scripts/app-icon-catalog.json.\n";
const iconEntries = Object.entries(catalog.icons);
const aliasEntries = Object.entries(catalog.aliases);
const iconNames = new Set([
  ...Object.keys(catalog.icons),
  ...Object.keys(catalog.aliases),
]);

const namedImport = (source: string, imports: string[]) =>
  `import { ${imports.join(", ")} } from ${JSON.stringify(source)};`;

export const appIconSource = (library: IconLibrary): string => {
  if (library === "lucide") {
    return `${fileHeader}export { ${[
      ...Object.keys(catalog.icons),
      ...Object.keys(catalog.aliases),
    ]
      .toSorted()
      .join(", ")} } from "lucide-react";\n`;
  }
  const index = iconLibraries.indexOf(library);
  const names = iconEntries.map(([key, icons]) => `${icons[index]} as ${key}`);
  if (library !== "hugeicons") {
    return `${fileHeader}export { ${names.join(", ")}, ${aliasEntries.map(([alias, icon]) => `${iconDefinitions[icon][index]} as ${alias}`).join(", ")} } from ${JSON.stringify(providers[index])};\n`;
  }
  return [
    fileHeader.trimEnd(),
    '"use client";',
    'import { HugeiconsIcon } from "@hugeicons/react";',
    'import type { ComponentProps } from "react";',
    namedImport(
      providers[index],
      iconEntries.map(([key, icons]) => `${icons[index]} as glyph${key}`)
    ),
    'type Props = Omit<ComponentProps<typeof HugeiconsIcon>, "icon" | "strokeWidth"> & { strokeWidth?: number | string };',
    ...iconEntries.map(
      ([key]) =>
        `export const ${key} = ({ strokeWidth = 2, ...props }: Props) => <HugeiconsIcon {...props} strokeWidth={Number(strokeWidth)} icon={glyph${key}} />;`
    ),
    `export { ${aliasEntries.map(([alias, icon]) => `${icon} as ${alias}`).join(", ")} };`,
    "",
  ].join("\n");
};

export const appIconPreviewSource = (): string =>
  [
    fileHeader.trimEnd(),
    '"use client";',
    'import { HugeiconsIcon } from "@hugeicons/react";',
    'import { useContext } from "react";',
    'import type { LucideProps } from "lucide-react";',
    'import type { IconSvgElement } from "@hugeicons/react";',
    'import { IconLibraryContext } from "./icons";',
    namedImport(
      "lucide-react",
      iconEntries.map(([key]) => `${key} as Lucide${key}`)
    ),
    ...providers.map((provider, index) =>
      namedImport(
        provider,
        iconEntries.map(
          ([key, names]) => `${names[index]} as ${iconLibraries[index]}${key}`
        )
      )
    ),
    'type IconProps = Omit<LucideProps, "children">;',
    "",
    "function createIcon(lucide: typeof LucideX, tabler: typeof tablerX, hugeicons: IconSvgElement, phosphor: typeof phosphorX, remixicon: typeof remixiconX) {",
    "  return function AppIcon({ strokeWidth, ...props }: IconProps) {",
    "    const library = useContext(IconLibraryContext);",
    '    if (library === "hugeicons") return <HugeiconsIcon {...props} strokeWidth={Number(strokeWidth ?? 2)} icon={hugeicons} />;',
    "    const Icon = { lucide, tabler, phosphor, remixicon }[library];",
    "    return strokeWidth === undefined ? <Icon {...props} /> : <Icon {...props} strokeWidth={strokeWidth} />;",
    "  };",
    "}",
    "",
    ...iconEntries.map(
      ([key]) =>
        `export const ${key} = createIcon(Lucide${key}, tabler${key}, hugeicons${key}, phosphor${key}, remixicon${key});`
    ),
    `export { ${aliasEntries.map(([alias, icon]) => `${icon} as ${alias}`).join(", ")} };`,
    "",
  ].join("\n");

const splitLucideImport = (
  declaration: Readonly<ts.ImportDeclaration>,
  file: Readonly<ts.SourceFile>
) => {
  const clause = declaration.importClause;
  const bindings = clause?.namedBindings;
  if (
    !clause ||
    clause.phaseModifier === ts.SyntaxKind.TypeKeyword ||
    !bindings ||
    !ts.isNamedImports(bindings)
  ) {
    return null;
  }
  const moved: string[] = [];
  const retained: string[] = [];
  for (const specifier of bindings.elements) {
    const name = (specifier.propertyName ?? specifier.name).text;
    const imports =
      specifier.isTypeOnly || !iconNames.has(name) ? retained : moved;
    imports.push(specifier.getText(file));
  }
  if (moved.length === 0) {
    return null;
  }
  const useAppIcons = namedImport("@/components/app-icons", moved);
  if (!clause.name && retained.length === 0) {
    return useAppIcons;
  }
  const kept = [
    clause.name?.text,
    retained.length ? `{ ${retained.join(", ")} }` : undefined,
  ]
    .filter(Boolean)
    .join(", ");
  return `import ${kept} from "lucide-react";\n${useAppIcons}`;
};

// Older scaffolds import glyphs directly. Retain aliased bindings, types, and
// unrelated Lucide APIs and leave native shadcn files to the native installer.
const useApplicationIconImports = (
  source: string,
  filename: string
): string => {
  if (!source.includes("lucide-react")) {
    return source;
  }
  const file = ts.createSourceFile(
    filename,
    source,
    ts.ScriptTarget.Latest,
    true
  );
  let updated = source;
  for (const node of file.statements.toReversed()) {
    if (
      !ts.isImportDeclaration(node) ||
      !ts.isStringLiteral(node.moduleSpecifier) ||
      node.moduleSpecifier.text !== "lucide-react"
    ) {
      continue;
    }
    const replacement = splitLucideImport(node, file);
    if (replacement !== null) {
      updated = `${updated.slice(0, node.getStart(file))}${replacement}${updated.slice(node.getEnd())}`;
    }
  }
  return updated;
};

const updateApplicationImports = async (root: string, directory: string) => {
  const entries = await readdir(path.join(root, directory), {
    recursive: true,
    withFileTypes: true,
  });
  const primitives = `${path.join(root, "components", "ui")}${path.sep}`;
  const appIcons = path.join(root, "components", "app-icons.tsx");
  await Promise.all(
    entries
      .filter((entry) => entry.isFile() && /\.tsx?$/u.test(entry.name))
      .map(async (entry) => {
        const file = path.join(entry.parentPath, entry.name);
        if (file === appIcons || file.startsWith(primitives)) {
          return;
        }
        const source = await readFile(file, "utf-8");
        const updated = useApplicationIconImports(source, file);
        if (source !== updated) {
          await writeFile(file, updated);
        }
      })
  );
};

const normalizeSpinnerProps = async (root: string) => {
  const filename = path.join(root, "components", "ui", "spinner.tsx");
  const source = await readFile(filename, "utf-8").catch((error: unknown) => {
    if (!(
      error instanceof Error &&
      "code" in error &&
      error.code === "ENOENT"
    )) {
      throw error;
    }
    return null;
  });
  if (source === null) {
    return;
  }
  // The native spinner forwards SVG props to the selected glyph. Hugeicons
  // expects a numeric stroke width, and Remix Icon never accepts children.
  const props =
    'Omit<React.ComponentProps<"svg">, "children" | "strokeWidth"> & { strokeWidth?: number }';
  const updated = source.replace(
    '}: React.ComponentProps<"svg">)',
    `}: ${props})`
  );
  if (updated !== source) {
    await writeFile(filename, updated);
  }
};

export const configureAppIcons = async (root: string) => {
  const config: unknown = JSON.parse(
    await readFile(path.join(root, "components.json"), "utf-8")
  );
  const name =
    typeof config === "object" && config !== null && "iconLibrary" in config
      ? config.iconLibrary
      : undefined;
  const library = iconLibraries.find((value) => value === name) ?? "lucide";
  await writeFile(
    path.join(root, "components", "app-icons.tsx"),
    appIconSource(library)
  );
  await Promise.all([
    updateApplicationImports(root, "app"),
    updateApplicationImports(root, "components"),
    updateApplicationImports(root, "chatjs"),
    ...(library === "hugeicons" || library === "remixicon"
      ? [normalizeSpinnerProps(root)]
      : []),
  ]);
};
