import { expect, test } from "bun:test";
import path from "node:path";
import { workerRoot } from "../lib/eve/worker-root";
// Run the worker's own compiler against the authored source, before bundling.
import { applyWorkflowTransform } from "../integrations/factory/node_modules/eve/dist/src/internal/workflow-bundle/workflow-builders.js";

test("EVE registers the Board answer workflow and its durable write step", async () => {
  const root = path.resolve(import.meta.dir, "..", workerRoot);
  const file = "agent/lib/publish-answer.ts";
  const source = path.join(root, file);
  const { workflowManifest } = await applyWorkflowTransform(
    file,
    await Bun.file(source).text(),
    "metadata",
    source,
    root
  );
  expect(
    workflowManifest.workflows?.[file]?.publishBoardAnswer?.workflowId
  ).toBe("workflow//./agent/lib/publish-answer//publishBoardAnswer");
  expect(workflowManifest.steps?.[file]?.postAnswer?.stepId).toBe(
    "step//./agent/lib/publish-answer//postAnswer"
  );
});
