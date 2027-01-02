import type { Board } from "@vercel/board";
import { agentProfile } from "../local-board.ts";
import { workspaceGrant } from "./permissions.ts";
/** The agent can read, post, react and label in this workspace's channels. */
const grant = workspaceGrant();
export const AGENT_CAN = {
  [grant.path]: grant.permissions,
} as const;

/**
 * Give the agent an assignable identity with narrower permissions than the deployment.
 */
export const agentBoard = (board: Board): Board =>
  board.as(agentProfile, { can: AGENT_CAN });
