# Portable Markdown reports

The Research preset selects the native EVE workflow `@chatjs/deep-research`. The optional `research-reports` plugin owns two application integrations. Removing the plugin leaves the workflow and its dependencies in place. Adding it never schedules a research run.

| Destination | Behavior |
| --- | --- |
| Chat | A root account session with matching current and initiating principals and configured storage can publish a file. The renderer resolves the download from the authorized branch and call each time the conversation opens. |
| Board | The plugin records the authenticated principal, session and thread at request time, rechecks them at completion and reads only the file for that call. |
| Standalone or no plugin | EVE leaves Markdown in the session sandbox. Its lifetime depends on the sandbox provider. |

A successful `chatjs.tool-result` version 1 includes an output with `format` set to `report`, a title, `mediaType` set to `text/markdown`, the EVE call ID and the absolute sandbox path resolved from `reports/run-<URL-encoded call ID>/report.md`. Only the host decides where to send it. The optional Chat file card is a publication receipt. The producer does not depend on a document editor.

A plugin pins a trusted source and tool name in `nativeTool`. The CLI checks the EVE selection or the registry source recorded for the workflow. The publisher declares supported execution identities. These checks establish compatibility. At runtime the plugin still needs the authenticated destination, a matching requested and settled call, and a readable sandbox file at the exact path. It ignores failed calls, progress, clarification, unrelated results and child sessions.

A settled hook observes the result without changing the transcript. Chat derives the file key from the authorized branch, session and call, reserves it under the owner, and checks the deletion fence before storage access. Replays reuse the same file. After reinstall, existing files resolve through the same lookup. A missing file, a read-only transcript or a failed upload leaves a workspace message. Reports made while the plugin was absent are never automatically published.

Board rejects missing, empty or oversized reports before the first write. The limit is 72,000 UTF-16 code units. The durable answer workflow captures the Markdown and splits it into roughly 9,000-unit replies without splitting surrogate pairs. Keys include the session, thread, call and part index. Replaying the same captured bytes reuses written parts. A permanent refusal or exhausted retries can leave a partial report. The hook logs a warning and clears the pending call if it cannot read or queue the report. The regular answer can still complete. Retrying publication after this point requires a new request and a surviving sandbox file or regenerated report.

## Publication outcomes

[Publication](../../packages/registry/src/plugins/research-reports/src/publication.ts) has one set of outcomes for Chat and Board. The adapter checks the destination and supplies the send operation. The hook releases pending call state in `finally`.

| Outcome | Hook behavior |
| --- | --- |
| `skipped` | Ignore a failed call, progress, clarification or output outside the report contract. |
| `unconfigured` | Leave the report in the sandbox when Chat storage is off. |
| `rejected` | Stop delivery and log only the call ID and outcome. Keep identity, destination and path details private. |
| `missing` or `too-large` | Record the reason and skip the write. Empty Markdown counts as missing. |
| `accepted` | Chat finished its upload or Board accepted the handoff. A queued Board workflow might still be sending replies. |

Unexpected sandbox, storage or dispatch errors reach the optional hook. It logs a generic failure and the call ID. No outcome triggers a new research run or a blind publication retry. Board can retry delivery of the same keyed parts in the existing workflow.
