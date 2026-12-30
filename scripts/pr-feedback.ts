// Early feedback only. Required keeps its full lint rules, tsc, original
// test runners, and installed apps (including a real worker crash).
import { execFileSync } from "node:child_process";
import { lstatSync } from "node:fs";

const base = process.argv.at(2);
if (base === undefined || !/^[\da-f]{40}$/u.test(base)) {
  throw new Error("Pass the full SHA of the base commit.");
}
// A force push can revert changes made only on the remote. Test runners
// that compare against the merge base cannot see those paths.
const incremental = process.argv.includes("--incremental");
const rewritten =
  incremental &&
  Bun.spawnSync(["git", "merge-base", "--is-ancestor", base, "HEAD"])
    .exitCode !== 0;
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

const changed = (dir: string) =>
  paths.some((file) => file.startsWith(`${dir}/`));
// Dependency tracing cannot see generated code, dynamic lookups or config.
// Treat removals, shared inputs and unrecognized paths as broad changes.
const broad =
  rewritten ||
  paths.length === 0 ||
  paths.length !== present.length ||
  paths.some(
    (file) =>
      !/^apps\/(?:board|chat|site)\//u.test(file) ||
      /(?:^|\/)(?:migrations|generated|fixtures)\/|(?:config|schema|\.d)\.|\.json$/u.test(
        file
      )
  );

// Vitest parses newline-delimited Git output. Quoted names need a full
// Chat run, as do deleted files whose import edges are already gone.
const fullChat =
  rewritten ||
  paths.some(
    (file) =>
      JSON.stringify(file) !== `"${file}"` ||
      Buffer.byteLength(file) !== file.length ||
      file.includes("\u007F")
  ) ||
  paths.length !== present.length;

const failures: string[] = [];
const run = async (...cmd: string[]) => {
  const result = await Bun.spawn(cmd, { stdout: "inherit", stderr: "inherit" })
    .exited;
  if (result !== 0) {
    failures.push(cmd.map((arg) => Bun.$.escape(arg)).join(" "));
  }
};

const checkProjects = async () => {
  const check = ["bun", "check", "--no-script", "--no-pretty"];
  if (incremental) {
    check.push("-i");
  }
  if (broad) {
    await run(...check, "-b", "tsconfig.feedback.json");
    return;
  }
  await Promise.all(
    ["apps/board", "apps/chat", "apps/site"]
      .filter(changed)
      .map(async (dir) => {
        await run(...check, "-p", dir);
      })
  );
};

// All changed files can legitimately be excluded by the repository configs.
const matches = ["--no-error-on-unmatched-pattern", "--"];
const source = present.filter((file) => /\.[cm]?[jt]sx?$/u.test(file));
const formatted = present.filter((file) =>
  /\.(?:[cm]?[jt]sx?|css|jsonc?|md|html|ya?ml)$/u.test(file)
);
const part = process.argv.at(3);
const checkChat = async (shard?: "1/2" | "2/2") => {
  if (changed("apps/chat")) {
    await run(
      "bun",
      "run",
      "--cwd",
      "apps/chat",
      "test:unit",
      ...(shard ? [`--shard=${shard}`] : []),
      ...(fullChat ? [] : ["--changed", base])
    );
  }
};

// The lighter Chat shard shares the core job. Local checks still run the
// whole selection in one process.
const checkCore = async () => {
  await Promise.all([
    run("bun", "run", "--cwd", "apps/board", "host:sync"),
    (broad || changed("apps/site")) &&
      run("bun", "run", "--cwd", "packages/thread", "build"),
    run("node", "--test", "apps/board/tests/agent-claim.node.mts"),
    formatted.length > 0 &&
      run("node_modules/.bin/oxfmt", "--check", ...matches, ...formatted),
  ]);

  await Promise.all([
    checkProjects(),
    run("bun", "scripts/check-project-boundaries.ts"),
    source.length > 0 && run("node_modules/.bin/oxlint", ...matches, ...source),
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
      "./packages/hosting/board",
      "./packages/hosting/readiness.test.ts"
    ),
    run(
      "bun",
      "test",
      "--randomize",
      "--only-failures",
      "--isolate=modules",
      // Route and asset coverage discovers files at runtime, outside the import graph.
      "./apps/site/tests/home-assets.test.ts",
      "./packages/chat-visual-tests/pages/coverage.test.ts",
      "./scripts/cleanup-preview-database.test.ts",
      "./scripts/release-guard.test.ts",
      "./scripts/dev-health.test.ts",
      "./scripts/vercel-preview-environment.test.ts",
      "./scripts/vercel-preview-build.test.ts",
      "./scripts/chat-ci-scope.test.ts",
      "./scripts/playwright-task-graph.test.ts"
    ),
    checkChat(part === "--core" ? "2/2" : undefined),
  ]);
};
await (part === "--chat" ? checkChat("1/2") : checkCore());

if (failures.length) {
  throw new Error(`Reproduce locally with Bun 1.5.0\n${failures.join("\n")}`);
}
