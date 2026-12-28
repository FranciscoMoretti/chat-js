import { installedBoardAgentRuntime } from "../../chatjs/generated/installed-board-agent-runtime.ts";
import { isLocalBoard, selfHostedBoard } from "../local-board.ts";
import { channel } from "../project.ts";
import { directPrefix } from "./direct.ts";
import { isDemoDeployment } from "./demo.ts";

// Local and self-hosted Board have in-process sync and a separate native
// match registration. Managed Board has one registration for watchers and sync.
export const nativeAgentsEnabled = () =>
  installedBoardAgentRuntime !== null &&
  !isDemoDeployment() &&
  (isLocalBoard() || selfHostedBoard);

export const nativeAgentWakePath =
  installedBoardAgentRuntime?.wakePath ?? "/eve/v1/board";
export const nativeAgentProtocolPath = "/api/board/native";

export const nativeAgentRegistration = () => ({
  url: null,
  watch: { named: { tail: `${channel()}/` }, direct: { tail: directPrefix } },
});

export const nativeAgentBoardUrl = () =>
  new URL(
    nativeAgentProtocolPath,
    process.env.BOARD_ORIGIN ?? process.env.APP_URL ?? "http://127.0.0.1:3229"
  ).href;
