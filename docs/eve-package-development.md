# EVE upgrades in ChatJS

ChatJS and its generated apps pin the official `eve` package. Keep the dependency version consistent across workspaces and verify the lockfile with `bun install --frozen-lockfile`. Generated apps must resolve the package by its published name in a clean install. The [fork inventory](https://github.com/FranciscoMoretti/eve/blob/francisco/chatjs-package/README.md#retained-contracts) records the prior distribution.

## Branch history

ChatJS captures a settled prefix as EVE history for edit and regenerate. The authenticated channel sends the captured parts to EVE. Private attachment URLs resolve through the owner-checked file hook. EVE imports completed tool arguments and results without invoking tools or running their hooks.

Start new chats with EVE 1.6.0 at cutover. Fork-created sessions and branch captures are outside the supported history format. Stop the old app from creating sessions, then run the ChatJS database migrations before serving the upgraded app. The cutover excludes existing sessions and unfinished creations from automatic recovery and keeps their recorded usage and chat data.
