import { rejects } from "node:assert/strict";
import { expect, test } from "bun:test";
import { mkdtemp, readFile, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { syncSourceIndex } from "../scripts/source-index";
import { directories } from "../item-conventions";

test("catalog builds stage a shorthand adapter without changing the author’s directory", async () => {
  const project = await mkdtemp(path.join(tmpdir(), "catalog-"));
  try {
    const root = path.join(project, "src");
    await Promise.all(
      Object.values(directories).map(
        async (dir) => await mkdir(path.join(root, dir), { recursive: true })
      )
    );
    const folder = path.join(root, "gateways/example");
    await mkdir(folder);
    await writeFile(
      path.join(folder, "item.ts"),
      `
      import { defineOpenAICompatibleGateway } from ${JSON.stringify(path.resolve(import.meta.dir, "../authoring.ts"))};
      export default defineOpenAICompatibleGateway({
        id: "example", title: "Example", baseURL: "https://example.org/v1",
        apiKeyEnv: "EXAMPLE_API_KEY", defaultModel: "text"
      });`
    );
    expect(await syncSourceIndex(false, root)).toBe(true);
    const adapter = ".generated/gateways/example/gateway.ts";
    const catalog = path.join(root, "gateways/catalog.ts");
    const contents = await readFile(catalog, "utf-8");
    expect(contents).toContain(adapter);
    expect(contents).not.toContain("class Gateway");
    expect(await readFile(path.join(project, adapter), "utf-8")).toContain(
      "export class Gateway"
    );
    expect(await syncSourceIndex(true, root)).toBe(false);
    await writeFile(catalog, "");
    await rejects(syncSourceIndex(true, root), /Stale gateways catalog/u);
  } finally {
    await rm(project, { recursive: true, force: true });
  }
});
