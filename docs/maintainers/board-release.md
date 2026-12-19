# Board release checklist

Track the candidate commit, CLI and registry versions, owners, deployment IDs and evidence links in the launch issue. Record each gate as passed, blocked or out of scope. Redact secrets and customer data. Hold any advertised capability whose gate is still open.

## Before publishing

- [ ] Choose unused beta versions for [chat-js](../../packages/cli/package.json) and [@chat-js/registry](../../packages/registry/package.json). Match the [CLI registry URL](../../packages/cli/src/registry/shadcn.ts), both version pins in [Release](../../.github/workflows/release.yml), changelogs, lockfile and the CLI version exported by Create. Record the current npm tags and last working pair.
- [ ] Require green [PR checks](../../.github/workflows/required.yml) on this commit. Dispatch [CLI Scaffold Compatibility](../../.github/workflows/cli-scaffold.yml) and [Installed Board](../../.github/workflows/board.yml) on the candidate branch. Verify the runs used the intended SHA. Pull requests skip the full self-hosted PostgreSQL run.
- [ ] Review the packed install and replay, local Board and worker, research reports, Desktop, PostgreSQL production smoke and browser captures. Require the migration and restore drill to recover messages, attachments and a pending reminder. Rehearse the [production recovery procedure](../../apps/docs/deployment/board.mdx) separately, including private storage.

## Test live services in isolated staging

CI uses fixtures. Use approved staging accounts, scoped credentials and a small model budget. Record a sanitized result for each deployment target.

- [ ] Sign in with a real provider, invite and revoke a member, and verify their previous session loses access. Upload and download a private file. Confirm anonymous access fails.
- [ ] Send an agent mention through the real gateway. Confirm one reply in the right thread and one reminder after a restart. Check worker health, logs and provider usage.
- [ ] For Factory, import a signed GitHub event twice and verify one thread. Exercise the sandbox on a disposable mapped repository and verify another channel cannot access it. Test Slack mirroring and direct EVE Slack separately. Confirm each delivers once.

## Publish and activate

- [ ] An authorized maintainer dispatches **Release** from the prepared branch. This publishes the registry first, then the CLI. Verify both beta tags and the [public installation smoke](../../packages/cli/scripts/test-published.sh). Main can promote the verified CLI to `latest` automatically.
- [ ] Before merging, use Create’s exact command outside the checkout with registry overrides unset. Check the generated recipe, sign in, post and search, then remove and reinstall Search. Repeat with Factory. Check Chat and standalone exports.
- [ ] Back up production. Deploy the matched web app and worker with reviewed migrations and separate secrets. Verify `/api/health`, callbacks, file privacy and scheduled delivery. Keep development login and local fixtures disabled.
- [ ] Use an isolated demo workspace with synthetic content, limited permissions and a spending cap. Verify mobile and desktop links, then activate public links and monitor errors.

## Desktop downloads

- [ ] Follow [Desktop distribution](../../apps/docs/deployment/desktop.mdx) and [maintainer releases](desktop-releases.md). Verify the packaged Board origin, branding, protocol and update repository. The [reference artifact workflow](../../.github/workflows/electron-release.yml) alone does not prove Board signing.
- [ ] Before linking downloads, verify macOS signing and notarization, Windows installer and executable signatures, and signed checksums for Linux packages. Record artifact hashes. Test clean installation, sign-in, deep links, restart and uninstall on each advertised OS. Advertise updates only after testing an upgrade.

## If a gate fails after activation

Pause rollout and inbound deliveries. Hide affected links. Restore the previous web and worker pair only if the schema permits it. Otherwise use the recovery procedure or roll forward. Reconcile queued work before reopening traffic. Have the release owner restore affected npm tags to verified versions and withdraw faulty downloads. Publish fixes under fresh versions and repeat the failed checks.

## Draft release note

Choose **Board** in Create to build a shared workspace with channels, threaded conversations, tasks and an EVE agent. Add Search, attachment viewers or a Desktop companion. Choose Factory for coding workflows with repository access scoped to each Board thread.
