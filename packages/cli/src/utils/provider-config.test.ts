import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";

import path from "node:path";
import { tmpdir } from "node:os";

import { readProviderId } from "./provider-config";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map(async (root) => {
      await rm(root, { force: true, recursive: true });
    })
  );
});
test("provider replacement recognizes literal wrappers and refuses unknown installed IDs", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "chatjs-provider-"));
  roots.push(root);
  await mkdir(path.join(root, "chatjs/providers"), { recursive: true });
  const file = path.join(root, "chatjs/providers/gateway-defaults.ts");
  await writeFile(
    file,
    'export const gatewayType = ("openai" as const) satisfies string;'
  );
  expect(await readProviderId(root, "gateway")).toBe("openai");
  await writeFile(file, "export const gatewayType = `openai`;");
  expect(await readProviderId(root, "gateway")).toBe("openai");
  await writeFile(file, "export const gatewayType = process.env.GATEWAY;");
  expect(readProviderId(root, "gateway")).rejects.toThrow("Cannot determine");
});
