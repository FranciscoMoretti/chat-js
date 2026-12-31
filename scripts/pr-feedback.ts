// Early feedback only. Required keeps its full lint rules, tsc, original
// test runners, and installed apps (including a real worker crash).
import { execFileSync } from "node:child_process";
import { lstatSync } from "node:fs";
import { feedbackScope } from "./pr-feedback-scope";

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

const { broad, chat, projects } = feedbackScope(
  paths,
  rewritten || paths.length !== present.length
);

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
    projects.map(async (dir) => {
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
const shard = process.argv.at(4);
// Include the order in the reproduction command. Bun accepts a 32-bit seed.
const seed = String(Math.floor(Date.now() / 1000));
const checkChat = async () => {
  if (chat) {
    await run(
      "bun",
      "run",
      "--cwd",
      "apps/chat",
      "test:unit",
      // Shuffle cases inside each file while Vitest schedules slower files first.
      "--sequence.shuffle.tests",
      `--sequence.seed=${seed}`,
      ...(shard === undefined ? [] : [`--shard=${shard}`]),
      ...(broad ? [] : ["--changed", base])
    );
  }
};

// One Chat shard shares the core job. Local checks still run the
// whole selection in one process.
const checkCore = async () => {
  await Promise.all([
    run("bun", "run", "--cwd", "apps/board", "host:sync"),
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
      `--seed=${seed}`,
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
      `--seed=${seed}`,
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
      "./scripts/pr-feedback-scope.test.ts",
      "./scripts/playwright-task-graph.test.ts"
    ),
    checkChat(),
  ]);
};

if (part === "--scope") {
  console.log(`chat=${chat}`);
} else if (part === "--chat") {
  await checkChat();
} else {
  await checkCore();
}

if (failures.length) {
  throw new Error(`Reproduce locally with Bun 1.5.0\n${failures.join("\n")}`);
}
