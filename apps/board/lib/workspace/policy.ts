// The original deployment has a single service identity. Only that workspace
// can use the deployment watcher, native scheduler and connected services.
export const legacyId = "legacy";
export const workspaceCapabilities = (id: string) => {
  const deployment = id === legacyId;
  return {
    personal: !deployment,
    scheduling: deployment,
    integrations: deployment,
    watcher: deployment,
  };
};

export interface Workspace {
  id: string;
  name: string;
  image: string | null;
  role: "owner" | "member";
  // Display labels for historical authors, never addressable accounts.
  authorLabels?: readonly { profile: string; name: string }[];
  capabilities: ReturnType<typeof workspaceCapabilities>;
}

// Preserve the unqualified keys of pre-workspace installations.
export const workspaceKey = (id: string, key: string) =>
  id === legacyId ? key : `${id}:${key}`;

interface Account {
  email: string;
  emailVerified: boolean;
}

export const emailKey = (email: string) => email.trim().toLowerCase();

export const configuredMembers = (env = process.env) =>
  (env.BOARD_MEMBER_EMAILS ?? "").split(",").map(emailKey).filter(Boolean);

export const ownerEmail = (env = process.env) => {
  const configured = emailKey(env.BOARD_OWNER_EMAIL ?? "");
  return configured || undefined;
};

// The deployment owner is the recovery account. An explicit revocation
// overrides even a seeded member while the environment still lists them.
export const boardMembership = (
  account: Account,
  env = process.env,
  granted?: boolean
): "owner" | "member" | null => {
  const email = emailKey(account.email);
  if (!account.emailVerified || email === "") {
    return null;
  }
  if (email === ownerEmail(env)) {
    return "owner";
  }
  return (granted ?? configuredMembers(env).includes(email)) ? "member" : null;
};
