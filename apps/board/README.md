# Factory Board source

`components/factory-board` contains the shared presentation. Create supplies a
fixture client and the scaffold supplies the signed-in Board client.

`scaffold` contains files installed into generated applications, including the
Board routes, the Factory worker, and its lockfile. The registry generator reads
the explicit file lists in `registry-source.ts`. Validate the downstream source
through a generated Board app.

Run `bun run --cwd apps/site sync:create` to update the public registry payloads.
