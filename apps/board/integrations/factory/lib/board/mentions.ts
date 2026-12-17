import { agentProfile } from "../local-board.ts";
import { fromMarkdown } from "mdast-util-from-markdown";

type MarkdownNode = {
  type: string;
  position?: { start: { offset?: number }; end: { offset?: number } };
  children?: readonly MarkdownNode[];
};

function outsideCode(text: string): string {
  const prose: string[] = [];
  let start = 0;
  function visit(node: MarkdownNode) {
    if (node.type === "code" || node.type === "inlineCode") {
      // The parser provides source offsets for both fenced blocks and inline spans.
      const from = node.position?.start.offset;
      const to = node.position?.end.offset;
      if (from !== undefined && to !== undefined) {
        prose.push(text.slice(start, from));
        start = to;
      }
    } else {
      node.children?.forEach(visit);
    }
  }
  visit(fromMarkdown(text));
  prose.push(text.slice(start));
  return prose.join(" ");
}

/** Board resolves known @handles to @[actor-id]. Also accept the project handle and the literal @agent alias in prose. */
export function mentionsFactory(text: string, principal: string, project: string): boolean {
  if (!text.includes("@")) return false;
  const prose = outsideCode(text);
  const mentions = prose.matchAll(/(?<![\w@.-])@(?:\[(?<actor>[^\]\s]+)\]|(?<handle>[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?(?:\/[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?)?)(?!:\S|[a-z0-9_/-]|\.(?=[a-z0-9])))/gi);
  for (const match of mentions) {
    const actor = match.groups?.actor;
    if (actor === principal || actor === `${principal}+${agentProfile}`) return true;
    const handle = match.groups?.handle?.toLowerCase();
    if (handle === "agent" || handle === project.toLowerCase()) return true;
  }
  return false;
}
