# Desktop Release Process

This page describes the ChatJS monorepo release process. Scaffolded apps receive the Electron source and Forge configuration, but do not inherit this release automation. For your own app, start with [Desktop Distribution](https://www.chatjs.dev/docs/deployment/desktop).

## Release Flow

In the ChatJS monorepo, use Changesets to version npm packages and desktop artifacts. The release workflow publishes the CLI and its matched registry version as a pair.

The release flow is:

1. Add a changeset that includes `@chat-js/electron`
2. Let the Changesets workflow open the version PR
3. Merge that version PR
4. The npm release workflow publishes the public packages versioned by Changesets. Its Changesets publish command excludes the `chat-js` CLI during beta
5. The desktop artifact workflow reads the new `apps/electron/package.json` version, builds macOS, Windows, and Linux artifacts, and publishes them to GitHub Releases under the package-scoped tag `@chat-js/electron@<version>`

The Chat release is titled **Chat Desktop**. To publish **Board Desktop**, run the desktop workflow on `main` with `application=board`, `board_origin=https://board.chatjs.dev` and `publish_public_board=true`. This creates the prerelease `board-desktop-v<version>`. Keep the product names in the release titles so the product-specific searches in `apps/docs/deployment/desktop.mdx` keep working. Verify that the public files match `SHA256SUMS.txt` and the mounted volume, bundle and icon belong to the selected app.

The workflow publishes downloadable installers. Its package-scoped tags are skipped by the default updater's [SemVer release filter](https://github.com/electron/update.electronjs.org/blob/main/src/updates.ts), so these releases do not provide automatic updates through `update.electronjs.org`. For your own app, use compatible tags such as `v1.2.3` and the platform requirements in [Desktop Distribution](https://www.chatjs.dev/docs/deployment/desktop).

That keeps versioning, changelogs, and release triggering consistent for packages managed by Changesets. The publish destinations are:

- Shared public packages publish to npm
- `@chat-js/electron` publishes installers to GitHub Releases

The [release workflow](https://github.com/FranciscoMoretti/chat-js/blob/main/.github/workflows/release.yml) publishes the registry and then the matching CLI under `beta`, skipping versions already on npm. It verifies a fresh installation with Deep Research against those public packages. On `main`, a passing test promotes the tested CLI beta to `latest` while it is still tagged `beta`. Promotion preserves a stable or newer default.

Enable **Allow npm dist-tag** on the `chat-js` trusted publisher for `release.yml` before the first promotion. The workflow uses that permission to update the CLI default after verification. [npm trusted publishing settings](https://docs.npmjs.com/trusted-publishers/#managing-dist-tags-with-trusted-publishing)

For the next matched release, choose unused versions and update package manifests, the CLI's registry URL, changelogs, and the workflow's `CLI_VERSION` and `REGISTRY_VERSION`. Run `bun install` to synchronize the lockfile and verify the packages together. You can trigger the release workflow manually from the prepared release branch, then merge the source change after checks pass. Branch runs publish and verify the packages without modifying the Changesets release PR. Verify that `chat-js@beta` and `@chat-js/registry@beta` resolve to the published versions. The general Changesets publish command does not release CLI betas.

For a concrete reference, see the workflow used in this repository:

- [`.github/workflows/electron-release.yml`](https://github.com/franciscomoretti/chat-js/blob/main/.github/workflows/electron-release.yml)

If you scaffold a new app with the Electron option, you get the desktop app code and Forge config, but not this repository's release automation automatically. Use the workflow above as a starting point if you want the same Changesets-driven versioning flow in your own project.
