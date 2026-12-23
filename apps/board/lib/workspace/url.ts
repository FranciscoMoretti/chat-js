// Workspace selection follows the document, never a shared cookie. Two tabs
// can edit different Boards without either changing the other's destination.
export const workspaceUrl = (path: string) => {
  if (typeof window === "undefined") {
    return path;
  }
  const workspace = new URLSearchParams(window.location.search).get(
    "workspace"
  );
  if (workspace === null) {
    return path;
  }
  const url = new URL(path, window.location.origin);
  url.searchParams.set("workspace", workspace);
  return url.pathname + url.search + url.hash;
};
