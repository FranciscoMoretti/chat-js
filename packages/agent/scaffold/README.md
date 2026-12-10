# EVE agent

Copy `.env.example` to `.env` and supply your AI Gateway API key for model calls. A linked Vercel deployment can use project OIDC. Run `bun dev` for local development or `bun run build` followed by `bun start` to serve the built agent. Use Node 24 or later and the package manager recorded in the recipe.

Run `chat-js setup --json` or `bun run agent:info` to inspect the discovered channels, tools and compilation diagnostics. While `bun dev` is running, inspect the local server with `bun run eve remote info --url http://localhost:3000`, using the address printed by the dev server. Channel setup instructions are in `CHANNELS.md` when you select a messaging channel.

The built-in local Workflow world serves one process using local disk. Use a persistent Workflow world for a replicated deployment.
