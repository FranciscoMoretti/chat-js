import type { Board } from "@vercel/board";
import { agentProfile } from "../local-board.ts";
import { channel } from "../project.ts";
/** The agent can read, post, react and label in this workspace's channels. */
export const AGENT_CAN = {
  [`${channel()}/`]: ["read", "post", "react", "label"],
} as const;

/**
 * Give the agent an assignable identity with narrower permissions than the deployment.
 */
export const agentBoard = (board: Board): Board =>
  board.as(agentProfile, { can: AGENT_CAN });
