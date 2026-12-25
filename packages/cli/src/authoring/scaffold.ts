import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { registryNameSchema } from "../../../registry/registry-source";
import { pluginIdSchema } from "../../../registry/metadata";
import { toolNames, directories } from "../../../registry/item-conventions";
import registryPackage from "../../../registry/package.json";
import cliPackage from "../../package.json";
import { json, project } from "./project";

const workflow = `name: Registry
on: [push, pull_request]
permissions:
  contents: read
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - uses: oven-sh/setup-bun@v2
      - run: bun install --frozen-lockfile
      - run: bun run build
      - uses: actions/upload-artifact@v4
        with:
          name: registry
          path: public/r
`;

export const initRegistry = async (directory: string, displayName?: string) => {
  const folder = pluginIdSchema.parse(directory);
  const name = registryNameSchema.parse(displayName ?? folder);
  await mkdir(folder);
  await mkdir(path.join(folder, ".github/workflows"), { recursive: true });
  const files = {
    "package.json": json({
      name: folder,
      private: true,
      type: "module",
      scripts: {
        check: "chat-js registry check",
        dev: "chat-js registry dev",
        build: "chat-js registry build",
      },
      devDependencies: {
        "chat-js": cliPackage.version,
        "@chat-js/registry": registryPackage.version,
      },
    }),
    "registry.json": json({ name, homepage: "https://example.com" }),
    ".gitignore": "node_modules/\npublic/r/\n.env*\n",
    ".github/workflows/registry.yml": workflow,
    "README.md": `# ${name}

Use Node 24 and Bun. Edit the homepage in registry.json and run \`bun install\`.
Commit bun.lock. Run \`bunx chat-js registry add gateway ${folder}\` to start.
Supported kinds are gateway, tool, sandbox and plugin.

Run \`bun run check\` to validate, \`bun run dev\` to serve on loopback and
\`bun run build\` to generate public/r. Publish only that output directory.
Keep credentials out of item.ts and src. Registry commands execute local item.ts files.
`,
  };
  await Promise.all(
    Object.entries(files).map(async ([file, content]) => {
      await writeFile(path.join(folder, file), content, { flag: "wx" });
    })
  );
};

const example = (
  kind: keyof typeof directories,
  id: string
): Record<string, string> => {
  const title = id
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
  const item = (helper: string, fields: Record<string, unknown>) =>
    `import { ${helper} } from "@chat-js/registry";\n\nexport default ${helper}(${JSON.stringify({ ...(kind === "plugin" ? {} : { id }), title, ...fields }, null, 2)});\n`;
  switch (kind) {
    case "gateway": {
      return {
        "item.ts": item("defineOpenAICompatibleGateway", {
          baseURL: "https://api.example.com/v1",
          apiKeyEnv: `${id.toUpperCase().replaceAll("-", "_")}_API_KEY`,
          defaultModel: "example-model",
        }),
      };
    }
    case "sandbox": {
      return {
        "item.ts": item("defineSandboxItem", {
          persistent: true,
          runtimes: [],
        }),
        "src/sandbox.ts": `import { defineSandbox } from "eve/sandbox";
import { JustBashSandbox } from "eve/sandbox/just-bash";

export const environment = JustBashSandbox.environment();
export default defineSandbox(async () => await environment.open());
`,
      };
    }
    case "tool": {
      return {
        "item.ts": item("defineToolItem", {
          description: "Count words in text.",
        }),
        "src/tool.ts": `import { defineTool } from "eve/tools";
import { z } from "zod";

export const ${toolNames(id).toolExport} = defineTool({
  description: "Count words in text.",
  inputSchema: z.object({ text: z.string() }),
  execute: async ({ text }) => ({ words: text.trim() ? text.trim().split(/\\s+/).length : 0 }),
});
`,
      };
    }
    case "plugin": {
      return {
        "item.ts": item("definePluginItem", {
          requiresApp: "chat",
          dependencies: ["lucide-react"],
          description: "Add a link to the Chat sidebar.",
        }),
        "src/chat.slots.tsx": `"use client";

import type { SidebarActions as Target } from "@/integrations/chat/slots";
import { BookOpen } from "lucide-react";
import type { ComponentProps } from "react";

export function SidebarActions({ render }: ComponentProps<typeof Target>) {
  return render({ href: "https://chatjs.dev/docs", icon: BookOpen, label: "${title}" });
}
`,
      };
    }
    default: {
      throw new Error("Unsupported registry item");
    }
  }
};

export const addItem = async (
  root: string,
  kind: keyof typeof directories,
  name?: string
) => {
  const config = await project(root);
  const id =
    name === undefined
      ? pluginIdSchema.safeParse(config.name).data
      : pluginIdSchema.parse(name);
  if (id === undefined) {
    throw new Error(
      `This registry name cannot be used as an item ID. Run chat-js registry add ${kind} <id> with a lowercase ID such as my-item.`
    );
  }
  const parent = path.join(root, directories[kind]);
  await mkdir(parent, { recursive: true });
  const folder = path.join(parent, id);
  await mkdir(folder);
  await mkdir(path.join(folder, "src"));
  await Promise.all(
    Object.entries(example(kind, id)).map(async ([file, content]) => {
      await writeFile(path.join(folder, file), content, { flag: "wx" });
    })
  );
  return folder;
};
