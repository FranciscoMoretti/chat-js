# Portable Markdown reports

The Research preset selects `@chatjs/deep-research`. The registry publishes its execution identities and versioned report contract. This metadata describes which runtimes the tool can execute under. Each host controls publication.

| Destination | Behavior |
| --- | --- |
| Chat | The CLI installs the web distribution once. A root account session with matching current and initiating principals and configured storage uses the generated-file uploader. The existing renderer displays the file card. |
| Board | Only a selected report producer gets a hook. The hook records the authenticated service or runtime principal, session and thread at request time, rechecks them at completion and reads only the file for that call. |
| Standalone | The native distribution leaves Markdown in the session sandbox. It needs no Chat account, file provider or Board credentials. |

A successful `chatjs.tool-result` version 1 includes an output with `format` set to `report`, a title, `mediaType` set to `text/markdown`, the EVE call ID and the absolute sandbox path resolved from `reports/run-<URL-encoded call ID>/report.md`. Only the host decides where to send it. The optional Chat file card is a publication receipt. The producer does not depend on a document editor.

To add a producer, register its trusted registry address, tool export and identities in `packages/registry/report-capabilities.ts`, include its publication metadata in the registry item, and emit the same descriptor. The Board consumer checks the installed list before recording a call. It ignores failed calls, progress, clarification, unrelated results and child sessions.

Board rejects missing, empty or oversized reports before the first write. The limit is 72,000 UTF-16 code units. The durable answer workflow captures the Markdown and splits it into roughly 9,000-unit replies without splitting surrogate pairs. Keys include the session, thread, call and part index. Replaying the same captured bytes reuses written parts. A permanent refusal or exhausted retries can leave a partial report. The hook logs a warning and clears the pending call if it cannot read or queue the report. The regular answer can still complete. Retrying publication after this point requires a new request and a surviving sandbox file or regenerated report.
