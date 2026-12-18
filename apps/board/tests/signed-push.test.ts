import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const helper = path.resolve(
  import.meta.dir,
  "../integrations/factory/agent/lib/git/git-push.mjs"
);

test("a signed Board push uses the new parent SHA and publishes only the final commit", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "board-push-"));
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "test",
    PATH: process.env.PATH,
    HOME: cwd,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_ALLOW_PROTOCOL: "file",
  };
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd, env, encoding: "utf-8" }).trim();
  const commits: unknown[] = [];
  const refs: unknown[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const route = new URL(request.url).pathname;
      if (route === "/repos/demo/example/git/ref/heads/main") {
        return new Response(null, { status: 404 });
      }
      if (route === "/repos/demo/example/git/trees") {
        return Response.json({ sha: git("rev-parse", "HEAD^{tree}") });
      }
      if (route === "/repos/demo/example/git/commits") {
        commits.push(await request.json());
        return Response.json({ sha: `signed-${commits.length}` });
      }
      if (route === "/repos/demo/example/git/refs") {
        refs.push(await request.json());
        return Response.json({});
      }
      return new Response(null, { status: 400 });
    },
  });
  try {
    git("init", "-q", "-b", "main");
    git("config", "user.name", "Fixture");
    git("config", "user.email", "test@example.com");
    git("remote", "add", "origin", "https://github.com/demo/example.git");
    git("commit", "--allow-empty", "-qm", "first");
    git("commit", "--allow-empty", "-qm", "second");
    const tree = git("rev-parse", "HEAD^{tree}");
    const child = Bun.spawn(["node", helper, "push", "origin", "main"], {
      cwd,
      env: { ...env, GITHUB_API_URL: server.url.origin },
      stderr: "pipe",
    });
    const errors = await new Response(child.stderr).text();
    expect(await child.exited, errors).toBe(0);
    expect(commits).toEqual([
      { message: "first\n", tree, parents: [] },
      { message: "second\n", tree, parents: ["signed-1"] },
    ]);
    expect(refs).toEqual([{ ref: "refs/heads/main", sha: "signed-2" }]);
  } finally {
    await server.stop(true);
    await rm(cwd, { recursive: true, force: true });
  }
});
