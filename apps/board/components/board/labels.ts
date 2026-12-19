export const parseLabels = (value = ""): Record<string, string> | undefined => {
  if (!value.trim()) {
    return undefined;
  }
  return Object.fromEntries(
    value.split(",").map((pair) => {
      const [name, ...parts] = pair.trim().split("=");
      const field = name.trim();
      const content = parts.join("=").trim();
      if (!field || field.startsWith("board.") || !content) {
        throw new Error(
          "Use key=value for each label. Board reserves the board. prefix."
        );
      }
      return [field, content];
    })
  );
};

// A Board label filter matches a key alone or one of several values.
// Preserve any further equals signs in the value.
export const matchesLabel = (
  filter: string,
  labels: Record<string, string>,
  root?: Record<string, string>
) => {
  const [key, ...rest] = filter.split("=");
  const values = rest.length ? rest.join("=").split("|") : undefined;
  return [labels, root].some(
    (record) =>
      record !== undefined &&
      Object.hasOwn(record, key) &&
      (values === undefined || values.includes(record[key]))
  );
};
