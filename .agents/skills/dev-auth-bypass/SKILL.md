---
name: dev-auth-bypass
description: Authenticate a browser against a local ChatJS app without OAuth. Use for development login, local auth bypass, authenticated browser or Playwright testing, and the /api/dev-login route.
---

# Dev Auth Bypass

1. Confirm the [local server URL](../worktree-ports/SKILL.md). Use a private development server with a local database and test data. Anyone who can reach the route can sign in. Outside development it returns `404`.
2. Follow [local sign-in](../../../apps/docs/development/local-sign-in.mdx#start-a-session). Navigate the test browser to `<app-url>/api/dev-login` so it receives the session cookie. A separate `curl` request cannot sign in that browser.
3. Follow the redirect and verify the account on a protected page in the same browser context. For Board, [check workspace access](../../../apps/docs/development/local-sign-in.mdx#check-board-access) separately.
