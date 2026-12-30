import { z } from "zod";

export const githubSender = z.object({
  id: z.number().int().positive(),
  login: z.string().regex(/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/u),
});
export type GitHubSender = z.infer<typeof githubSender>;

interface Trigger {
  by: { principal: string; profile: string | null };
  author?: {
    kind?: string;
    name?: string | null;
    platform?: string;
    verified?: boolean;
  } | null;
  origin?: { thread?: string | null } | null;
}

const importedCaller = (
  profile: string,
  author: NonNullable<Trigger["author"]>
) => {
  if (author.platform === "github") {
    const id = /^github:user:(?<id>\d+)$/u.exec(profile)?.groups?.id;
    const user = githubSender.safeParse({
      id: Number(id),
      login: author.name,
    });
    return user.success ? user.data : "participant";
  }
  return author.platform === "slack" &&
    /^slack:user:[UW][A-Z0-9]+$/u.test(profile)
    ? "team"
    : "participant";
};
// A profile name means something only under the principal that imported it.
// Never let an independent Board participant impersonate a synced author.
export const callerFor = (message: Trigger, principal: string) => {
  const { by, author, origin } = message;
  const imported = author?.kind === "external" && author.verified === true;
  if (imported) {
    const profile = by.profile ?? by.principal;
    if (by.profile !== null && by.principal !== principal) {
      return "participant";
    }
    return importedCaller(profile, author);
  }
  if (
    by.principal !== principal ||
    author?.kind === "external" ||
    origin?.thread?.startsWith("github:") === true
  ) {
    return "participant";
  }
  return by.profile?.startsWith("m-") === true || by.profile === "agent"
    ? "team"
    : "participant";
};

export const senderFrom = (
  attributes: Readonly<Record<string, string | readonly string[]>> | undefined
) => {
  if (attributes?.githubSender === undefined) {
    return null;
  }
  return githubSender.parse(JSON.parse(String(attributes.githubSender)));
};
