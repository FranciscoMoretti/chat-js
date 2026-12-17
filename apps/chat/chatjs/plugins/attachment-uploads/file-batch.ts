/** Keep the original File objects and order so a retry can reuse upload IDs. */
export const fileBatch = (
  files: readonly File[],
  maxBytes: number,
  remaining: number
) => {
  const accepted: File[] = [];
  const rejected: File[] = [];
  for (const file of files) {
    if (file.size > 0 && file.size <= maxBytes) {
      accepted.push(file);
    } else {
      rejected.push(file);
    }
  }
  return {
    files: accepted.slice(0, Math.max(remaining, 0)),
    rejected,
    overflow: files.length > remaining,
  };
};
