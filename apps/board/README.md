# Factory Board source

`components/factory-board` contains the shared presentation. Create supplies a fixture client and the scaffold supplies the signed-in Board client.

`scaffold` contains files installed into generated applications, including the Board routes, the Factory worker, and its lockfile. The registry generator reads the explicit file lists in `registry-source.ts`. Validate the downstream source through a generated Board app.

The CLI packages these files as its Board starter. Generate an app with `bunx chat-js create my-board --app board --yes`. Create exports the same starter as an app preset with your chosen backend, agent settings, and optional Search. The recipe at `chatjs/agent-recipe.json` records the CLI version and can be replayed with that version using `chat-js create my-board --recipe <path> --yes`.

Board uses the shared Next host routes for sign-in and readiness. Its own route and worker files are listed in `registry-source.ts`. The Board database includes the host account tables and the Board account mapping. Board capabilities run in the named Factory worker. The spreadsheet viewer is available through the shared artifact contribution used by Chat.

Run `bun run --cwd apps/site sync:create` to update the public registry payloads.
