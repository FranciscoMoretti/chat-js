import { createRequire } from "node:module";
import { expect, test } from "vitest";
import path from "node:path";
import { z } from "zod";

const require = createRequire(import.meta.url);
const source = path.dirname(require.resolve("eve"));
const entryPath = path.join(source, "hosts/workflow/session/entry.js");
const { applyWorkflowTransform } = z
  .object({
    applyWorkflowTransform: z.function({
      input: [z.string(), z.string(), z.string(), z.string(), z.string()],
    }),
  })
  .parse(
    require(path.join(source, "internal/workflow-build/workflow-builders.js"))
  );

test.each(["workflow", "metadata", "client"] satisfies (
  | "workflow"
  | "metadata"
  | "client"
)[])(
  "EVE uses the session workflow identity required by sandbox inventory in %s mode",
  async (mode) => {
    const result = await applyWorkflowTransform(
      "entry.js",
      'async function workflowEntry() { "use workflow"; return "ok"; }',
      mode,
      entryPath,
      process.cwd()
    );
    expect(result).toMatchObject({
      workflowManifest: {
        workflows: {
          "entry.js": {
            workflowEntry: { workflowId: "workflow//eve//workflowEntry" },
          },
        },
      },
    });
  }
);
