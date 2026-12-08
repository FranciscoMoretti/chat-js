/** Board resolves known @handles to @[actor-id]. Also accept the project handle and the literal @agent alias in prose. */
export function mentionsFactory(text: string, principal: string, project: string): boolean {
  const prose = text.replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`/g, " ");
  const mentions = prose.matchAll(/(?<![\w@.-])@(?:\[(?<actor>[^\]\s]+)\]|(?<handle>[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?(?:\/[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?)?)(?!:\S|[a-z0-9_/-]|\.(?=[a-z0-9])))/gi);
  for (const match of mentions) {
    const actor = match.groups?.actor;
    if (actor === principal) return true;
    const handle = match.groups?.handle?.toLowerCase();
    if (handle === "agent" || handle === project.toLowerCase()) return true;
  }
  return false;
}
