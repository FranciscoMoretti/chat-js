# @chat-js/electron

## 0.3.5

### Patch Changes

- Name the Chat desktop app Chat across its installers, windows and menus. Give Chat and Board distinct app icons and preserve the previous Chat profile and protocol.

## 0.3.4

### Patch Changes

- Refresh the desktop window once sign-in completes so the account appears without restarting. Allow another sign-in attempt if the browser token exchange stalls or fails.

## 0.3.3

### Patch Changes

- Ad-hoc sign macOS desktop builds after combining Apple Silicon and Intel binaries, verify the distributed app signature, and document first-launch approval for builds without Apple Developer ID signing.
- Limit links opened in the system browser to HTTP and HTTPS, including OAuth popups.
- Handle Windows installer events before normal app startup and create and remove Squirrel shortcuts.

## 0.3.2

### Patch Changes

- [#180](https://github.com/FranciscoMoretti/chat-js/pull/180) [`eee3cdc`](https://github.com/FranciscoMoretti/chat-js/commit/eee3cdcf32c89129d895774cfed420914c058214) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - Unify package releases around Changesets by removing the dedicated registry deploy workflow and switching the CLI's default registry source to the published `@chat-js/registry` package on npm.

## 0.3.1

### Patch Changes

- Test patch release generation across all releasable packages.

## 0.3.0

### Minor Changes

- [#136](https://github.com/FranciscoMoretti/chat-js/pull/136) [`6b1458c`](https://github.com/FranciscoMoretti/chat-js/commit/6b1458cb071fe4e67bca99fa86ff55bfb4852c64) Thanks [@FranciscoMoretti](https://github.com/FranciscoMoretti)! - Add a Changesets-driven desktop release flow for the Electron app. Desktop artifacts are versioned through the shared version PR flow, then published to GitHub Releases for the ChatJS reference app.
