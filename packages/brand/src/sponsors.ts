export const sponsorshipUrl = "https://www.chatjs.dev/sponsors";
export const githubSponsorsUrl = "https://github.com/sponsors/FranciscoMoretti";

export const sponsorTiers = {
  supporter: { amount: 5, name: "Supporter" },
  featured: { amount: 100, name: "Featured sponsor" },
} as const;

export interface Sponsor {
  github: string;
  name: string;
  tier: keyof typeof sponsorTiers;
  website?: `https://${string}`;
}

// List active ChatJS sponsors with their permission. Update the sponsor
// credits in README.md and packages/cli/README.md when this list changes.
export const sponsors: readonly Sponsor[] = [];
