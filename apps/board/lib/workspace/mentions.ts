import { fromMarkdown } from "mdast-util-from-markdown";
import type { BoardMember } from "./member";

export const mentionAt = (text: string, caret: number) => {
  const match = /(?:^|\s)@(?<query>[\p{L}\p{N}_.-]*)$/u.exec(
    text.slice(0, caret)
  );
  if (!match || /[\p{L}\p{N}_]/u.test(text.at(caret) ?? "")) {
    return null;
  }
  return {
    start: caret - match[1].length - 1,
    end: caret,
    query: match[1].toLowerCase(),
  };
};

interface MarkdownNode {
  type: string;
  referenceType?: string;
  position?: { start: { offset?: number }; end: { offset?: number } };
  children?: readonly MarkdownNode[];
}

// Only explicit link labels can contain prose. Shortcut and collapsed
// labels double as reference keys, so keep those intact.
const literalNodes = new Set([
  "code",
  "inlineCode",
  "link",
  "linkReference",
  "imageReference",
  "image",
  "definition",
]);

const mapProse = (
  text: string,
  map: (part: string) => string,
  mode: "bind" | "detect" | "display"
): string => {
  const prose: string[] = [];
  let start = 0;
  const protect = (from: number, to: number) => {
    prose.push(
      map(text.slice(start, from)),
      mode === "detect" ? " " : text.slice(from, to)
    );
    start = to;
  };
  const visit = (node: MarkdownNode) => {
    const from = node.position?.start.offset;
    const to = node.position?.end.offset;
    if (from !== undefined && to !== undefined) {
      if (
        (node.type === "link" && text[from] === "[") ||
        (node.type === "linkReference" && node.referenceType === "full")
      ) {
        // Labels are prose, including the actor in @[actor](today).
        // Keep the closing bracket with the label and skip the destination.
        for (const child of node.children ?? []) {
          visit(child);
        }
        const end = node.children?.at(-1)?.position?.end.offset ?? from + 1;
        protect(end + 1, to);
        return;
      }
      if (literalNodes.has(node.type)) {
        protect(from, to);
        return;
      }
    }
    for (const child of node.children ?? []) {
      visit(child);
    }
  };
  visit(fromMarkdown(text));
  prose.push(map(text.slice(start)));
  return prose.join("");
};

const handlePattern =
  /(?<![\w@./-])@(?<alias>[\p{L}\p{N}](?:[\p{L}\p{N}._-]*[\p{L}\p{N}])?)(?!:\S|[\p{L}\p{N}_/-]|\.(?=[\p{L}\p{N}]))/gu;

// Bind a selection to an actor ID even if the display name changes before send.
const expandMentions = (text: string, selected: ReadonlyMap<string, string>) =>
  text.replaceAll(handlePattern, (token: string, key: string) => {
    const actor = selected.get(key.toLowerCase());
    return actor === undefined ? token : `@[${actor}]`;
  });

export const bindHandles = (
  text: string,
  handles: ReadonlyMap<string, string>,
  mode: "bind" | "detect" = "bind"
) =>
  text.includes("@")
    ? mapProse(text, (part) => expandMentions(part, handles), mode)
    : text;

export const hasAgentAlias = (text: string) =>
  text.includes("@") &&
  [...mapProse(text, (part) => part, "detect").matchAll(handlePattern)].some(
    (match) => match[1].toLowerCase() === "agent"
  );

export const bindMemberHandles = (
  text: string,
  members: readonly BoardMember[]
) =>
  bindHandles(
    text,
    new Map(
      members
        .filter(
          (person) =>
            person.available !== false &&
            (person.kind === "person" || person.handle !== "agent")
        )
        .map((person) => [person.handle, person.actor])
    )
  );

// Older agent replies sometimes quoted a bare SDK profile instead of an exact mention.
const internalProfile = /^m-[a-z0-9-]+-[a-f0-9]{16}$/u;
export const safeProfileName = (profile: string) =>
  internalProfile.test(profile) ? "Former member" : profile;

const formatPart = (
  text: string,
  people: readonly BoardMember[],
  missing: (token: string) => string
) =>
  text.replaceAll(
    /@(?:\[(?<actor>[^\]\s]+)\]|(?<profile>m-[a-z0-9-]+-[a-f0-9]{16})(?![a-z0-9-]))/gu,
    (token: string, actor?: string, profile?: string) => {
      const member = people.find((person) =>
        actor === undefined
          ? person.actor.endsWith(`+${profile}`)
          : person.actor === actor
      );
      if (member) {
        return `@${member.handle}`;
      }
      return profile !== undefined ||
        internalProfile.test(actor?.split("+").at(-1) ?? "")
        ? missing(token)
        : token;
    }
  );

const formatMentions = (
  text: string,
  people: readonly BoardMember[],
  missing: (token: string) => string
) =>
  text.includes("@[") || text.includes("@m-")
    ? mapProse(text, (part) => formatPart(part, people, missing), "display")
    : text;

export const readableMentions = (
  text: string,
  people: readonly BoardMember[]
) => formatMentions(text, people, () => "Former member");

// Keep the directory snapshot that opened the editor. Unresolved mentions need
// distinct, removable labels even if the directory loads or changes mid-edit.
export const editMentions = (
  source: string,
  people: readonly BoardMember[]
) => {
  const tokens = new Map<string, string>();
  const placeholder = /@\[Member \d+\]/gu;
  const literal = new Set(source.match(placeholder));
  let next = 1;
  const text = formatMentions(source, people, (token) => {
    let label: string;
    do {
      label = `@[Member ${next}]`;
      next += 1;
    } while (literal.has(label));
    tokens.set(label, token);
    return label;
  });
  return {
    text,
    serialize: (draft: string) =>
      bindMemberHandles(draft, people).replaceAll(
        placeholder,
        (label) => tokens.get(label) ?? label
      ),
  };
};
