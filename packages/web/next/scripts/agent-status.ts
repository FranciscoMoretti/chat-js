#!/usr/bin/env bun
import {
  inspectInstalledItems,
  validateStorage,
} from "./installed-environment-validation";
import { config as loadEnv } from "dotenv";
import { toolRequirements } from "../chatjs/generated/tool-requirements";
import { missingToolConfiguration } from "../lib/eve/tool-configuration";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ quiet: true });

const status = (name: string, missing: readonly string[]) => ({
  name,
  installation: "installed",
  configuration: missing.length > 0 ? "incomplete" : "present",
  connection: "not-checked",
  verification: "not-run",
  missing,
});
const tools = Object.entries(toolRequirements).map(([name, definition]) => ({
  ...status(name, missingToolConfiguration(name)),
  capability: definition.id,
}));
const installedPlugins = await inspectInstalledItems(
  "chatjs/plugins",
  process.env
);
const storage = validateStorage(process.env);
const plugins = installedPlugins.map(({ name, missing, requiresStorage }) =>
  status(
    name,
    requiresStorage && storage !== null
      ? [...missing, ...storage.missing]
      : missing
  )
);
if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ tools, plugins }, null, 2));
} else {
  console.log(
    "Agent setup — configuration presence only; no live checks have run."
  );
  for (const tool of [...tools, ...plugins]) {
    console.log(
      `${tool.name}: installed; configuration ${tool.configuration}; connection ${tool.connection}; verification ${tool.verification}`
    );
    for (const requirement of tool.missing) {
      console.log(`  Configure ${requirement} in .env.local.`);
    }
  }
  console.log(
    "After configuring missing values, rerun chat-js setup. Run bun check-env for full application validation. Verify connections and execution separately."
  );
}
process.exitCode = [...tools, ...plugins].some(
  (tool) => tool.configuration === "incomplete"
)
  ? 1
  : 0;
