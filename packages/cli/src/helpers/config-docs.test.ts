import { expect, test } from "bun:test";
import path from "node:path";
import { readFile } from "node:fs/promises";

import ts from "typescript";

const documentationTypecheckTimeoutMs = 30_000;

test(
  "public configuration snippets typecheck against the installed application contract",
  async () => {
    const app = path.resolve(import.meta.dir, "../../../../apps/chat");
    const pages = ["core/configuration", "reference/config"];
    const sources = new Map<string, string>();
    const markdownPages = await Promise.all(
      pages.map(
        async (page) =>
          await readFile(path.join(app, `../docs/${page}.mdx`), "utf-8")
      )
    );
    for (const [pageIndex, page] of pages.entries()) {
      const markdown = markdownPages[pageIndex] ?? "";
      const snippets = [
        ...markdown.matchAll(
          /```typescript(?: title="(?<title>[^"]+)")?[^\n]*\n(?<source>[\s\S]*?)```/gu
        ),
      ];
      if (page === "reference/config") {
        const titles = snippets.map(({ groups }) => groups?.title);
        expect(titles).toContain("config-types.ts");
        expect(titles).toContain("lib/model-policy.ts");
        expect(titles).toContain("app.config.ts");
      }
      for (const [index, match] of snippets.entries()) {
        const { source = "" } = match.groups ?? {};
        sources.set(
          path.join(app, `docs-${page.replaceAll("/", "-")}-${index}.ts`),
          source
        );
      }
    }
    const config = ts.readConfigFile(path.join(app, "tsconfig.json"), (file) =>
      ts.sys.readFile(file)
    );
    const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, app);
    const options = { ...parsed.options, incremental: false };
    const host = ts.createCompilerHost(options);
    const read = host.readFile.bind(host);
    host.readFile = (file): string | undefined =>
      sources.get(file) ?? read(file);
    const program = ts.createProgram([...sources.keys()], options, host);
    const errors = ts
      .getPreEmitDiagnostics(program)
      .filter(
        (diagnostic: { readonly file?: { readonly fileName: string } }) =>
          diagnostic.file !== globalThis.undefined &&
          sources.has(diagnostic.file.fileName)
      )
      .map((diagnostic) =>
        ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")
      );
    expect(errors).toEqual([]);
  },
  documentationTypecheckTimeoutMs
);
