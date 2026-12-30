// Early feedback only. Required keeps its full lint rules, tsc, original
// test runners, and installed apps (including a real worker crash).
import { execFileSync } from "node:child_process";
import { lstatSync } from "node:fs";

const base = process.argv.at(2);
if (base === undefined || !/^[\da-f]{40}$/u.test(base)) {
  throw new Error("Pass the full SHA of the base commit.");
}
const paths = execFileSync(
  "git",
  ["diff", "--no-renames", "--name-only", "-z", base, "HEAD", "--"],
  { encoding: "utf-8" }
)
  .split("\0")
  .filter(Boolean);
const present = paths.filter(
  (file) => lstatSync(file, { throwIfNoEntry: false })?.isFile() === true
);

const projects = [
  "apps/board",
  "apps/chat",
  "apps/site",
  "packages/cli",
  "packages/registry",
  "packages/registry-validation",
  "packages/thread",
  "scripts",
];
const changed = (dir: string) =>
  paths.some((file) => file.startsWith(`${dir}/`));
// Dependency tracing cannot see generated code, dynamic lookups or config.
// Treat removals, shared inputs and unrecognized paths as broad changes.
const broad =
  paths.length === 0 ||
  paths.length !== present.length ||
  paths.some(
    (file) =>
      !/^apps\/(?:board|chat|site)\//u.test(file) ||
      /(?:^|\/)(?:migrations|generated|fixtures)\/|(?:config|schema|\.d)\.|\.json$/u.test(
        file
      )
  );

const failures: string[] = [];
const run = async (...cmd: string[]) => {
  const result = await Bun.spawn(cmd, { stdout: "inherit", stderr: "inherit" })
    .exited;
  if (result !== 0) {
    failures.push(cmd.map((arg) => Bun.$.escape(arg)).join(" "));
  }
};

const checkProjects = async () =>
  await Promise.all(
    projects
      .filter((dir) => broad || changed(dir))
      .map(async (dir) => {
        await run(
          "bun",
          "check",
          "--threads=1",
          "--no-script",
          "--no-pretty",
          "-p",
          dir
        );
      })
  );

const source = present.filter((file) => /\.[cm]?[jt]sx?$/u.test(file));
const formatted = present.filter((file) =>
  /\.(?:[cm]?[jt]sx?|css|jsonc?|md|html|ya?ml)$/u.test(file)
);
await Promise.all([
  run("bun", "run", "--cwd", "apps/board", "host:sync"),
  (broad || changed("apps/site")) &&
    run("bun", "run", "--cwd", "packages/thread", "build"),
  run("node", "--test", "apps/board/tests/agent-claim.node.mts"),
  formatted.length > 0 &&
    run("node_modules/.bin/oxfmt", "--check", "--", ...formatted),
]);

await Promise.all([
  checkProjects(),
  run("bun", "scripts/check-project-boundaries.ts"),
  source.length > 0 && run("node_modules/.bin/oxlint", "--", ...source),
  run(
    "bun",
    "test",
    "--randomize",
    "--only-failures",
    "--isolate=modules",
    ...(broad ? [] : [`--changed=${base}`]),
    "./apps/board/lib",
    "./apps/board/tests",
    "./apps/site/components",
    "./apps/site/lib",
    "./apps/site/tests/home-assets.test.ts",
    "./packages/hosting/board",
    "./packages/hosting/readiness.test.ts",
    "./packages/chat-visual-tests/pages/coverage.test.ts"
  ),
  run(
    "bun",
    "test",
    "--randomize",
    "--only-failures",
    "--isolate=modules",
    "./scripts/cleanup-preview-database.test.ts",
    "./scripts/release-guard.test.ts",
    "./scripts/dev-health.test.ts",
    "./scripts/vercel-preview-environment.test.ts",
    "./scripts/vercel-preview-build.test.ts",
    "./scripts/chat-ci-scope.test.ts",
    "./scripts/playwright-task-graph.test.ts"
  ),
  changed("apps/chat") &&
    run("bun", "run", "--cwd", "apps/chat", "test:unit", "--changed", base),
]);

if (failures.length) {
  throw new Error(`Reproduce locally with Bun 1.5.0\n${failures.join("\n")}`);
}
