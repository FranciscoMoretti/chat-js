import { expect, test } from "bun:test";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { parseJsonObject, requireJsonObject } from "./json-object";
import { prepareScaffoldUi } from "./scaffold-ui";
import { uiBases } from "../../../registry/ui-bases";
import type { UiBase } from "../../../registry/ui-bases";
import {
  uiImplementations,
  uiSourcePath,
} from "../../../registry/ui-implementations";

const root = path.resolve(import.meta.dir, "../../../..");
const core = uiImplementations.filter(
  (entry) =>
    entry.source.startsWith("apps/chat/") ||
    entry.source.startsWith("packages/ui/next/")
);
const createFixture = async (base: UiBase): Promise<string> => {
  const cwd = await mkdtemp(path.join(tmpdir(), "native-selection-"));
  await Promise.all(
    ["app", "hooks", "providers", "lib"].map(async (directory) => {
      await mkdir(path.join(cwd, directory));
    })
  );
  await writeFile(
    path.join(cwd, "components.json"),
    JSON.stringify({
      style: `${base}-nova`,
      registries: { "@chatjs": "https://chatjs.dev/r/{name}.json" },
    })
  );
  await Promise.all(
    core
      .flatMap((entry) => [
        ...new Set(uiBases.map((variant) => uiSourcePath(entry, variant))),
      ])
      .map(async (file) => {
        const destination = path.join(
          cwd,
          file.replace(/^(?:apps\/chat|packages\/ui\/next)\//u, "")
        );
        await mkdir(path.dirname(destination), { recursive: true });
        await writeFile(
          destination,
          await readFile(path.join(root, file), "utf-8")
        );
      })
  );
  return cwd;
};

test.each(uiBases)(
  "fresh %s scaffold selects native files and removes alternatives",
  async (base) => {
    const cwd = await createFixture(base);
    try {
      await prepareScaffoldUi(cwd);
      const config = parseJsonObject(
        await readFile(path.join(cwd, "components.json"), "utf-8"),
        "components.json"
      );
      const registries = requireJsonObject(config.registries, "registries");
      const namespace = base === "base" ? "" : `${base}/`;
      expect(registries["@chatjs"]).toBe(
        `https://chatjs.dev/r/${namespace}{name}.json`
      );
      await Promise.all(
        core.map(async (entry) => {
          expect(await readFile(path.join(cwd, entry.target), "utf-8")).toBe(
            await readFile(path.join(root, uiSourcePath(entry, base)), "utf-8")
          );
          expect(
            await Bun.file(
              path.join(
                cwd,
                uiSourcePath(entry, "radix").replace(
                  /^(?:apps\/chat|packages\/ui\/next)\//u,
                  ""
                )
              )
            ).exists()
          ).toBe(false);
        })
      );
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  }
);

test.each(["base", "radix"] as const)(
  "missing %s implementation leaves scaffold sources and config untouched",
  async (missing) => {
    const cwd = await createFixture("radix");
    try {
      const [entry] = core;
      const missingPath =
        missing === "base"
          ? entry.target
          : uiSourcePath(entry, "radix").replace(
              /^(?:apps\/chat|packages\/ui\/next)\//u,
              ""
            );
      await rm(path.join(cwd, missingPath));
      const source =
        'import { Button } from "@/components/ui/button"; export const View = () => <Button render={<a href="/" />} />;';
      await writeFile(path.join(cwd, "components/sentinel.tsx"), source);
      const config = await readFile(path.join(cwd, "components.json"), "utf-8");
      const error = await prepareScaffoldUi(cwd).catch(String);
      expect(error).toContain(
        `Missing native ${missing === "base" ? "Base" : "Radix"} implementation`
      );
      expect(
        await readFile(path.join(cwd, "components/sentinel.tsx"), "utf-8")
      ).toBe(source);
      expect(await readFile(path.join(cwd, "components.json"), "utf-8")).toBe(
        config
      );
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  }
);
