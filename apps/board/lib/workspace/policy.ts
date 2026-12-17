interface Account {
  email: string;
  emailVerified: boolean;
}

export const emailKey = (email: string) => email.trim().toLowerCase();

export const configuredMembers = (env = process.env) =>
  (env.FACTORY_MEMBER_EMAILS ?? "").split(",").map(emailKey).filter(Boolean);

export const ownerEmail = (env = process.env) => {
  const configured = emailKey(env.FACTORY_OWNER_EMAIL ?? "");
  if (configured !== "") {
    return configured;
  }
  return env.NODE_ENV === "development" && env.VERCEL !== "1"
    ? "dev@localhost"
    : undefined;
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
