import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import boardPackage from "../../../../apps/board/package.json";
import { installationSelectionSchema } from "../../../registry/installation";
import { planApplication, prepareWorker } from "./application-assembly";
import { parsePackageJson } from "./package-manifest";
import { renderBoardApplication } from "./board-application";

test("the default Board selection matches the reference project", async () => {
  const reference = await Bun.file(
    new URL("../../../../apps/board/app.config.ts", import.meta.url)
  ).text();
  expect(reference).toContain(
    renderBoardApplication({ kind: "board", backend: "managed" })
  );
});

for (const repository of [false, true]) {
  test(`Board includes both sandbox packages only with repository access (enabled=${repository})`, async () => {
    const cwd = await mkdtemp(path.join(tmpdir(), "board-worker-"));
    try {
      const manifest = path.join(cwd, "package.json");
      await mkdir(path.join(cwd, "lib/board"), { recursive: true });
      await writeFile(manifest, JSON.stringify(boardPackage));
      const selection = installationSelectionSchema.parse({
        app: { kind: "board" },
        eve: repository
          ? ["integration/board-github", "integration/board-repository"]
          : [],
      });
      await prepareWorker(cwd, planApplication(selection, "bun"));
      const pkg = parsePackageJson(await Bun.file(manifest).text());
      expect(Object.hasOwn(pkg.dependencies ?? {}, "@vercel/sandbox")).toBe(
        repository
      );
      expect(Object.hasOwn(pkg.devDependencies ?? {}, "just-bash")).toBe(
        repository
      );
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  });
}
