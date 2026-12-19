import nodePath from "node:path";
import { z } from "zod";
import { application } from "../app.config.ts";
import { usesVercelGateway } from "./gateway.ts";
import type { Board, ChannelsPage, MessageView } from "@vercel/board";
import { byAgent } from "./board/identity.ts";
import { ownRepo } from "./board/channels.ts";
import { githubScope } from "./github.ts";
import { projectOf } from "./project.ts";
import type { Project } from "./project.ts";

// The launcher's steps: each is a short list of tasks, checked from this deployment as it is now.
// Nothing here writes anything.

/** Where a task sends you: a page of the dashboard, or a file on GitHub. */
export interface Link {
  href: string;
  label: string;
}

/** What helps do a task: one short line, a link that reads on after it, and the commands to run. */
export interface Help {
  hint?: string;
  link?: Link;
  commands?: string[];
  repository?: string;
}

/**
 * One task of a step, named for what to do ("Create a GitHub connector") whether it's done or not. A
 * name in its label (a channel, a repo, a connector) goes in backticks, and stands out on the page.
 */
export type Task = { label: string; done: boolean } & Help;

export type StepId = "vercel" | "github" | "slack" | "try";

/** What Vercel Connect needs to mint a GitHub token for some repos alone. */
type Scope = NonNullable<ReturnType<typeof githubScope>>;

/** A step is done once each of its tasks is. An optional one never holds up the rest. */
export interface Step {
  id: StepId;
  title: string;
  optional?: boolean;
  tasks: Task[];
}

export const isDone = (step: Step) => step.tasks.every((task) => task.done);

interface Setup {
  steps: Step[];
  found: Found;
}

/** This deployment on its board: who it writes as, and what it may do there, by channel pattern. */
export interface Me {
  principal: string;
  can: Record<string, readonly string[]>;
}

export interface Found {
  me: Me | null;
  waiting: number | null;
  unmapped: string[];
}

/** How many messages one read of the factory's channels asks for. */
export const READ = 200;

type Env = Record<string, string | undefined>;

/** What the board syncs, as its route configures it: the checks look for these. */
export interface Synced {
  connectors: { github: string; slack: string | null };
  repoChannels: Record<string, string>;
  slackChannels: Record<string, string>;
  /** The board's name, or null for the team's default board. */
  board: string | null;
  /** This factory's own channel on the board: it hears that one and the ones under it. */
  home: string;
}

/** What the checks reach: the environment, the network, and the board. Tests pass their own. */
export interface Deps {
  env: Env;
  synced: Synced;
  fetch: typeof fetch;
  /** This deployment's OIDC token. */
  oidc: () => Promise<string>;
  /** A Connect connector's app token, or with `scope`, one for those GitHub repos alone. */
  connect: (connector: string, scope?: Scope) => Promise<string>;
  /** AI Gateway's balance, in dollars. */
  credits?: () => Promise<number>;
  /** Who this deployment is on its board, and what it may do there, by channel pattern. Rejects with the board's own error when it can't use it. */
  me: () => Promise<Me>;
  /** The board's latest messages in a channel, or with a trailing `/` in it and every channel under it, newest last. */
  messages: (query: {
    channel: string;
    limit: number;
  }) => Promise<MessageView[]>;
  /** A file of this factory as it was deployed, by its path from the project's root, to link to its lines. Nothing when it can't be read. */
  source: (file: string) => string | undefined;
}

const TITLES: Record<StepId, string> = {
  vercel: "Vercel",
  github: "GitHub",
  slack: "Slack",
  try: "Try it",
};

const step = (id: StepId, tasks: Task[], optional = false): Step => ({
  id,
  title: TITLES[id],
  ...(optional ? { optional } : {}),
  tasks,
});

const done = (label: string, help: Help = {}): Task => ({
  label,
  done: true,
  ...help,
});
const todo = (label: string, help: Help = {}): Task => ({
  label,
  done: false,
  ...help,
});

/** Names, as a label carries them. */
const named = (...names: string[]) =>
  names.map((name) => `\`${name}\``).join(", ");

/** One command that creates a connector for this project and sends its webhooks to the board, from any directory. */
const createConnector = (
  service: "github" | "slack",
  connector: string,
  project: Project
) =>
  `vercel connect create ${service} --name ${connector.split("/")[1] ?? "factory"} --triggers --trigger-project ${project?.name ?? "<project>"} --trigger-path /api/board/webhooks/${service}${project ? ` --scope ${project.team}` : ""}`;

const errorCode = (value: unknown) =>
  typeof value === "object" &&
  value !== null &&
  "code" in value &&
  typeof value.code === "string"
    ? value.code
    : "";

/**
 * A connector that's on this team for another project: Connect refuses this project its tokens, and
 * refuses to create it again. So the task is to attach it, with this project as one of the places its
 * webhooks go, or to give this factory's another name.
 */
const taken = (error: unknown) => errorCode(error) === "forbidden";

const attach = (
  deps: Deps,
  service: "github" | "slack",
  connector: string,
  project: Project
): Task =>
  todo(`Attach ${named(connector)} to this project`, {
    hint: "It's on this team for another project.",
    ...sourceLink(
      deps,
      service === "slack" ? SLACK_FILE : CHANNELS_FILE,
      "Use another name",
      (lines) =>
        lines.findIndex((line) =>
          line.startsWith(
            service === "slack"
              ? "export const slackMirror"
              : "export const githubConnector"
          )
        )
    ),
    commands: [
      `vercel connect attach ${connector} --triggers --trigger-path /api/board/webhooks/${service}${project ? ` --project ${project.name} --scope ${project.team}` : ""}`,
    ],
  });

const message = (error: unknown) =>
  (error instanceof Error ? error.message : String(error))
    .split("\n")[0]
    .slice(0, 200);

/** Where the project's settings are, from its OIDC token's claims. */
const dashboard = (project: Project) => {
  const base = project
    ? `https://vercel.com/${project.team}/${project.name}`
    : "https://vercel.com/dashboard";
  return {
    base,
    settings: (path: string) => (project ? `${base}/settings/${path}` : base),
    team: project ? `https://vercel.com/${project.team}` : base,
  };
};

/** Signing in on your machine. */
const signIn = () =>
  todo("Link this directory, then restart the dev server", {
    commands: ["vercel link", "vercel env pull"],
  });

/** Your machine: `vercel env pull` writes VERCEL_ENV=development, so that counts too. */
export const isLocal = (env: Env) =>
  env.VERCEL_ENV === undefined ||
  env.VERCEL_ENV === "" ||
  env.VERCEL_ENV === "development";

/** The files a person edits, from the project's root: the repos and Slack channels the board syncs, and beside them its connectors. */
export const CHANNELS_FILE = "lib/board/channels.ts";
const SLACK_FILE = "lib/board/slack.ts";

/**
 * One of those files in this factory's own repo on GitHub, on the branch it was deployed from, opened
 * on the line `find` picks (counted from 0, -1 for none). People edit them, so the line is looked up
 * in what was deployed, never remembered; when it isn't found, the link opens the file. Nothing off a
 * deployment from Git.
 */
const sourceLink = (
  deps: Deps,
  file: string,
  label: string,
  find: (lines: string[]) => number
): { link?: Link; repository?: string } => {
  const own = ownRepo(deps.env);
  if (own === null || own === "") {
    return {};
  }
  const source = deps.source(file);
  const line = (source === undefined ? -1 : find(source.split("\n"))) + 1;
  const path = file.split("/").map(encodeURIComponent).join("/");
  return {
    repository: own,
    link: {
      href: `https://github.com/${own}/blob/${(deps.env.VERCEL_GIT_COMMIT_REF ?? "") || "main"}/${path}${line ? `#L${line}` : ""}`,
      label,
    },
  };
};

/** The command that opens the board in a browser, as whoever runs it: on `team`, when it's known, and by its name when it has one. */
const inspectCommand = (team: string | undefined, board: string | null) => {
  if (application.boardBackend === "postgres") {
    return "Open /board in the Factory app.";
  }
  return `npx @vercel/board inspect${team !== undefined && team !== "" ? ` --scope ${team}` : ""}${board !== null && board !== "" ? ` --name ${board}` : ""}`;
};

/** Check the configured hosting and integrations. */
export const setup = async (deps: Deps): Promise<Setup> => {
  const local = isLocal(deps.env);
  const token = await deps.oidc().catch(() => null);
  const project = token !== null && token !== "" ? projectOf(token) : null;
  const vercel = await vercelStep(deps, local, project);
  const found: Found = { me: vercel.me, waiting: null, unmapped: [] };
  const [connected, mirrored] = [
    githubStep(deps, project, found),
    deps.synced.connectors.slack === null
      ? null
      : slackStep(deps, project, deps.synced.connectors.slack),
  ];
  const [github, slack, tryIt] = await Promise.all([
    connected,
    mirrored,
    tryStep(deps, project, found, mirrored),
  ]);
  return {
    steps: [vercel.step, github, ...(slack ? [slack] : []), tryIt],
    found,
  };
};

/** Protected, on the team's board, with AI Gateway. `me` is this project on the board, or null when it can't use it. */
const vercelStep = async (
  deps: Deps,
  local: boolean,
  project: Project
): Promise<{ step: Step; me: Me | null }> => {
  const links = dashboard(project);
  const signedOut =
    local &&
    (deps.env.VERCEL_OIDC_TOKEN === undefined ||
      deps.env.VERCEL_OIDC_TOKEN === "");
  const tasks: Task[] = [];
  if (!local && !project) {
    tasks.push(
      todo("Turn on OIDC Federation, then redeploy", {
        link: {
          href: links.settings("security"),
          label: "Open Security settings",
        },
      })
    );
    return { step: step("vercel", tasks), me: null };
  }

  // Signed out on your machine: said once, here, whatever else works. The board can answer through
  // your own login while Connect and AI Gateway still wait on the project's token.
  if (signedOut) {
    tasks.push(signIn());
  }

  // The board is the team's, in Vercel's API. A team has one once someone on it has opened it.
  const OPEN_BOARD = "Open the team's board once";
  const access = await deps
    .me()
    .catch((error: unknown) =>
      error instanceof Error ? error : new Error(String(error))
    );
  if (access instanceof Error) {
    const refused = ["board_not_granted", "no_board"].includes(
      errorCode(access)
    );
    if (signedOut) {
      tasks.push(todo(OPEN_BOARD));
    } else if (refused) {
      tasks.push(
        todo(OPEN_BOARD, {
          commands: [inspectCommand(project?.team, deps.synced.board)],
        })
      );
    } else {
      tasks.push(
        todo("Couldn't reach the team's board", { hint: message(access) })
      );
    }
  } else {
    tasks.push(done(OPEN_BOARD));
    // A board lets every project on its team sync unless someone narrowed its grants: then it's theirs to widen.
    const syncs = Object.values(access.can).some((can) => can.includes("sync"));
    if (!syncs) {
      tasks.push(
        todo("Let this project sync on the board", {
          hint: "Its grants were narrowed. Whoever manages the board can widen them.",
        })
      );
    }
  }

  if (deps.credits) {
    const balance = await deps.credits().catch((error: unknown) => error);
    // A prepaid team's balance runs down to zero; a team billed for usage shows it as negative.
    const CREDITS = "Add AI Gateway credits";
    if (typeof balance === "number" && balance !== 0) {
      tasks.push(done(CREDITS));
    } else if (balance === 0) {
      tasks.push(
        todo(CREDITS, {
          link: { href: `${links.team}/~/ai`, label: "Open AI Gateway" },
        })
      );
    } else if (signedOut) {
      tasks.push(todo(CREDITS));
    } else {
      tasks.push(todo("Couldn't reach AI Gateway", { hint: message(balance) }));
    }
  }

  return {
    step: step("vercel", tasks),
    me: access instanceof Error ? null : access,
  };
};

interface Repo {
  full_name: string;
}
interface Installed {
  total_count: number;
  repositories: Repo[];
}

/** How many pages of an app's repos one check reads, 100 to a page. Past that, it knows the first thousand. */
const REPO_PAGES = 10;

/**
 * The repos an app is on. The first page says how many there are, and the rest are read together.
 * A later page that fails costs only what came after it: the first page is all a small factory
 * needs, and with fewer repos than GitHub counted, the checks know they didn't read them all.
 */
const installed = async (
  api: (path: string) => Promise<Response>
): Promise<Installed> => {
  const page = async (number: number) => {
    const response = await api(
      `/installation/repositories?per_page=100&page=${number}`
    );
    if (!response.ok) {
      throw new Error(`GitHub answered ${response.status}`);
    }
    return z
      .object({
        total_count: z.number(),
        repositories: z.array(z.object({ full_name: z.string() })),
      })
      .parse(await response.json());
  };
  const first = await page(1);
  const pages = Math.min(Math.ceil(first.total_count / 100), REPO_PAGES);
  const rest = await Promise.allSettled(
    Array.from(
      { length: Math.max(pages - 1, 0) },
      async (_, i) => await page(i + 2)
    )
  );
  const repositories = [...first.repositories];
  for (const read of rest) {
    if (read.status === "rejected") {
      break;
    }
    repositories.push(...read.value.repositories);
  }
  // A repo added between two reads can show on two pages: it's one repo, for the names and for the count.
  const once = [
    ...new Map(repositories.map((repo) => [repo.full_name, repo])).values(),
  ];
  return { total_count: first.total_count, repositories: once };
};

const INSTALL = "Install its app on your repos";
const write = (repo: string) => `Let the app write to ${named(repo)}`;

/** The connector, the repos its app is on, and among them this factory's own, which the agent changes to improve itself. */
const githubStep = async (
  deps: Deps,
  project: Project,
  found: Found
): Promise<Step> => {
  const connector = deps.synced.connectors.github;
  const CONNECT = "Create a GitHub connector";
  const token = await deps.connect(connector).catch((error: unknown) => error);
  if (typeof token !== "string") {
    // Signed out on your machine: the Vercel step says how to sign in.
    if (
      isLocal(deps.env) &&
      (deps.env.VERCEL_OIDC_TOKEN === undefined ||
        deps.env.VERCEL_OIDC_TOKEN === "")
    ) {
      return step("github", [todo(CONNECT), todo(INSTALL)]);
    }
    // The connector is there, and its app is on nothing yet.
    if (
      token instanceof Error &&
      token.name === "ConnectorInstallationRequiredError"
    ) {
      // On no repo at all, which is known, not a read that fell short.
      found.waiting = 0;
      return step("github", [done(CONNECT), todo(INSTALL)]);
    }
    if (taken(token)) {
      return step("github", [
        attach(deps, "github", connector, project),
        todo(INSTALL),
      ]);
    }
    return step("github", [
      todo(CONNECT, {
        commands: [createConnector("github", connector, project)],
      }),
      todo(INSTALL),
    ]);
  }
  const tasks: Task[] = [done(CONNECT)];

  const api = async (path: string, init: RequestInit = {}) =>
    await deps.fetch(`https://api.github.com${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
      },
      signal: AbortSignal.timeout(10_000),
    });
  const read: [Installed, string | null] | Error = await Promise.all([
    installed(api),
    api("/graphql", {
      method: "POST",
      body: JSON.stringify({ query: "query { viewer { login } }" }),
    })
      .then(
        async (response) =>
          z
            .object({
              data: z.object({ viewer: z.object({ login: z.string() }) }),
            })
            .parse(await response.json()).data.viewer.login
      )
      .catch(() => null),
  ]).catch((error: unknown) =>
    error instanceof Error ? error : new Error(String(error))
  );
  if (read instanceof Error) {
    return step("github", [
      ...tasks,
      todo("Couldn't list the app's repos", { hint: message(read) }),
    ]);
  }

  return await repositoryTasks(deps, found, tasks, read);
};
const repositoryTasks = async (
  deps: Deps,
  found: Found,
  tasks: Task[],
  read: [Installed, string | null]
) => {
  const own = ownRepo(deps.env);
  const connector = deps.synced.connectors.github;
  const [{ total_count, repositories }, viewer] = read;
  const app = viewer?.replace(/\[bot\]$/u, "") ?? null;
  // Where GitHub asks which repos the app is on.
  const install =
    app !== null && app !== ""
      ? {
          link: {
            href: `https://github.com/apps/${app}/installations/new`,
            label: "Configure the app",
          },
        }
      : {};
  if (total_count === 0) {
    found.waiting = 0;
    return step("github", [...tasks, todo(INSTALL, install)]);
  }
  const mapped = deps.synced.repoChannels;
  const unlisted = repositories.filter((repo) => !(repo.full_name in mapped));
  found.unmapped = unlisted
    .map((repo) => repo.full_name)
    .toSorted((a, b) => a.localeCompare(b));
  const off = total_count > repositories.length ? [] : unlisted;
  found.waiting = total_count > repositories.length ? null : off.length;
  const several = off.length > 1;
  const unmapped = `${off.length} ${several ? "repos" : "repo"} with the app ${several ? "aren't" : "isn't"} on the board yet.`;
  // The link opens where the map of repos starts.
  const map = sourceLink(
    deps,
    CHANNELS_FILE,
    several ? "Add them" : "Add it",
    (lines) =>
      lines.findIndex((line) => line.startsWith("export const repoChannels"))
  );
  tasks.push(done(INSTALL, off.length ? { hint: unmapped, ...map } : {}));
  if (own === null || own === "") {
    return step("github", tasks);
  }

  const WHY = "So the agent can change its own code.";
  const repo = repositories.find(
    (candidate) => candidate.full_name.toLowerCase() === own.toLowerCase()
  );
  // GitHub listed a first page only, and this repo isn't on it.
  if (!repo && total_count > repositories.length) {
    return step("github", [
      ...tasks,
      todo(`Check that the app is on ${named(own)}`, {
        hint: WHY,
        ...install,
        repository: own,
      }),
    ]);
  }
  if (!repo) {
    return step("github", [
      ...tasks,
      todo(`Install the app on ${named(own)}`, {
        hint: WHY,
        ...install,
        repository: own,
      }),
    ]);
  }
  // GitHub lists an app's repos with every permission false, so ask for what the agent's turns ask
  // for (agent/lib/credentials.ts): a token for this repo alone, here one that can write to it, which
  // GitHub only issues when the app may.
  const scope = githubScope([repo.full_name], ["contents:write"]);
  const writable =
    scope === null
      ? null
      : await deps.connect(connector, scope).catch((error: unknown) => error);
  if (typeof writable !== "string") {
    return step("github", [
      ...tasks,
      todo(write(own), { hint: WHY, ...install, repository: own }),
    ]);
  }
  return step("github", [...tasks, done(write(own), { repository: own })]);
};

const INVITE = (channels: string[]) =>
  `Invite the app to ${named(...channels)}`;
const failed = (error: unknown) =>
  error instanceof Error ? error : new Error(String(error));
const outside = (error: unknown) =>
  ["channel_not_found", "not_in_channel"].includes(errorCode(error));
const slackStep = async (
  deps: Deps,
  project: Project,
  connector: string
): Promise<Step> => {
  const wanted = Object.keys(deps.synced.slackChannels);
  if (!wanted.length) {
    return step("slack", [todo(`Map a Slack channel in ${SLACK_FILE}`)], true);
  }
  const CONNECT = "Create a Slack connector";
  // What the channel is for, and the line that names it, to name another: the entry that starts with
  // its name in quotes, or the map's first entry, whose name is put together from the project's.
  const names = (lines: string[]) => {
    const quoted = lines.findIndex((line) =>
      wanted.some((name) =>
        [`"${name}"`, `'${name}'`].some((key) =>
          line.trimStart().startsWith(key)
        )
      )
    );
    if (quoted !== -1) {
      return quoted;
    }
    const map = lines.findIndex((line) =>
      line.startsWith("const configuredChannels")
    );
    const first =
      map === -1
        ? -1
        : lines.findIndex(
            (line, i) =>
              i > map &&
              line.trim() !== "" &&
              !line.trimStart().startsWith("//")
          );
    return first !== -1 && !lines[first].startsWith("}") ? first : -1;
  };
  // What the channels are for, in a line: the factory's own, or the ones a repo it works on shows in.
  const why = (channels: string[]) => {
    const mirrored = [
      ...new Set(channels.map((name) => deps.synced.slackChannels[name])),
    ];
    if (mirrored.every((to) => to === `${deps.synced.home}/rsi`)) {
      return "Where the factory updates itself.";
    }
    return mirrored.length === 1
      ? `Where ${mirrored[0]} shows in Slack.`
      : "Where the factory's channels show in Slack.";
  };
  const invite = (channels: string[], command?: string): Task =>
    todo(INVITE(channels), {
      hint: why(channels),
      ...sourceLink(deps, SLACK_FILE, "Change the channel", names),
      ...(command !== undefined && command !== ""
        ? { commands: [command] }
        : {}),
    });
  const token = await deps.connect(connector).catch((error: unknown) => error);
  if (typeof token !== "string") {
    if (
      isLocal(deps.env) &&
      (deps.env.VERCEL_OIDC_TOKEN === undefined ||
        deps.env.VERCEL_OIDC_TOKEN === "")
    ) {
      return step("slack", [todo(CONNECT), invite(wanted)], true);
    }
    // The board already syncs through this connector, and picks it up within a minute of its attach: no redeploy.
    if (taken(token)) {
      return step(
        "slack",
        [attach(deps, "slack", connector, project), invite(wanted)],
        true
      );
    }
    return step(
      "slack",
      [
        todo(CONNECT, {
          commands: [createConnector("slack", connector, project)],
        }),
        invite(wanted),
      ],
      true
    );
  }
  const slack = async <T>(schema: z.ZodType<T>, method: string, query = "") => {
    const response = await deps.fetch(
      `https://slack.com/api/${method}${query}`,
      {
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10_000),
      }
    );
    const raw: unknown = await response.json();
    const data = z
      .object({ ok: z.boolean(), error: z.string().optional() })
      .parse(raw);
    if (!data.ok) {
      throw Object.assign(
        new Error(`Slack's ${method}: ${data.error ?? response.status}`),
        { code: data.error }
      );
    }
    return schema.parse(raw);
  };
  const unasked = (error: Error) =>
    step(
      "slack",
      [
        done(CONNECT),
        todo("Couldn't ask Slack which channels the app is in", {
          hint: message(error),
        }),
      ],
      true
    );
  type Checked = [
    { team: string; user: string },
    { channels: { id: string; name: string }[] },
  ];
  const checked: Checked | Error = await Promise.all([
    slack(z.object({ team: z.string(), user: z.string() }), "auth.test"),
    // Public channels only: Connect's Slack app can read those (channels:read), not private ones (groups:read).
    slack(
      z.object({
        channels: z.array(z.object({ id: z.string(), name: z.string() })),
      }),
      "users.conversations",
      "?types=public_channel&exclude_archived=true&limit=200"
    ),
  ]).catch(failed);
  if (checked instanceof Error) {
    return unasked(checked);
  }
  const [who, mine] = checked;
  const listed = (name: string) =>
    mine.channels.some(
      (candidate) =>
        candidate.id === name || candidate.name === name.replace(/^#/u, "")
    );
  // A private channel never shows in that list, so one mapped by its ID is asked about directly:
  // the app can read it (groups:history) once it's in it. Before, Slack says channel_not_found for
  // a private channel and not_in_channel for a public one. Anything else is Slack not answering.
  const readable = async (id: string) => {
    try {
      await slack(
        z.unknown(),
        "conversations.history",
        `?channel=${id}&limit=1`
      );
      return true;
    } catch (error) {
      if (outside(error)) {
        return false;
      }
      throw error;
    }
  };
  const inIt: boolean[] | Error = await Promise.all(
    wanted.map(
      async (name) =>
        listed(name) ||
        (/^[CG][A-Z0-9]+$/u.test(name) && (await readable(name)))
    )
  ).catch(failed);
  if (inIt instanceof Error) {
    return unasked(inIt);
  }
  const missing = wanted.filter((_, index) => !inIt[index]);
  if (missing.length) {
    return step(
      "slack",
      [done(CONNECT), invite(missing, `/invite @${who.user}`)],
      true
    );
  }
  return step("slack", [done(CONNECT), done(INVITE(wanted))], true);
};

/** The Slack channel that mirrors a board channel, by its name. One mapped by its ID has no name to say, so it's none. */
export const mirrorOf = (
  slackChannels: Record<string, string>,
  channel: string
): string | null =>
  Object.keys(slackChannels).find(
    (name) => name.startsWith("#") && slackChannels[name] === channel
  ) ?? null;

/** A repo the factory works on, and where it shows: its board channel, and the Slack channel that mirrors it, when one does by name. */
export interface Listed {
  repo: string;
  channel: string;
  slack: string | null;
}

/** The repos the board brings in, in the map's order, each with where it shows. */
export const reposOf = ({
  repoChannels,
  slackChannels,
}: Pick<Synced, "repoChannels" | "slackChannels">): Listed[] =>
  Object.entries(repoChannels).map(([repo, channel]) => ({
    repo,
    channel,
    slack: mirrorOf(slackChannels, channel),
  }));

/**
 * Whether the GitHub app is on a repo no channel brings in yet, as far as the checks read: its name
 * as GitHub writes it, `false` when they read every repo the app is on and it isn't one, and `null`
 * when they couldn't tell (no connector, GitHub didn't answer, or more repos than one check reads).
 */
export const hasApp = (
  repo: string,
  { unmapped, waiting }: Pick<Found, "unmapped" | "waiting">
): string | false | null => {
  const name = unmapped.find(
    (candidate) => candidate.toLowerCase() === repo.toLowerCase()
  );
  return name ?? (waiting === null ? null : false);
};

/** What the agent is told about one repo it asked about: where it shows when it's onboarded, or whether the GitHub app is on it, as far as the checks could tell. */
export type Asked =
  | ({ onboarded: true } & Listed)
  | { repo: string; onboarded: false; app: boolean | null };

/**
 * What the agent's setup_steps tool reads: the page's steps with their tasks, and how many repos
 * the factory works on and how many more its GitHub app is on. With `repo`, also where that one
 * shows, or whether the app is on it, which the agent can't tell from a thread, where its GitHub
 * access covers only what's onboarded. One repo at a time and never a list of names: the agent
 * answers people who aren't on the team, from GitHub and Slack, and a thread about one repo has no
 * business with the others' names.
 */
export const stepsView = (
  { steps, found }: Setup,
  synced: Pick<Synced, "repoChannels" | "slackChannels">,
  repo: string | null = null
) => {
  const onboarded = reposOf(synced);
  const about = (name: string): Asked => {
    const listed = onboarded.find(
      (entry) => entry.repo.toLowerCase() === name.toLowerCase()
    );
    if (listed) {
      return { onboarded: true, ...listed };
    }
    const app = hasApp(name, found);
    return {
      repo: typeof app === "string" ? app : name,
      onboarded: false,
      app: app === null ? null : app !== false,
    };
  };
  const selected = repo?.toLowerCase();
  return {
    steps: steps.map((item) => ({
      title: item.title,
      optional: item.optional ?? false,
      done: isDone(item),
      tasks: item.tasks.flatMap(({ repository, ...task }) => {
        if (
          repository === undefined ||
          repository === "" ||
          repository.toLowerCase() === selected
        ) {
          return [task];
        }
        return [];
      }),
    })),
    repos: { onboarded: onboarded.length, waiting: found.waiting },
    ...(repo !== null && repo !== "" ? { asked: about(repo) } : {}),
  };
};

const tryStep = async (
  deps: Deps,
  project: Project,
  found: Found,
  slack: Promise<Step> | null
): Promise<Step> => {
  const { me } = found;
  const FIRST = "Give it its first task";
  const REPLY = "Get a reply from the agent";
  // The Vercel step says how to open the board: nothing to try until then.
  if (!me) {
    return step("try", [todo(FIRST), todo(REPLY)]);
  }
  // The factory's channels: its own and the ones under it.
  const recent: MessageView[] | Error = await deps
    .messages({ channel: `${deps.synced.home}/`, limit: READ })
    .catch((error: unknown) =>
      error instanceof Error ? error : new Error(String(error))
    );
  if (recent instanceof Error) {
    return step("try", [
      todo("Couldn't read the board", { hint: message(recent) }),
      todo(REPLY),
    ]);
  }
  const asked = recent.length > 0;
  const replied = recent.some(
    (m) => m.re !== null && byAgent(m.by, me.principal)
  );
  const rsi = `${deps.synced.home}/rsi`;
  // In Slack once its channel is mirrored there.
  const mirror = mirrorOf(deps.synced.slackChannels, rsi);
  const where =
    mirror !== null && mirror !== "" && slack !== null && isDone(await slack)
      ? mirror
      : rsi;
  const start: Help = {
    hint: `Ask it anything in ${where}.`,
    commands: [inspectCommand(project?.team, deps.synced.board)],
  };
  return step("try", [
    asked ? done(FIRST) : todo(FIRST, start),
    replied ? done(REPLY) : todo(REPLY),
  ]);
};

/** What the checks ask the board, as this deployment. */
export const boardDeps = (board: Board): Pick<Deps, "me" | "messages"> => ({
  me: async () => {
    const { principal, can } = await board.me();
    return { principal, can };
  },
  // A board lists messages a channel at a time: a tree's are the newest of each of its channels'.
  messages: async ({ channel, limit }) => {
    const names = channel.endsWith("/")
      ? await channelsIn(board, channel)
      : [channel];
    const pages = await Promise.all(
      names.map(async (name) => await board.channel(name).messages({ limit }))
    );
    return pages
      .flatMap((page) => page.messages)
      .toSorted((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(-limit);
  },
});

/** The channels of a tree, `project-factory/`: `project-factory` and every one under it, page by page. */
const channelsIn = async (board: Board, tree: string): Promise<string[]> => {
  const root = tree.replace(/\/+$/u, "");
  const names: string[] = [];
  let after: string | null = null;
  do {
    // The list goes by prefix, so it brings `project-factory-old` too: the tree is the root and what's under it.
    // oxlint-disable-next-line no-await-in-loop -- Each request needs the previous page cursor.
    const page: ChannelsPage = await board.channels({
      prefix: root,
      limit: 500,
      ...(after !== null && after !== "" ? { after } : {}),
    });
    names.push(
      ...page.channels
        .map((c) => c.path)
        .filter((path) => path === root || path.startsWith(`${root}/`))
    );
    after = page.next;
  } while (after !== null && after !== "");
  return names;
};

/** The checks' real dependencies, loaded only when the launcher runs. */
export const liveDeps = async (
  board: Pick<Deps, "me" | "messages">,
  synced: Synced
): Promise<Deps> => {
  const [{ getVercelOidcToken }, { getToken }, { gateway }, { readFileSync }] =
    await Promise.all([
      import("@vercel/oidc"),
      import("@vercel/connect"),
      import("ai"),
      import("node:fs"),
    ]);
  return {
    env: process.env,
    synced,
    fetch,
    oidc: async () => await getVercelOidcToken(),
    connect: async (connector, scope) =>
      await getToken(connector, {
        subject: { type: "app" },
        ...(scope ? { authorizationDetails: scope } : {}),
      }),
    ...(usesVercelGateway
      ? {
          credits: async () => {
            const { balance } = await gateway.getCredits();
            return Number(balance);
          },
        }
      : {}),
    me: board.me,
    messages: board.messages,
    // next.config.ts keeps the files the launcher links to in every route's function.
    source: (file): string | undefined => {
      try {
        return readFileSync(nodePath.join(process.cwd(), file), "utf-8");
      } catch {
        // The deployed source is optional.
      }
      return undefined;
    },
  };
};

export const selfHostedSteps = (
  repoChannels: Synced["repoChannels"],
  repo: string | null,
  configured: boolean
) => {
  const mapping =
    repo !== null &&
    repo !== "" &&
    Object.entries(repoChannels).find(
      ([name]) => name.toLowerCase() === repo.toLowerCase()
    );
  return {
    steps: [
      {
        title: "GitHub App",
        done: configured,
        tasks: [
          {
            label:
              "Configure the Factory GitHub App, install it on the mapped repository and point its webhook at /api/board/webhooks/github.",
          },
        ],
      },
    ],
    ...(repo !== null &&
      repo !== "" && {
        asked:
          mapping !== false && mapping !== undefined
            ? { onboarded: true, repo: mapping[0], channel: mapping[1] }
            : { onboarded: false, repo, app: null },
      }),
  };
};
