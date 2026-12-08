# Portable Deep Research

## Contract

Install `@chatjs/deep-research` in Factory’s EVE worker, or select the Deep Research application tool in Chat. Both distributions use the same `deepResearch` workflow and version 1 `chatjs.tool-result` envelope. A completed report carries `output.format = "report"`, a title and the call-specific Markdown file path. Clarifying questions and preliminary progress have separate formats. The Chat registry item adds a progress renderer. The native registry item can run in a standalone EVE sandbox.

## Execution and publication

| Entry point | Execution identity | Publication |
| --- | --- | --- |
| Chat | Account session, with the user’s installed connections | The root account session may use Chat’s generated-file uploader after validating the initiator and current principal and storage configuration. |
| Board | Factory service in local development or verified project runtime on Vercel | A Board hook handles a completed tool call under the authenticated thread’s scoped Board handle. |
| Other EVE channels | The channel’s session and configured connections | The workflow returns the report in the session sandbox. |

Both registry distributions declare `meta.chatjsCapability.contractVersion = 1` and `executionIdentities = ["user", "service"]`. Hosts can read these supported execution modes when selecting a capability. An older item with no declaration has unknown compatibility. These names describe the kind of caller. EVE authenticates the principal and the host enforces publication permissions at runtime.

Each installation selects the connections it can use. A service session needs a connection that supports its credentials. Execution itself requires a sandbox and model. Publication rights come from the host.

## Delivery flow

1. The workflow saves Markdown to the call-specific sandbox file and emits its existing final result.
2. The Board hook records the authenticated thread at `call.requested` in session-local EVE state. It consumes EVE’s committed `call.settled` event. It verifies the originating tool name, root session, authenticated service identity, thread binding and v1 report envelope.
3. The adapter reads the canonical file for the session and call. It publishes the Markdown to the bound thread with the Factory writer’s existing channel grants. The sandbox path and thread both come from trusted execution context and are checked independently of report text.
4. Board limits message text to 10,000 characters. Reports above 72,000 UTF-16 code units fail before the first write. Reports above 9,000 units use up to eight ordered parts with stable IDs derived from session, call and part. A part may extend by one unit to keep a Unicode character together. Retrying sends the same text under the same IDs. This uses ordinary Board replies and their visibility and sync settings.

## What other tools can reuse

The workflow needs a sandbox file and its versioned result. The optional `output.artifact` is a Chat file reference containing a file ID, media type, name, size and URL. When Chat storage is configured, Deep Research and `attach_workspace_file` use the same generated-file uploader and `FileArtifactCard` renderer. The native distribution replaces the uploader step with one that returns null.

On Board, the research hook recognizes the `deepResearch` tool and its report schema. It shares the Markdown reply writer with the Board channel, including Unicode-safe splitting, stable reply IDs and transient retries. Another tool still needs its own result-to-publication adapter. The v1 tool-result envelope alone does not grant publication rights or define a cross-app artifact publisher.

## Failure and compatibility

Progress, failed calls, clarification and child-session events cannot publish a report. A bare Board worker installs the hook using only its existing dependencies. Standalone EVE can produce the sandbox result using the native capability alone. A transient network or server failure retries the same part once. A missing file, malformed receipt or persistent write failure surfaces as a hook failure. A replay can reuse committed parts for an unchanged report. EVE does not promise automatic redelivery after a failed hook.

## Verification

Use the actual registry producer’s v1 result in the Board adapter test. Check a completed report, duplicate delivery, a partial write followed by retry, an untrusted or switched identity, and an unrelated tool. Keep Chat’s existing generated-file policy and optional renderer tests as the compatibility reference.
