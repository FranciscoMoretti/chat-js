/**
 * A repo as GitHub writes it, from what someone typed or pasted: `acme/web`, its URL with or
 * without the scheme, or what `git clone` takes. Nothing when it isn't one: what's kept goes into a
 * message the agent reads, so it's a repo's name and no more.
 */
export const repoName = (input: unknown): string | null => {
  if (typeof input !== "string") {
    return null;
  }
  const name = input
    .trim()
    .replace(
      /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/|git@github\.com:)/iu,
      ""
    )
    .replace(/\/$/u, "")
    .replace(/\.git$/iu, "");
  // An owner is letters, digits and single hyphens, 39 at most; a repo adds `.` and `_`, 100 at most.
  if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/u.test(name)) {
    return null;
  }
  return /\/\.{1,2}$/u.test(name) ? null : name;
};
