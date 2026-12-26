// Public names are local to a workspace. The SDK profile remains the stable actor.
export const claimHandle = (name: string, taken: Set<string>) => {
  const base =
    name
      .normalize("NFKD")
      .toLowerCase()
      .replaceAll(/\p{M}/gu, "")
      .replaceAll(/[^a-z0-9]+/gu, "-")
      .slice(0, 48)
      .replaceAll(/^-|-$/gu, "") || "member";
  let handle = base;
  for (let suffix = 2; taken.has(handle); suffix += 1) {
    handle = `${base}-${suffix}`;
  }
  taken.add(handle);
  return handle;
};
