import { readFile, writeFile } from "node:fs/promises";
import { appIconPreviewSource } from "../../chat/scripts/configure-app-icons.mts";

const files = await Promise.all(
  [
    "scripts/app-icon-catalog.json",
    "scripts/configure-app-icons.mts",
    "scripts/apply-appearance.mts",
    "components/composer/tool-display.ts",
    "components/sidebar-top-row.tsx",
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

await Promise.all([
  writeFile(
    new URL(
      "../components/create-preview/application-icons.generated.tsx",
      import.meta.url
    ),
    appIconPreviewSource()
  ),
  writeFile(
    new URL("../public/create/appearance.json", import.meta.url),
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
