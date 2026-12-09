# Factory Board source

`components/factory-board` contains the shared presentation. Create supplies a fixture client and the scaffold supplies the signed-in Board client.

`scaffold` contains files installed into generated applications, including the Board routes, the Factory worker, and its lockfile. The CLI template packer reads the file list in `template-source.ts`. Validate the downstream source through a generated Board app.

The CLI packages these files as its Board starter. Generate an app with `bunx chat-js create my-board --app board --yes`. Create exports the same starter as an app preset with your chosen backend, agent settings, and optional Search. The recipe at `chatjs/agent-recipe.json` records the CLI version and can be replayed with that version using `chat-js create my-board --recipe <path> --yes`.

Run `bun template:sync` to refresh the packaged starter.
