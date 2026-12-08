# Shared EVE dispatch

Chat begins a conversation with an authenticated user's first message. Factory Board opens a session for a thread and can deliver many watcher events into it. Both call the named EVE v1 session endpoints. Each application owns the decision to admit a message, how to authenticate the call, and what to tell the user when delivery fails.

## Interface and ownership

| Caller | Application-owned input | Shared worker operation | Durable state |
| --- | --- | --- | --- |
| Chat creation | Account identity, authorized model and tool, prepared content | Open the named Chat worker with the admitted operation ID and initial message. Validate the returned session and require a first-delivery ID. | Existing Chat creation journal and conversation binding |
| Board watcher | Service identity, Board thread and event cursor, selected event text | Open the named Factory worker using the thread operation ID. Send the cursor as the EVE idempotency key with Board thread context. | Host PostgreSQL receipt keyed by Board scope, thread and cursor |

The server-side worker client accepts a worker name and an authenticated request function. It owns protocol paths, session identifier parsing, inactive-session reopening and bounded readiness retries. Each retry uses the original event key. Chat's subsequent sends, steering, cancellation and stream recovery retain their existing journal and native session handling.

## Who publishes a reply?

The Board watcher labels a directly addressed post with its thread and mention status in authenticated EVE client context. It recognizes the Factory actor, the project handle, and the literal `@agent` alias in prose. Reactions, scheduled wake-ups and ordinary background posts do not request automatic publication.

The Board channel binds the destination when EVE consumes the mention. Steering messages in the same turn share one final answer; the next turn starts with its own publication decision. On successful settlement, the channel publishes final text to that thread using stable reply IDs. It ignores reasoning, tool results and narration. During a direct turn, the ordinary `vb reply` command is disabled. A successful explicit reply carrying attachments serves as the answer and suppresses the automatic text. Background turns can still use the Board tools when work warrants a reply, or finish silently.

## Ordering and failure behavior

EVE 1.6.0 derives a continuation token from the authenticated principal and operation ID. Its create handler first resolves that token, then calls the session creator on a miss. Board supplies a PostgreSQL transaction advisory lock per thread to serialize concurrent initial opens across host processes. The lock key includes backend, project channel namespace and Board name. Different threads use independent locks.

A transaction claims the event key using a unique receipt. An already committed receipt completes the watcher without contacting EVE. On a new receipt the watcher opens the thread's session and submits the message, then PostgreSQL commits on success. A failure rolls the receipt back for retry. Each attempt has a 30-second HTTP budget including lock waiting, with a 10-second database lock timeout. The watcher releases the connection before retry backoff. The overall watcher has a 235-second deadline, followed by the existing thread-visible failure notice when delivery exhausts its attempts.

A crash after remote acceptance and before local commit leaves delivery uncertain. EVE can deduplicate the retried key in the same session. Session expiry during that window can allow a duplicate in a replacement session. A strict once-only guarantee across that case would require an upstream delivery receipt query or a durable protocol shared with EVE. Successful local commits survive session rollover. Receipts hold opaque identifiers, grow with accepted events, and must be retained for the Board's replay horizon. An operator retiring a Board can remove that Board scope's receipts after disabling its watcher.

## Rollout and verification

New Board recipes generate the receipt table from the existing Factory schema module. Upgrading an existing Board requires generating and applying its schema migration before enabling the updated watcher. Installations on an earlier release continue to use their own watcher code.

- The Chat creation tests exercise admission, operation identity and returned bindings through the production path.
- The worker protocol test drives inactive-session and readiness responses. It checks every request for key and thread-context preservation.
- The PostgreSQL test uses two independent connections and an injected delivery function. It races two first events, replays an accepted cursor after simulated session rollover, and verifies a failed attempt can be retried. Run it with `CHATJS_DISPATCH_TEST_DATABASE_URL` pointing at a disposable database and `bun test packages/cli/test/board-dispatch.test.ts`. Each run creates and removes its own schema.
