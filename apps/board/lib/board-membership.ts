interface Account {
  email: string;
  emailVerified: boolean;
}

export const boardMembership = (
  account: Account,
  env = process.env
): "owner" | "member" | null => {
  if (!account.emailVerified) {
    return null;
  }
  const email = account.email.trim().toLowerCase();
  if (!email) {
    return null;
  }
  const owner = env.FACTORY_OWNER_EMAIL?.trim().toLowerCase();
  if (email === owner) {
    return "owner";
  }
  if (
    (owner === undefined || owner === "") &&
    env.NODE_ENV === "development" &&
    env.VERCEL !== "1" &&
    email === "dev@localhost"
  ) {
    return "owner";
  }
  return env.FACTORY_MEMBER_EMAILS?.split(",").some(
    (member) => member.trim().toLowerCase() === email
  ) === true
    ? "member"
    : null;
};
