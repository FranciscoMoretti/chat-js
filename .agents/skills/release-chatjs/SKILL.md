---
name: release-chatjs
description: Prepare, ship and verify a matched ChatJS CLI and registry beta on npm. Use for coordinated prereleases and recovery after a partial publication.
---

# Release a matched ChatJS beta

## Prepare

- Check the latest main branch, open release PRs, and the npm versions and dist-tags of `chat-js` and `@chat-js/registry`. Inspect the latest push run of [Release](../../../.github/workflows/release.yml) before choosing unused versions.
- Update both package manifests and the workflow's exact `CLI_VERSION` and `REGISTRY_VERSION`. Keep both publish tags on `beta`. The bundled CLI reads the registry version from its package manifest. Refresh `bun.lock` with Bun and check for unrelated changes.
- Write both package changelogs and [the public changelog](../../../apps/docs/changelog.mdx). Explain incompatible changes and how to migrate. Consume the release notes covered by this pair. Preserve unrelated changesets. Changesets rejects a single file mixing ignored and managed packages.
- Run `bun test scripts/release-guard.test.ts scripts/release-fallback.test.ts`, `bun run --cwd packages/registry build`, `bun run --cwd packages/cli build`, `bun template:check` and relevant installation tests. Verify registry metadata, entry exports and the generated project's app identity using the packed artifacts. Compare the packed `registry add plugin` example, starter README and [public walkthrough](../../../apps/docs/plugins/build.mdx). Update [release compatibility](../../../apps/docs/reference/plugin-api.mdx#release-compatibility) when files or supported exports change, even if the descriptor version stays the same.

## Publish and verify

- Use the approved PR and merge workflow. A push to main starts Release. Wait for full scaffold compatibility, including each package manager with and without desktop support. The workflow publishes the registry first and the CLI second with trusted publishing.
- The workflow runs `bun run --cwd packages/cli test:published` against npm and the CDN before promoting the verified CLI beta to `latest`. Keep the registry's stable tag unchanged. Verify both versions and tags directly on npm, the public item URLs and the workflow conclusion.
- Keep `config.publishedCliVersion` in `apps/site/package.json` on the last verified pair during publication. Once the public installation passes and npm confirms the CLI promotion, update this exact pin in a follow-up PR. Verify the exported commands in Create for Chat, Board and standalone EVE. A site deployment can precede npm publication.
- On failure, inspect the exact job and npm state. A later Changesets failure can follow successful publication. Reuse the same pins for a transient retry if the artifacts are correct. A published version is immutable. Fix defective artifacts in a new version and recheck the pair. Never bypass the published-install check to advance a tag.
