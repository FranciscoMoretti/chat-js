import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(
  new URL("bin/eve.js", import.meta.resolve("eve/package.json"))
);
const result = spawnSync(
  process.execPath,
  [cli, "info", ...process.argv.slice(2)],
  {
    stdio: "inherit",
  }
);
if (result.error) {
  throw result.error;
}
process.exitCode = result.status ?? 1;
