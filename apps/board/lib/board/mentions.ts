import { mentionedActors } from "@vercel/board/schemas";
import { bindHandles } from "../workspace/mentions.ts";
import { agentProfile } from "../local-board.ts";

/** Board resolves known @handles to @[actor-id]. Also accept the project handle and the literal @agent alias in prose. */
export const mentionsAgent = (
  text: string,
  principal: string,
  project: string
): boolean => {
  if (!text.includes("@")) {
    return false;
  }
  const actor = `${principal}+${agentProfile}`;
  const aliases = new Map([
    ["agent", actor],
    [project.toLowerCase(), actor],
  ]);
  const prose = bindHandles(text, aliases, "detect");
  return mentionedActors(prose).some((id) => id === principal || id === actor);
};
