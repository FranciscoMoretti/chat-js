# Chat

This project runs a Next.js app and one EVE agent. Start with the application source below. The CLI only regenerates registrations when you change the installed features.

## Run locally

Read [HOSTING.md](./HOSTING.md) for the services selected for this project. Copy `.env.example` to `.env.local` if you haven't already, and fill in the required values. Use separate secrets for sign-in and the worker.

With Bun, run the following commands from the project root. The setup command applies database migrations, so check the database URL first.

```sh
bun install
bun run check-env
bun run setup
bun run dev
```

If `chatjs.connectAgent` is true in `package.json`, Next.js skips starting an agent. Point `EVE_INTERNAL_ORIGIN` at a separate worker running the same Chat integration and share `EVE_GATEWAY_SECRET` between the two servers. Follow `HOSTING.md` and run `bun run eve:check`. Deploy agent changes and run workflow setup on the worker. Connected web setup skips workflow migrations. On the worker, point `CHAT_APP_ORIGIN` at Chat for access checks, file operations and settlement. Keep `WORKFLOW_POSTGRES_URL` on the worker, including for verified PostgreSQL cleanup.

## Where to make changes

| To change | Start here |
| --- | --- |
| App name and sign-in settings | `app.config.ts` |
| Conversation model choices | `defineModelPolicy` in `lib/model-policy.ts` |
| Worker defaults | `agent/options.ts` |
| Agent instructions, hooks and tools | `agent/` |
| Routes and page layout | `app/` |
| Sidebar, messages and header | `components/chat/chat-sidebar.tsx`, `components/chat/chat-message-list.tsx`, `components/header-actions.tsx` |
| Composer button order | `composer-controls.ts` |
| Shared UI and theme | `components/ui/`, `app/globals.css` |
| Application policies and registrations | `integrations/` |
| Database tables | `lib/db/schema.ts` and each installed plugin's schema |

## Keep features installable

Move and restyle the UI freely. Keep the typed mounts from `integrations/chat/slots.tsx` where you want features to appear. For example, Search needs `SidebarActions` connected to the current owner, chat selection and action renderer. Change the renderers for sidebar actions, message actions and settings links to control their presentation. You can render the sidebar slots inside your own navigation component. Keep the mounts for Projects and the composer when changing their layouts.

Installed source lives in `chatjs/plugins/` and `chatjs/tools/`. To add a sidebar action to an installed plugin, export a component named `SidebarActions` from its `chat.slots.tsx`. The component receives the props of the matching app slot. Review your local changes with `chat-js status`. Run `chat-js sync` after changing plugin entry files. Edit the source or mounts directly and leave `chatjs/generated/` to the CLI.

Run `bun run test:types` and `bun run lint` before deploying. See [scheduled cleanup](./docs/cleanup.md) for maintenance.
