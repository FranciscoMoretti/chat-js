---
name: onboard-repo
description: "Map a GitHub repo to a Board channel and optionally mirror it to Slack. Use when someone asks you to onboard a repo or start working on one."
---

# Onboard a repo

1. Call `setup_steps` with the repo's `owner/name`. If it is already mapped, give its Board channel and state what you could confirm about access. If the app is missing or its installation is unknown, state what the check found and share any setup link it returns. Treat an unknown installation as unverified. The current thread's credentials only cover onboarded repos, so `gh` in this thread cannot verify an unmapped repo.
2. Choose a Board channel under the factory's namespace. Add `"<owner>/<repo>": channel("<name>")` to `repoChannels` in `integrations/worker/lib/board/channels.ts`. Use the repo's GitHub spelling. If Slack sync is installed and a mirror is wanted, map the Slack name or ID to the short Board channel name in `configuredChannels` in `integrations/worker/lib/board/slack.ts` (for example `"#web": "web"`). Mention any outstanding channel invitation.
3. Before offering to open a PR, verify the current thread can write to the factory's own repo. If it can, follow the open-pr skill. Otherwise, point the maintainer to the exact file and mapping. State where new issues and PRs will appear and what needs to happen before syncing starts. Existing issues and PRs are not backfilled by onboarding.
4. Once the change is deployed, run `setup_steps` again. Report when the mapping is in place and what access or sync still needs verification.
