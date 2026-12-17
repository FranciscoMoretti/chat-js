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

// Bind a selection to an actor ID even if the display name changes before send.
export const mentionLabel = (member: BoardMember) =>
  member.kind === "agent"
    ? "agent"
    : member.name
        .toLowerCase()
        .replaceAll(/[^\p{L}\p{N}]+/gu, "-")
        .replaceAll(/^-|-$/gu, "") || "member";

export const expandMentions = (
  text: string,
  selected: ReadonlyMap<string, string>
) =>
  text.replaceAll(
    /(?<![\w@.-])@(?<alias>[\p{L}\p{N}_-]+)/gu,
    (token: string, key: string) => {
      const actor = selected.get(key);
      return actor === undefined ? token : `@[${actor}]`;
    }
  );

export const readableMentions = (
  text: string,
  people: readonly BoardMember[]
) =>
  text.replaceAll(
    /@\[(?<actor>[^\]\s]+)\]/gu,
    (token: string, actor: string) => {
      const member = people.find((person) => person.actor === actor);
      return member ? `@${mentionLabel(member)}` : token;
    }
  );
