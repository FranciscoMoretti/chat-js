# Shared EVE dispatch

Chat begins a conversation with an authenticated user's first message. Factory Board opens a session for a thread and can deliver many watcher events into it. Both call the starter’s EVE v1 session endpoints under `/eve/v1`. Each application owns the decision to admit a message, how to authenticate the call, and what to tell the user when delivery fails.

## Interface and ownership

| Caller | Application-owned input | Shared worker operation | Durable state |
| --- | --- | --- | --- |
| Chat creation | Account identity, authorized model and tool, prepared content | Open the Chat starter’s worker with the admitted operation ID and initial message. Validate the returned session and require a first-delivery ID. | Existing Chat creation journal and conversation binding |
| Board watcher | Service identity, Board thread and event cursor, selected event text | Open the Board starter’s worker using the thread operation ID. Send the cursor as the EVE idempotency key with Board thread context. | Host PostgreSQL receipt keyed by Board scope, thread and cursor |

The server-side worker client accepts an authenticated request function. It owns protocol paths, session identifier parsing, inactive-session reopening and bounded readiness retries. Each retry uses the original event key. Chat's subsequent sends, steering, cancellation and stream recovery retain their existing journal and native session handling.

## Who publishes a reply?

The Board watcher labels a directly addressed post with its thread and mention status in authenticated EVE client context. It recognizes the Factory actor, the project handle, and the literal `@agent` alias in prose. Reactions, scheduled wake-ups and ordinary background posts do not request automatic publication.

The Board channel imports a history entry for each authenticated direct mention. EVE's consumed delivery carries its own entry even when queued or steered messages share a turn. The entry identifies the caller and thread. Ordinary Board text cannot supply this metadata. The newest consumed mention requests a final answer, and subsequent background deliveries leave that request in place. The next turn starts with its own publication decision. On successful settlement, the channel publishes final text to that thread using stable reply IDs. It ignores reasoning, tool results and narration. During a direct turn, the ordinary `vb reply` command is disabled. A successful explicit reply carrying attachments answers the mention that started that tool call. A later mention in the same turn can still receive an answer. Background turns can still use the Board tools when work warrants a reply, or finish silently.

## Ordering and failure behavior

EVE 1.6.0 derives a continuation token from the authenticated principal and operation ID. Its create handler first resolves that token, then calls the session creator on a miss. Board supplies a PostgreSQL transaction advisory lock per thread to serialize concurrent initial opens across host processes. The lock key includes backend, project channel namespace and Board name. Different threads use independent locks.

A transaction claims the event key using a unique receipt. An already committed receipt completes the watcher without contacting EVE. On a new receipt the watcher opens the thread's session, submits the message, then commits. PostgreSQL chooses the order among concurrent events for the same thread. The cursor identifies a replay and supplies no ordering guarantee.

One attempt has 30 seconds across pool checkout, SQL, EVE, and commit. The watcher shares the host's postgres.js pool and its connection limit. A caller can expire while queued. If postgres.js later grants that queued transaction, it immediately rolls back before taking the thread lock. A blocked statement receives a PostgreSQL cancellation request when the deadline expires. Expiry during HTTP rejects the transaction even if the transport never settles. A retry may briefly wait for the preceding rollback.

Before taking any thread lock, the watcher sets transaction-local statement and idle-in-transaction timeouts from the remaining budget, plus a ten-second lock timeout. On PostgreSQL 17 and later it also sets the server's whole-transaction timeout. These server limits release database locks even if the host disappears or a cancellation request is lost. Older PostgreSQL versions enforce the statement and idle limits individually. The overall watcher allows three attempts within 235 seconds, then writes the existing thread-visible failure notice.

A crash after remote acceptance and before local commit leaves delivery uncertain. EVE can deduplicate the retried key in the same session. Session expiry during that window can allow a duplicate in a replacement session. A strict once-only guarantee across that case would require an upstream delivery receipt query or a durable protocol shared with EVE. Successful local commits survive session rollover. Receipts hold opaque identifiers, grow with accepted events, and must be retained for the Board's replay horizon. An operator retiring a Board can remove that Board scope's receipts after disabling its watcher.

## Rollout and verification

New Board recipes generate the receipt table from the existing Factory schema module. Upgrading an existing Board requires generating and applying its schema migration before enabling the updated watcher. Installations on an earlier release continue to use their own watcher code.

- The Chat creation tests exercise admission, operation identity and returned bindings through the production path.
- The worker protocol test drives inactive-session and readiness responses. It checks every request for key and thread-context preservation.
- The PostgreSQL tests race first events on independent connections, replay a committed cursor after session rollover and retry a failed delivery. They also exhaust a one-connection pool, cancel a receipt insert blocked in PostgreSQL, and interrupt an unresponsive remote delivery. Each case verifies that the next wake can use the pool and thread lock. Run them with `CHATJS_DISPATCH_TEST_DATABASE_URL` pointing at a disposable database and `bun test packages/cli/test/board-dispatch.test.ts`. Each test creates and removes its own schema.
