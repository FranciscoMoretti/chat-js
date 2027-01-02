import type { Permission } from "@vercel/board/access";
import { channel } from "../project.ts";

export const workspacePermissions = ["read", "post", "react", "label"] as const;
export const workspaceGrant = () => ({
  path: `${channel()}/`,
  permissions: workspacePermissions,
});

export const scopeProfile = (
  headers: Headers,
  profile: string | undefined,
  grant: { path: string; permissions: readonly Permission[] }
) => {
  if (profile !== undefined) {
    headers.set("x-board-profile", profile);
  }
  headers.set("x-board-can", `${grant.path}=${grant.permissions.join(",")}`);
};
