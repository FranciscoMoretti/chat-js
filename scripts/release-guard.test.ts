import { expect, test } from "bun:test";
import cli from "../packages/cli/package.json";
import registry from "../packages/registry/package.json";
import changesets from "../.changeset/config.json";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  assertPrereleasesPublished,
  promoteCliBeta,
  publicPrereleases,
} from "./release-guard";

const beta = {
  name: "chat-js",
  version: "0.9.0-beta.1",
  directory: "/unused",
};
const cliBeta = { ...beta, version: "1.0.0-beta.10", tag: "beta" };

const rejectionMessage = async (
  action: () => Promise<void>
): Promise<string> => {
  try {
    await action();
    return "unexpected success";
  } catch (error) {
    if (error instanceof Error) {
      return error.message;
    }
    throw error;
  }
};

test("ordinary releases skip audited published betas without publishing or changing stable tags", async () => {
  let lookups = 0;
  const lookup = async () => {
    lookups += 1;
    return await Promise.resolve({
      version: beta.version,
      "dist-tags": { latest: "0.8.0", beta: beta.version },
    });
  };
  await assertPrereleasesPublished([beta], lookup);
  await assertPrereleasesPublished([], lookup);
  expect(lookups).toBe(1);
});

for (const result of [
  { error: { code: "E404" } },
  { version: "0.9.0-beta.0", "dist-tags": { latest: "0.8.0" } },
  { version: beta.version, "dist-tags": { latest: beta.version } },
]) {
  test(`refuses unsafe registry state: ${JSON.stringify(result)}`, async () => {
    const message = await rejectionMessage(async () => {
      await assertPrereleasesPublished(
        [beta],
        async () => await Promise.resolve(result)
      );
    });
    expect(message).toContain(
      "Publish the audited prerelease explicitly first with its prerelease tag"
    );
  });
}

test("registry/authentication failures fail closed", async () => {
  const message = await rejectionMessage(async () => {
    await assertPrereleasesPublished(
      [beta],
      async () => await Promise.reject(new Error("E401/network failure"))
    );
  });
  expect(message).toContain("Registry lookup failures also block publication");
});

test("discovers public workspace prereleases and retains their configured registry", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "chatjs-release-guard-"));
  try {
    await Bun.write(
      path.join(root, "package.json"),
      JSON.stringify({ workspaces: ["packages/*", "apps/*"] })
    );
    await Bun.write(
      path.join(root, "packages/cli/package.json"),
      JSON.stringify({
        name: beta.name,
        version: beta.version,
        publishConfig: {
          registry: "https://registry.example.test",
          tag: "beta",
        },
      })
    );
    await Bun.write(
      path.join(root, "packages/stable/package.json"),
      JSON.stringify({ name: "stable", version: "1.0.0+build-meta" })
    );
    await Bun.write(
      path.join(root, "apps/private/package.json"),
      JSON.stringify({
        name: "private",
        version: "1.0.0-beta.1",
        private: true,
      })
    );
    expect(await publicPrereleases(root)).toEqual([
      {
        name: beta.name,
        version: beta.version,
        directory: path.join(root, "packages/cli"),
        registry: "https://registry.example.test",
        tag: "beta",
      },
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("allows an audited alpha before the first stable release", async () => {
  const alpha = { ...beta, version: "1.0.0-alpha.2", tag: "alpha" };
  await assertPrereleasesPublished(
    [alpha],
    async () =>
      await Promise.resolve({
        version: alpha.version,
        "dist-tags": { alpha: alpha.version },
      })
  );
  await assertPrereleasesPublished(
    [alpha],
    async () =>
      await Promise.resolve({
        version: alpha.version,
        "dist-tags": { latest: alpha.version, alpha: alpha.version },
      })
  );
});

test("allows a later alpha while latest retains the approved default", async () => {
  const alpha = { ...beta, version: "1.0.0-alpha.3", tag: "alpha" };
  await assertPrereleasesPublished(
    [alpha],
    async () =>
      await Promise.resolve({
        version: alpha.version,
        "dist-tags": { latest: "1.0.0-alpha.2", alpha: alpha.version },
      })
  );
});

test("accepts the CLI beta as latest with npm's single-result array", async () => {
  await assertPrereleasesPublished(
    [cliBeta],
    async () =>
      await Promise.resolve([
        {
          version: cliBeta.version,
          "dist-tags": { latest: cliBeta.version, beta: cliBeta.version },
        },
      ])
  );
});

for (const latest of ["1.0.0-alpha.2", "1.0.0-beta.9"]) {
  test(`promotes the verified CLI beta from ${latest}`, async () => {
    const tags = { latest, beta: cliBeta.version };
    await promoteCliBeta(
      cliBeta,
      async () =>
        await Promise.resolve({ version: cliBeta.version, "dist-tags": tags }),
      async (entry) => {
        tags.latest = entry.version;
        await Promise.resolve();
      }
    );
    expect(tags.latest).toBe(cliBeta.version);
  });
}

test("waits for the promoted npm tag to propagate without writing it again", async () => {
  let reads = 0;
  let writes = 0;
  let waits = 0;
  await promoteCliBeta(
    cliBeta,
    async () => {
      reads += 1;
      const latest = waits > 0 ? cliBeta.version : "1.0.0-beta.9";
      return await Promise.resolve({
        version: cliBeta.version,
        "dist-tags": { latest, beta: cliBeta.version },
      });
    },
    async () => {
      writes += 1;
      await Promise.resolve();
    },
    async () => {
      waits += 1;
      await Promise.resolve();
    }
  );
  expect({ reads, writes, waits }).toEqual({ reads: 3, writes: 1, waits: 1 });
});

for (const tags of [
  { latest: "1.0.0-alpha.2", beta: "1.0.0-beta.11" },
  { latest: "1.0.0-beta.11", beta: cliBeta.version },
  { latest: "1.0.0", beta: cliBeta.version },
  { latest: cliBeta.version, beta: cliBeta.version },
]) {
  test(`keeps latest with current tags ${JSON.stringify(tags)}`, async () => {
    await promoteCliBeta(
      cliBeta,
      async () =>
        await Promise.resolve({ version: cliBeta.version, "dist-tags": tags }),
      async () => {
        await Promise.reject(new Error("Unexpected tag write"));
      }
    );
  });
}

for (const tags of [{}, { alpha: "1.0.0-alpha.2" }]) {
  test(`rejects a missing or stale configured alpha tag: ${JSON.stringify(
    tags
  )}`, async () => {
    const alpha = { ...beta, version: "1.0.0-alpha.3", tag: "alpha" };
    const message = await rejectionMessage(async () => {
      await assertPrereleasesPublished(
        [alpha],
        async () =>
          await Promise.resolve({
            version: alpha.version,
            "dist-tags": { latest: "1.0.0-alpha.2", ...tags },
          })
      );
    });
    expect(message).toContain("configured tag match");
  });
}

for (const entry of [
  { ...beta, version: "1.0.0-alpha.3" },
  { ...beta, name: "another-package", version: "1.0.0-alpha.0" },
  { ...cliBeta, name: "@chat-js/registry" },
]) {
  test(`rejects unapproved prerelease defaults for ${entry.name}@${entry.version}`, async () => {
    const message = await rejectionMessage(async () => {
      await assertPrereleasesPublished(
        [entry],
        async () =>
          await Promise.resolve({
            version: entry.version,
            "dist-tags": { latest: entry.version, beta: entry.version },
          })
      );
    });
    expect(message).toContain("Refusing ordinary release");
  });
}

test("the release workflow publishes the CLI and registry versions in this checkout", async () => {
  const workflow = await Bun.file(
    new URL("../.github/workflows/release.yml", import.meta.url)
  ).text();
  expect(Bun.YAML.parse(workflow)).toMatchObject({
    jobs: {
      release: {
        env: {
          CLI_VERSION: cli.version,
          REGISTRY_VERSION: registry.version,
        },
      },
    },
  });
});

test("the CLI README identifies the registry paired with this release", async () => {
  const readme = await Bun.file(
    new URL("../packages/cli/README.md", import.meta.url)
  ).text();
  expect(readme).toContain(`@chat-js/registry@${registry.version}`);
});

test("changesets keep ignored and managed packages separate", async () => {
  const directory = path.resolve(import.meta.dir, "../.changeset");
  const entries = await readdir(directory);
  const files = entries.filter(
    (file) => file.endsWith(".md") && file !== "README.md"
  );
  await Promise.all(
    files.map(async (file) => {
      const body = await Bun.file(path.join(directory, file)).text();
      const header = /^---[ \t]*\r?\n(?<header>[\s\S]*?)^---[ \t]*\r?$/mu.exec(
        body
      )?.[1];
      if (header === undefined) {
        throw new Error(`Missing changeset frontmatter in ${file}`);
      }
      const packages = Object.keys(Bun.YAML.parse(header) ?? {});
      const ignored = packages.filter((name) =>
        changesets.ignore.includes(name)
      );
      if (ignored.length && ignored.length !== packages.length) {
        throw new Error(
          `Split ${file} into separate changesets for ignored packages (${ignored.join(", ")}) and managed packages.`
        );
      }
    })
  );
});
