export const sponsorshipUrl = "https://www.chatjs.dev/sponsors";
export const githubSponsorsUrl = "https://github.com/sponsors/FranciscoMoretti";

export const sponsorTiers = {
  supporter: { amount: 5, name: "Sponsor" },
  featured: { amount: 100, name: "Special sponsor" },
} as const;

export const sponsorGroups = {
  featured: "Special sponsors",
  supporter: "Active sponsors",
  backer: "Backers",
} as const;

export interface SponsorProfile {
  github: string;
  name: string;
  lifetimeTotal?: number;
  rate?: {
    amount: number;
    interval: "month" | "one-time";
    billedYearly?: true;
  };
  since?: `${number}-${number}`;
  website?: `https://${string}`;
}

export interface Sponsor extends SponsorProfile {
  tier: keyof typeof sponsorGroups;
}

// List active ChatJS sponsors with their permission. Run bun sponsors:sync to
// refresh the public credits in both READMEs when this list changes.
export const sponsors: readonly Sponsor[] = [
  {
    github: "haydenbleasel",
    name: "Hayden Bleasel",
    lifetimeTotal: 12.33,
    rate: { amount: 5, interval: "month", billedYearly: true },
    since: "2026-10",
    tier: "supporter",
    website: "https://haydenbleasel.com/",
  },
];

export const pastSponsors: readonly SponsorProfile[] = [
  { github: "rauchg", name: "Guillermo Rauch", lifetimeTotal: 1000 },
];
