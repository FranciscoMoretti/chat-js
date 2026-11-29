import path from "node:path";
import { z } from "zod";

const packageSchema = z.object({
  name: z.string(),
  version: z.string().optional(),
  private: z.boolean().optional(),
  publishConfig: z
    .object({ registry: z.string().optional(), tag: z.string().optional() })
    .optional(),
});
const registryResultSchema = z.object({
  version: z.string(),
  "dist-tags": z.record(z.string(), z.string()),
});
const npmViewSchema = registryResultSchema.or(
  z.tuple([registryResultSchema]).transform(([result]) => result)
);
const isPrerelease = (version: string): boolean =>
  version.split("+")[0].includes("-");
const LATEST_TAG_READ_ATTEMPTS = 8;
const LATEST_TAG_READ_DELAY_MS = 2000;

export interface ReleasePackage {
  readonly name: string;
  readonly version: string;
  readonly directory: string;
  readonly registry?: string;
  readonly tag?: string;
}

export const publicPrereleases = async (
  root: string
): Promise<ReleasePackage[]> => {
  const manifest: unknown = await Bun.file(
    path.join(root, "package.json")
  ).json();
  const { workspaces } = z
    .object({ workspaces: z.array(z.string()) })
    .parse(manifest);
  const files = workspaces.flatMap((workspace) => [
    ...new Bun.Glob(`${workspace}/package.json`).scanSync(root),
  ]);
  const packages = await Promise.all(
    files.map(async (file): Promise<ReleasePackage[]> => {
      const data: unknown = await Bun.file(path.join(root, file)).json();
      const entry = packageSchema.parse(data);
      if (
        entry.private === true ||
        entry.version === undefined ||
        !isPrerelease(entry.version)
      ) {
        return [];
      }
      return [
        {
          name: entry.name,
          version: entry.version,
          directory: path.dirname(path.join(root, file)),
          registry: entry.publishConfig?.registry,
          tag: entry.publishConfig?.tag,
        },
      ];
    })
  );
  return packages.flat();
};

const queryPublishedPackage = async (
  entry: ReleasePackage
): Promise<unknown> => {
  const command = [
    "npm",
    "view",
    `${entry.name}@${entry.version}`,
    "version",
    "dist-tags",
    "--json",
    "--prefer-online",
    "--fetch-timeout=30000",
    "--fetch-retries=1",
  ];
  if (entry.registry !== undefined && entry.registry !== "") {
    command.push("--registry", entry.registry);
  }
  const child = Bun.spawn(command, {
    cwd: entry.directory,
    stdout: "pipe",
    stderr: "ignore",
  });
  const [exitCode, output] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
  ]);
  if (exitCode !== 0) {
    throw new Error("npm could not verify the published version");
  }
  return JSON.parse(output);
};

// Changesets defaults to latest even when publishConfig.tag specifies a
// prerelease channel. It may enter the ordinary release path only after every
// local prerelease is already published; Changesets then skips those versions.
// The CLI may keep the previous default while the next beta is verified.
const legacyCliDefault = "1.0.0-alpha.2";
const cliBetaVersion = /^\d+\.\d+\.\d+-beta\.\d+$/u;
const isApprovedPrereleaseDefault = (
  entry: ReleasePackage,
  latest: string
): boolean =>
  entry.name === "chat-js" &&
  (latest === legacyCliDefault ||
    (entry.tag === "beta" &&
      cliBetaVersion.test(entry.version) &&
      cliBetaVersion.test(latest) &&
      Bun.semver.order(latest, entry.version) <= 0));

const setLatestTag = async (entry: ReleasePackage): Promise<void> => {
  const command = [
    "npm",
    "dist-tag",
    "add",
    `${entry.name}@${entry.version}`,
    "latest",
  ];
  if (entry.registry !== undefined && entry.registry !== "") {
    command.push("--registry", entry.registry);
  }
  const child = Bun.spawn(command, {
    cwd: entry.directory,
    stdout: "inherit",
    stderr: "inherit",
  });
  if ((await child.exited) !== 0) {
    throw new Error("npm could not update the CLI latest tag");
  }
};

export const promoteCliBeta = async (
  entry: ReleasePackage,
  lookup: (entry: ReleasePackage) => Promise<unknown> = queryPublishedPackage,
  setLatest: (entry: ReleasePackage) => Promise<void> = setLatestTag,
  waitForRegistry: () => Promise<void> = async () => {
    await Bun.sleep(LATEST_TAG_READ_DELAY_MS);
  }
): Promise<void> => {
  if (
    entry.name !== "chat-js" ||
    entry.tag !== "beta" ||
    !cliBetaVersion.test(entry.version)
  ) {
    throw new Error("Expected a ChatJS CLI beta to promote");
  }
  const published = npmViewSchema.parse(await lookup(entry));
  if (published.version !== entry.version) {
    throw new Error(`Could not verify ${entry.name}@${entry.version} on npm`);
  }
  const { beta, latest } = published["dist-tags"];
  if (beta !== entry.version) {
    console.log(
      `Skipping promotion. The beta tag points to ${beta ?? "no version"}.`
    );
    return;
  }
  if (latest === entry.version) {
    console.log(`${entry.name}@${entry.version} is already latest.`);
    return;
  }
  if (latest !== undefined && !isApprovedPrereleaseDefault(entry, latest)) {
    console.log(`Keeping latest at ${latest}.`);
    return;
  }
  await setLatest(entry);
  for (let attempt = 0; attempt < LATEST_TAG_READ_ATTEMPTS; attempt += 1) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- Registry reads may lag the successful dist-tag write.
    const updated = npmViewSchema.parse(await lookup(entry));
    if (updated["dist-tags"].latest === entry.version) {
      return;
    }
    if (attempt + 1 < LATEST_TAG_READ_ATTEMPTS) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- Give the registry time to propagate the new tag before checking again.
      await waitForRegistry();
    }
  }
  throw new Error(`Latest did not resolve to ${entry.name}@${entry.version}`);
};

export const assertPrereleasesPublished = async (
  packages: readonly ReleasePackage[],
  lookup: (entry: ReleasePackage) => Promise<unknown> = queryPublishedPackage
): Promise<void> => {
  await Promise.all(
    packages.map(async (entry) => {
      try {
        const published = npmViewSchema.parse(await lookup(entry));
        const { latest } = published["dist-tags"];
        if (
          published.version !== entry.version ||
          (entry.tag !== undefined &&
            published["dist-tags"][entry.tag] !== entry.version) ||
          (latest !== undefined &&
            isPrerelease(latest) &&
            !isApprovedPrereleaseDefault(entry, latest))
        ) {
          throw new Error(
            "The exact version and configured tag must match, and latest must be absent, stable, or explicitly approved"
          );
        }
      } catch {
        throw new Error(
          `Refusing ordinary release for ${entry.name}@${entry.version}. Publish the audited prerelease explicitly first with its prerelease tag, verify the exact version and configured tag match and that latest is absent, stable, or explicitly approved, then retry. Registry lookup failures also block publication.`
        );
      }
    })
  );
};

if (import.meta.main) {
  const [action, verifiedVersion] = process.argv.slice(2);
  const packages = await publicPrereleases(process.cwd());
  if (action === "--promote-cli-beta") {
    const cli = packages.find(
      (entry) => entry.name === "chat-js" && entry.tag === "beta"
    );
    if (cli === undefined) {
      console.log("Skipping promotion. This checkout has no CLI beta.");
    } else {
      if (cli.version !== verifiedVersion) {
        throw new Error(
          `Expected to verify chat-js@${cli.version}, but received ${verifiedVersion ?? "no version"}`
        );
      }
      await promoteCliBeta(cli);
    }
  } else {
    await assertPrereleasesPublished(packages);
  }
}
