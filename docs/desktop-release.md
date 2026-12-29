# Desktop release workflow

The [Publish Desktop Artifacts workflow](../.github/workflows/electron-release.yml) publishes the Chat reference companion when the Electron package version changes on `main`. It preserves the original Chat desktop profile with `DESKTOP_PROFILE_NAME` and the existing protocol prefix across the display-name change.

To release the public Board companion, open the workflow in GitHub Actions and run it on `main`. Select `board`, set `board_origin` to `https://board.chatjs.dev`, and enable `publish_public_board`. This publishes a separate `board-desktop-v<version>` prerelease and leaves the latest stable release untouched. Automatic updates are disabled.

For a custom Board origin, select `board`, provide the deployed HTTPS origin, and leave `publish_public_board` disabled. The hosted app must include the Desktop plugin and use the reference `board` protocol prefix. Download the `board-unsigned-*` workflow artifacts for testing. They include a universal macOS build and x64 Windows and Linux installers.

macOS builds are ad-hoc signed and the workflow verifies the packaged ZIP's app signature. Release assets include `SHA256SUMS.txt`. Follow the [desktop distribution guide](../apps/docs/deployment/desktop.mdx) for user installation and first-launch approval instructions.
