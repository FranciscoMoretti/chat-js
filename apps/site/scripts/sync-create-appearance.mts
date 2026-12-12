import { readFile, writeFile } from "node:fs/promises";
import { appIconPreviewSource } from "../../../packages/ui/next/scripts/configure-app-icons.mts";

const files = await Promise.all(
  [
    "scripts/app-icon-catalog.json",
    "scripts/configure-app-icons.mts",
    "scripts/apply-appearance.mts",
    "components/composer/tool-display.ts",
    "components/sidebar-top-row.tsx",
    "components/sidebar-toggle.tsx",
  ].map(async (path) => ({
    path,
    target: `~/${path}`,
    type: "registry:file",
    content: await readFile(
      new URL(`../../chat/${path}`, import.meta.url),
      "utf-8"
    ),
  }))
);

const check = process.argv.includes("--check");
const sync = async (path: string, content: string) => {
  const file = new URL(`../${path}`, import.meta.url);
  if (!check) {
    await writeFile(file, content);
  } else if ((await readFile(file, "utf-8")) !== content) {
    throw new Error(
      `${path} is stale. Run bun --cwd apps/site run sync:create.`
    );
  }
};

await Promise.all([
  sync(
    "components/create-preview/application-icons.generated.tsx",
    appIconPreviewSource()
  ),
  sync(
    "public/create/appearance.json",
    `${JSON.stringify(
      {
        $schema: "https://ui.shadcn.com/schema/registry-item.json",
        name: "chatjs-appearance",
        title: "ChatJS appearance",
        type: "registry:item",
        description:
          "Share the selected icon library across ChatJS app controls.",
        files,
      },
      null,
      2
    )}\n`
  ),
]);
