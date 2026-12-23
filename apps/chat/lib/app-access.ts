import { restrictedAccess } from "./access-config";
import { z } from "zod";

const normalize = (value: string) => value.trim().toLowerCase();
const entries = (value?: string) =>
  new Set((value ?? "").split(",").map(normalize).filter(Boolean));

interface Identity {
  email: string;
  emailVerified: boolean;
}

// These lists stay out of the public app config, recipe URLs and client bundles.
export const accessPolicy = (
  restricted: boolean,
  env: Readonly<Record<string, string | undefined>>
) => {
  const domains = entries(env.AUTH_ALLOWED_DOMAINS);
  const emails = entries(env.AUTH_ALLOWED_EMAILS);
  const excluded = entries(env.AUTH_BLOCKED_EMAILS);
  const errors: string[] = [];
  if (restricted) {
    if (!domains.size && !emails.size) {
      errors.push("Set AUTH_ALLOWED_DOMAINS or AUTH_ALLOWED_EMAILS.");
    }
    if (
      [...domains].some(
        (domain) =>
          !z.hostname().safeParse(domain).success || !domain.includes(".")
      )
    ) {
      errors.push(
        "Use exact domains without @ or wildcards in AUTH_ALLOWED_DOMAINS."
      );
    }
    if (
      [...emails, ...excluded].some(
        (email) => !z.email().safeParse(email).success
      )
    ) {
      errors.push(
        "Check the addresses in AUTH_ALLOWED_EMAILS and AUTH_BLOCKED_EMAILS."
      );
    }
  }
  const allows = (user: Identity) => {
    if (!restricted) {
      return true;
    }
    const email = normalize(user.email);
    if (
      errors.length ||
      !user.emailVerified ||
      excluded.has(email) ||
      !z.email().safeParse(email).success
    ) {
      return false;
    }
    return (
      emails.has(email) || domains.has(email.slice(email.lastIndexOf("@") + 1))
    );
  };
  return { errors, allows };
};

export const appAccess = accessPolicy(restrictedAccess, process.env);
