// @ts-check
// `git push` to GitHub, through GitHub's API: each outgoing commit is made again there, with the
// same tree, message and parents, and GitHub signs the commits an app makes through its API. The
// branch then points at those signed commits, and so does the local branch: the same files, with
// new commit IDs. No credentials here: the sandbox's network policy adds them on the way out.
// Arguments are git's own, global options included, as `scripts/git` passes them.
import { spawnSync } from "node:child_process";

const GIT = (process.env.GIT_REAL ?? "") || "git";
const API = (
  (process.env.GITHUB_API_URL ?? "") ||
  "https://api.github.com"
).replace(/\/$/u, "");
const GITHUB =
  /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)(?<owner>[\w.-]+)\/(?<repo>[\w.-]+?)(?:\.git)?\/?$/u;
/** Git's global options that take their value as the next argument. */
const VALUED = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace"]);
/** More than this in one push is likely a branch git can't place on GitHub's history. */
const MAX_COMMITS = 500;
/** Push options this doesn't do that take a value as the next argument. */
const VALUED_PUSH = new Set([
  "-o",
  "--push-option",
  "--repo",
  "--receive-pack",
  "--exec",
]);
const IGNORED = new Set([
  "-v",
  "--verbose",
  "--progress",
  "--no-progress",
  "--verify",
  "--no-verify",
  "--force-if-includes",
  "--no-force-if-includes",
]);

class ExitError extends Error {
  /** @param {number} code - Process exit status.
   * @param {string} [message] - Optional error text. */
  constructor(code, message) {
    super(message);
    this.name = "ExitError";
    this.code = code;
  }
}

/** A push this can't do: say what instead.
 * @param {string} what - Unsupported operation.
 */
const refuse = (what) =>
  new ExitError(
    128,
    `fatal: git push here goes through GitHub's API so GitHub signs it, and ${what}.\nhint: ${GIT} push pushes without signing.`
  );

const argv = process.argv.slice(2);
let at = 0;
while (at < argv.length && argv[at] !== "push") {
  at += VALUED.has(argv[at]) ? 2 : 1;
}
const globals = argv.slice(0, at);

/** @param {string[]} args - Arguments after Git global options. */
const runGit = (args) =>
  spawnSync(GIT, [...globals, ...args], {
    encoding: "utf-8",
    maxBuffer: 1024 ** 3,
  });

/** @param {string[]} args - Arguments after Git global options.
 * @param {number | null} status - Git exit status.
 * @param {string | Buffer} stderr - Diagnostic output. */
const checkGit = (args, status, stderr) => {
  if (status !== 0) {
    throw new ExitError(
      1,
      `error: git ${args.join(" ")}: ${String(stderr).trim()}`
    );
  }
};

/** @param {string[]} args - Arguments after Git global options. */
const git = (args) => {
  const { status, stdout, stderr } = runGit(args);
  checkGit(args, status, stderr);
  return stdout.trimEnd();
};

/** @param {string[]} args - Arguments after Git global options. */
const gitBytes = (args) => {
  const { status, stdout, stderr } = spawnSync(GIT, [...globals, ...args], {
    maxBuffer: 1024 ** 3,
  });
  checkGit(args, status, stderr);
  return stdout;
};
/** @param {string} key - Git config key. */
const config = (key) => {
  const run = runGit(["config", "--get", key]);
  return run.status === 0 ? run.stdout.trim() : null;
};
/** @param {string} sha - Commit ID. */
const short = (sha) => sha.slice(0, 7);
/** @param {string} sha - Commit ID. */
const has = (sha) => runGit(["cat-file", "-e", `${sha}^{commit}`]).status === 0;
/** @param {string} a - Possible ancestor.
 * @param {string} b - Descendant. */
const ancestor = (a, b) =>
  runGit(["merge-base", "--is-ancestor", a, b]).status === 0;
/** @param {string} ref - Branch name or full ref. */
const branchName = (ref) => {
  if (ref.startsWith("refs/heads/")) {
    return ref.slice("refs/heads/".length);
  }
  if (ref.startsWith("refs/")) {
    throw refuse(`only branches can be pushed, not ${ref}`);
  }
  return ref;
};

const parseFlags = () => {
  const flags = {
    upstream: false,
    force: false,
    lease: false,
    quiet: false,
    del: false,
  };
  const positional = [];
  const unsupported = [];
  const rest = argv.slice(at + 1);
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === "--") {
      positional.push(...rest.slice(i + 1));
      break;
    }
    if (!arg.startsWith("-")) {
      positional.push(arg);
    } else if (arg === "-u" || arg === "--set-upstream") {
      flags.upstream = true;
    } else if (arg === "-f" || arg === "--force") {
      flags.force = true;
    } else if (arg === "-d" || arg === "--delete") {
      flags.del = true;
    } else if (arg === "-q" || arg === "--quiet") {
      flags.quiet = true;
    } else if (
      arg === "--force-with-lease" ||
      arg.startsWith("--force-with-lease=")
    ) {
      flags.lease = true;
    } else if (VALUED_PUSH.has(arg)) {
      i += 1;
      unsupported.push(arg, rest[i]);
    } else if (!IGNORED.has(arg)) {
      unsupported.push(arg);
    }
  }

  return { flags, positional, unsupported };
};

/** @param {string[]} specs - Push refspecs.
 * @param {{force:boolean, del:boolean}} flags - Options that change the ref.
 * @param {string} remote - Remote to push to.
 */
const resolveTargets = (specs, flags, remote) =>
  specs.map((spec) => {
    const force = flags.force || spec.startsWith("+");
    const bare = spec.replace(/^\+/u, "");
    const colon = bare.indexOf(":");
    const src = colon === -1 ? bare : bare.slice(0, colon);
    if (flags.del) {
      return { del: true, dst: branchName(bare) };
    }
    if (src === "") {
      return { del: true, dst: branchName(bare.slice(1)) };
    }
    const ref = runGit([
      "rev-parse",
      "--symbolic-full-name",
      src,
    ]).stdout.trim();
    if (ref.startsWith("refs/tags/")) {
      throw refuse("tags aren't supported");
    }
    const local = ref.startsWith("refs/heads/")
      ? ref.slice("refs/heads/".length)
      : null;
    const resolved = runGit(["rev-parse", "--verify", "-q", `${src}^{commit}`]);
    if (resolved.status !== 0) {
      throw new ExitError(1, `error: src refspec ${src} does not match any`);
    }
    const dst = colon === -1 ? local : branchName(bare.slice(colon + 1));
    if (dst === null || dst === "") {
      throw new ExitError(
        1,
        `error: name the branch to push ${src} to: git push ${remote} ${src}:<branch>`
      );
    }
    return { del: false, src, local, sha: resolved.stdout.trim(), dst, force };
  });

/** @param {Response} res - GitHub REST response. */
const parseResponse = async (res) => {
  const text = await res.text();
  /** @type {unknown} */
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text.slice(0, 200) };
  }
  const record = data !== null && typeof data === "object" ? data : {};
  const object = "object" in record ? record.object : record;
  const verification = "verification" in record ? record.verification : null;
  return {
    status: res.status,
    message:
      "message" in record && typeof record.message === "string"
        ? record.message
        : "",
    sha:
      object !== null &&
      typeof object === "object" &&
      "sha" in object &&
      typeof object.sha === "string"
        ? object.sha
        : "",
    verification:
      verification !== null &&
      typeof verification === "object" &&
      "verified" in verification &&
      "reason" in verification
        ? {
            verified: verification.verified === true,
            reason: String(verification.reason),
          }
        : null,
  };
};
/** @param {Awaited<ReturnType<typeof parseResponse>>} result - GitHub response.
 * @param {string} doing - Operation for the error message. */
const ok = (result, doing) => {
  const { status, message } = result;
  if (status >= 300) {
    throw new ExitError(
      1,
      `error: GitHub answered ${status} ${doing}: ${message}`.trimEnd()
    );
  }
  return result;
};
/** @param {string} branch - Branch name. */
const refPath = (branch) =>
  `/git/refs/heads/${branch.split("/").map(encodeURIComponent).join("/")}`;

/** @param {ReturnType<typeof parseFlags>} options - Parsed git push arguments. */
const resolvePush = ({ flags, positional, unsupported }) => {
  const current =
    runGit(["symbolic-ref", "-q", "--short", "HEAD"]).stdout.trim() || null;
  const remote =
    positional[0] ??
    ((current === null
      ? ""
      : (config(`branch.${current}.pushRemote`) ??
        config("remote.pushDefault") ??
        config(`branch.${current}.remote`) ??
        "")) ||
      "origin");
  const named = config(`remote.${remote}.url`) !== null;
  const url =
    config(`remote.${remote}.pushurl`) ??
    config(`remote.${remote}.url`) ??
    remote;
  const match = GITHUB.exec(url);
  if (!match?.groups) {
    // Not GitHub: nothing to sign, so it's git's own push.
    const run = spawnSync(GIT, argv, { stdio: "inherit" });
    throw new ExitError(run.status ?? 1);
  }
  const repo = `${match.groups.owner}/${match.groups.repo}`;
  if (flags.lease) {
    throw refuse(
      "the GitHub refs API cannot enforce --force-with-lease atomically"
    );
  }
  if (unsupported.length) {
    throw refuse(`${unsupported[0]} isn't supported`);
  }

  let specs = positional.slice(1);
  if (specs.length === 0) {
    if (current === null) {
      throw new ExitError(128, "fatal: You are not currently on a branch.");
    }
    const merge =
      config(`branch.${current}.remote`) === remote
        ? config(`branch.${current}.merge`)
        : null;
    specs = [`${current}:${merge ?? current}`];
  }
  const targets = resolveTargets(specs, flags, remote);

  return { repo, remote, named, url, targets };
};
const main = async () => {
  const options = parseFlags();
  const { flags } = options;
  const { repo, remote, named, url, targets } = resolvePush(options);
  /** @param {string} method - HTTP method.
   * @param {string} path - Repository endpoint.
   * @param {object} [body] - JSON request. */
  const api = async (method, path, body) => {
    /** @type {Record<string, string>} */
    const headers = {
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "factory-git-push",
    };
    if (process.env.GH_TOKEN !== undefined && process.env.GH_TOKEN !== "") {
      headers.authorization = `Bearer ${process.env.GH_TOKEN}`;
    }
    if (body) {
      headers["content-type"] = "application/json";
    }
    const res = await fetch(`${API}/repos/${repo}${path}`, {
      method,
      headers,
      body: body && JSON.stringify(body),
    });
    return await parseResponse(res);
  };
  /** @param {string} branch - Branch name. */
  const tipOf = async (branch) => {
    const res = await api(
      "GET",
      refPath(branch).replace("/git/refs/", "/git/ref/")
    );
    if (res.status === 404) {
      return null;
    }
    const { sha } = ok(res, `reading ${branch}`);
    if (!sha) {
      throw new ExitError(1, "error: missing GitHub branch SHA");
    }
    return sha;
  };

  // What GitHub already has, so each blob and tree goes up once.
  const blobs = new Set();
  const trees = new Set();
  /** @param {string} commit - Commit to copy.
   * @param {string | undefined} parent - First parent, if present.
   * @param {string} tree - Expected tree ID. */
  const sendTree = async (commit, parent, tree) => {
    if (trees.has(tree)) {
      return;
    }
    const base =
      parent === undefined ? null : git(["rev-parse", `${parent}^{tree}`]);
    if (base === tree) {
      trees.add(tree);
      return;
    }
    const fields = git([
      "diff-tree",
      "-r",
      "-z",
      "--no-commit-id",
      "--no-renames",
      "--raw",
      ...(parent === undefined ? ["--root", commit] : [parent, commit]),
    ]).split("\0");
    const entries = [];
    for (let i = 0; i + 1 < fields.length; i += 2) {
      const [from, to, , sha, status] = fields[i].slice(1).split(" ");
      const mode = status === "D" ? from : to;
      entries.push({
        path: fields[i + 1],
        mode,
        type: mode === "160000" ? "commit" : "blob",
        sha: status === "D" ? null : sha,
      });
    }
    const uploads = [
      ...new Set(
        entries.flatMap((e) =>
          e.type === "blob" && e.sha !== null && !blobs.has(e.sha)
            ? [e.sha]
            : []
        )
      ),
    ];
    await Promise.all(
      Array.from({ length: Math.min(8, uploads.length) }, async () => {
        for (let sha = uploads.pop(); sha !== undefined; sha = uploads.pop()) {
          const content = gitBytes(["cat-file", "blob", sha]).toString(
            "base64"
          );
          const made = ok(
            // oxlint-disable-next-line no-await-in-loop -- Each upload worker must finish its blob before taking another from the bounded queue.
            await api("POST", "/git/blobs", { content, encoding: "base64" }),
            `uploading blob ${short(sha)}`
          );
          if (made.sha !== sha) {
            throw new ExitError(
              1,
              `error: GitHub stored blob ${short(sha)} as ${short(made.sha)}; nothing was published`
            );
          }
          blobs.add(sha);
        }
      })
    );
    const made = ok(
      await api("POST", "/git/trees", {
        ...(base === null ? {} : { base_tree: base }),
        tree: entries,
      }),
      `building the tree of ${short(commit)}`
    );
    if (made.sha !== tree) {
      throw new ExitError(
        1,
        `error: GitHub built tree ${short(made.sha)} for ${short(commit)}, not ${short(tree)}; nothing was published`
      );
    }
    trees.add(tree);
  };

  /** @param {{local:string|null, dst:string}} target - Local and remote branch names. */
  const track = (target) => {
    if (
      flags.upstream &&
      named &&
      target.local !== null &&
      target.local !== ""
    ) {
      runGit([
        "branch",
        "-q",
        `--set-upstream-to=${remote}/${target.dst}`,
        target.local,
      ]);
    }
  };
  /** @type {string[]} */
  const lines = [];
  /** @type {string[]} */
  const notes = [];
  /** @param {string} sha - Local commit.
   * @param {string | null} remoteTip - Existing remote tip.
   * @param {string} arrow - Ref names for diagnostics.
   */
  const signCommits = async (sha, remoteTip, arrow) => {
    // Everything GitHub lacks: what no remote branch reaches, oldest first.
    const known = remoteTip !== null && has(remoteTip) ? [remoteTip] : [];
    const outgoing = git([
      "rev-list",
      "--reverse",
      "--topo-order",
      sha,
      "--not",
      ...known,
      named ? `--remotes=${remote}` : "--remotes",
    ])
      .split("\n")
      .filter(Boolean);
    if (outgoing.length > MAX_COMMITS) {
      throw new ExitError(
        1,
        `error: ${arrow} would make ${outgoing.length} commits on GitHub, past ${MAX_COMMITS}: is it based on ${remote}'s history? git fetch ${remote}, then push again`
      );
    }
    /** @type {Map<string,string>} */
    const signed = new Map();
    for (const commit of outgoing) {
      const [, ...parents] = git([
        "rev-list",
        "--parents",
        "-n1",
        commit,
      ]).split(" ");
      const tree = git(["rev-parse", `${commit}^{tree}`]);
      // oxlint-disable-next-line no-await-in-loop -- The commit can only reference a tree after GitHub accepts it.
      await sendTree(commit, parents[0], tree);
      const raw = gitBytes(["cat-file", "commit", commit]).toString("utf-8");
      const cut = raw.indexOf("\n\n");
      const message = cut === -1 ? "" : raw.slice(cut + 2);
      // No author or committer: GitHub signs only what it makes as the app.
      const made = ok(
        // oxlint-disable-next-line no-await-in-loop -- Later commits need the signed SHA of each parent.
        await api("POST", "/git/commits", {
          message,
          tree,
          parents: parents.map((p) => signed.get(p) ?? p),
        }),
        `making ${short(commit)}`
      );
      if (made.verification && !made.verification.verified) {
        notes.push(
          `warning: GitHub didn't sign ${short(made.sha)} (${made.verification.reason})`
        );
      }
      if (!made.sha) {
        throw new ExitError(1, "error: missing GitHub commit SHA");
      }
      signed.set(commit, made.sha);
    }
    return { tip: signed.get(sha) ?? sha, count: signed.size };
  };

  let failed = false;
  /**
   * @param {{local: string|null, dst: string, sha: string}} t - Branch being pushed.
   * @param {string} tip - Signed remote SHA.
   * @param {number} count - Number of recreated commits.
   */
  const updateLocal = (t, tip, count) => {
    // Bring GitHub's commits back, and move the local branch onto them: same trees, so the
    // working tree and the index stay as they are.
    const into = named
      ? `+refs/heads/${t.dst}:refs/remotes/${remote}/${t.dst}`
      : `refs/heads/${t.dst}`;
    const fetched =
      runGit(["fetch", "-q", named ? remote : url, into]).status === 0;
    if (t.local !== null && t.local !== "" && tip !== t.sha) {
      const moved =
        fetched &&
        runGit([
          "update-ref",
          "-m",
          "push: GitHub's signed commits",
          `refs/heads/${t.local}`,
          tip,
          t.sha,
        ]).status === 0;
      notes.push(
        moved
          ? `GitHub signed ${count} commit${count === 1 ? "" : "s"}: ${t.local} is now ${short(tip)}, with the same files`
          : `warning: ${t.local} still has the unsigned commits: git fetch ${remote} && git reset --keep ${short(tip)}`
      );
    }
  };
  /** @param {ReturnType<typeof resolveTargets>[number]} t - One destination ref. */
  const pushTarget = async (t) => {
    if (t.sha === undefined) {
      const res = await api("DELETE", refPath(t.dst));
      if (res.status === 404 || res.status === 422) {
        lines.push(` ! [rejected]        ${t.dst} (remote ref does not exist)`);
        failed = true;
        return;
      }
      ok(res, `deleting ${t.dst}`);
      if (named) {
        runGit(["update-ref", "-d", `refs/remotes/${remote}/${t.dst}`]);
      }
      lines.push(` - [deleted]         ${t.dst}`);
      return;
    }

    const remoteTip = await tipOf(t.dst);
    const arrow = `${t.local ?? t.src} -> ${t.dst}`;
    if (remoteTip === t.sha) {
      track(t);
      lines.push(` = [up to date]      ${arrow}`);
      return;
    }
    if (remoteTip !== null && !has(remoteTip)) {
      runGit(["fetch", "-q", url, `refs/heads/${t.dst}`]);
    }
    if (
      remoteTip !== null &&
      !t.force &&
      !(has(remoteTip) && ancestor(remoteTip, t.sha))
    ) {
      lines.push(` ! [rejected]        ${arrow} (non-fast-forward)`);
      notes.push(
        `hint: GitHub's ${t.dst} has commits you don't have. Fetch and merge or rebase, then push again.`
      );
      failed = true;
      return;
    }

    const { tip, count } = await signCommits(t.sha, remoteTip, arrow);
    const res =
      remoteTip === null
        ? await api("POST", "/git/refs", {
            ref: `refs/heads/${t.dst}`,
            sha: tip,
          })
        : await api("PATCH", refPath(t.dst), { sha: tip, force: t.force });
    if (res.status === 422) {
      lines.push(
        ` ! [rejected]        ${arrow} (${remoteTip === null ? "already exists" : "non-fast-forward"})`
      );
      notes.push(
        `hint: ${t.dst} changed on GitHub during the push. Fetch and merge or rebase, then push again.`
      );
      failed = true;
      return;
    }
    ok(res, `moving ${t.dst}`);
    if (remoteTip === null) {
      lines.push(` * [new branch]      ${arrow}`);
    } else if (t.force && !(has(remoteTip) && ancestor(remoteTip, t.sha))) {
      lines.push(
        ` + ${short(remoteTip)}...${short(tip)} ${arrow} (forced update)`
      );
    } else {
      lines.push(`   ${short(remoteTip)}..${short(tip)}  ${arrow}`);
    }

    updateLocal(t, tip, count);
    track(t);
  };
  for (const target of targets) {
    // oxlint-disable-next-line no-await-in-loop -- Each ref update can change the local refs used by the next refspec.
    await pushTarget(target);
  }

  if (!flags.quiet || failed) {
    process.stderr.write(`To ${url}\n${lines.join("\n")}\n`);
    if (failed) {
      process.stderr.write(`error: failed to push some refs to '${url}'\n`);
    }
  }
  const visibleNotes =
    flags.quiet && !failed
      ? notes.filter((note) => note.startsWith("warning:"))
      : notes;
  if (visibleNotes.length) {
    process.stderr.write(`${visibleNotes.join("\n")}\n`);
  }
  if (failed) {
    throw new ExitError(1);
  }
};

try {
  await main();
} catch (error) {
  if (!(error instanceof ExitError)) {
    throw error;
  }
  if (error.message) {
    process.stderr.write(`${error.message}\n`);
  }
  process.exit(error.code);
}
