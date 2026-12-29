/** Keep the original filename and bytes for EVE, with a safe storage type. */
export const workspaceFile = (file: Readonly<File>): File => {
  const type = file.name.toLowerCase().endsWith(".md")
    ? "text/markdown"
    : "application/octet-stream";
  return file.type === type
    ? file
    : new File([file], file.name, { type, lastModified: file.lastModified });
};
