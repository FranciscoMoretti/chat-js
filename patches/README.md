# Maintained runtime dependencies

ChatJS and generated apps install official [EVE 1.32.0](https://github.com/vercel/eve/releases/tag/eve%401.32.0). See the [EVE upgrade notes](../docs/eve-package-development.md) for session continuity across versions.

## Supported upstream contracts

- `@ai-sdk/mcp@2.0.122` contains upstream commit `4b5cb49`, which coalesces legacy SSE OAuth refresh and reuses newer tokens after late 401 responses. The local MCP patch and its scaffold archive are removed. The ChatJS runtime pairs `ai@7.1.23` and `@ai-sdk/gateway@4.0.183` with `@ai-sdk/provider-utils@5.0.99`. Preserve the transport refresh tests and application cross-client OAuth lock tests on upgrades.
- `files-sdk@2.5.0` implements private Vercel Blob signed downloads through its supported adapter. ChatJS configures private access and a five-minute default; it no longer implements signing. Contract tests execute the SDK adapter with mocked Blob network calls and cover read-write token credentials, OIDC/store credentials, expiry and abort signals.
- `@workflow/world-postgres@5.9.0` skips consumed stream chunks upstream. All starters install the published package directly. ChatJS verifies its migration boundary and fences the regular and executor queue tasks and the provider's run and payload tables.

ChatJS's `defineToolSet` retains native tool input and output inference and the application durable-output constraint for dynamically registered tools.

See [the acceptance evidence and outstanding contracts](../docs/runtime-dependency-acceptance.md) for the exact verification scope.
