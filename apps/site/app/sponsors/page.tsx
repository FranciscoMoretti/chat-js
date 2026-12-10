import {
  githubSponsorsUrl,
  pastSponsors,
  sponsorGroups,
  sponsors,
  sponsorTiers,
} from "@chatjs/brand/sponsors";
import type { SponsorProfile } from "@chatjs/brand/sponsors";
import { RiGithubFill } from "@remixicon/react";
import {
  ArrowUpRight,
  CircleDollarSign,
  ChevronRight,
  Globe,
  Heart,
  Star,
} from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";

import { CanopyShell } from "@/components/home/canopy-shell";
import { siteLinks } from "@/lib/site-config";
import { buttonVariants } from "@/vendor/shadcn-create/styles/base-nova/ui/button";

import "./sponsors.css";

export const metadata: Metadata = {
  alternates: { canonical: siteLinks.sponsors },
  description:
    "Support ChatJS development and infrastructure through GitHub Sponsors.",
  title: "Sponsor ChatJS",
};

const { supporter, featured } = sponsorTiers;

const options = [
  {
    ...supporter,
    id: "supporter",
    icon: Heart,
    benefits: [
      "Listing on the sponsors page",
      "Credit in the GitHub and npm READMEs",
      "Recognition from the next CLI release",
    ],
    href: `${githubSponsorsUrl}/sponsorships?tier_id=694124`,
    action: "Become a sponsor",
  },
  {
    ...featured,
    id: "featured",
    icon: Star,
    benefits: [
      "Featured on the site and in the READMEs",
      "Credit in the docs sidebar",
      "Featured from the next CLI release",
    ],
    href: `${githubSponsorsUrl}/sponsorships?tier_id=694125`,
    action: "Become a special sponsor",
  },
  {
    id: "one-time",
    name: "One-time sponsorship",
    amount: supporter.amount,
    icon: CircleDollarSign,
    benefits: [
      `$${supporter.amount} covers one month as a sponsor`,
      `Each $${featured.amount} covers one month as a special sponsor`,
    ],
    href: `${githubSponsorsUrl}?frequency=one-time`,
    action: "View one-time options",
  },
] as const;

const SponsorTile = ({
  action,
  amount,
  benefits,
  href,
  icon: Icon,
  id,
  name,
}: (typeof options)[number]) => (
  <section
    aria-labelledby={`sponsor-${id}`}
    className="sponsor-tile"
    data-tier={id}
  >
    <div className="sponsor-tile-heading">
      <Icon aria-hidden="true" size={20} strokeWidth={1.6} />
      <h2 id={`sponsor-${id}`}>{name}</h2>
    </div>
    <p className="sponsor-price">
      {id === "one-time" && <span>From </span>}
      <strong>${amount}</strong>
      {id !== "one-time" && <span> / month</span>}
    </p>
    <ul className="sponsor-benefits">
      {benefits.map((benefit) => (
        <li key={benefit}>{benefit}</li>
      ))}
    </ul>
    <a
      className={buttonVariants({
        variant: id === "featured" ? "default" : "outline",
      })}
      href={href}
    >
      {action} <ArrowUpRight aria-hidden="true" data-icon="inline-end" />
    </a>
  </section>
);

const SponsorAvatar = ({ github, size }: { github: string; size: number }) => (
  <Image
    height={size}
    width={size}
    src={`https://github.com/${github}.png?size=${size * 2}`}
    alt=""
    unoptimized
  />
);

const sponsorDollars = new Intl.NumberFormat("en-US", {
  currency: "USD",
  style: "currency",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const sponsorMonth = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const rateLabel = ({ amount, interval }: NonNullable<SponsorProfile["rate"]>) =>
  `${sponsorDollars.format(amount)} ${interval === "one-time" ? "one time" : "a month"}`;

const SponsorCard = ({
  sponsor: { github, lifetimeTotal, name, rate, since, website },
  isFeatured,
}: {
  sponsor: SponsorProfile;
  isFeatured: boolean;
}) => (
  <article className="sponsor-profile-card">
    {(since !== undefined || isFeatured) && (
      <div className="sponsor-profile-meta">
        {isFeatured ? (
          <Star aria-hidden="true" size={14} />
        ) : (
          <ChevronRight aria-hidden="true" size={14} />
        )}
        {isFeatured && <span>Special sponsor</span>}
        {since !== undefined && (
          <time dateTime={since}>
            Since {sponsorMonth.format(new Date(`${since}-01T00:00:00Z`))}
          </time>
        )}
      </div>
    )}
    <div className="sponsor-profile-body">
      <SponsorAvatar github={github} size={isFeatured ? 88 : 72} />
      <div className="sponsor-profile-details">
        <div>
          <h3>{name}</h3>
          {rate !== undefined && (
            <p>
              {rateLabel(rate)}
              {rate.billedYearly && <span> · billed yearly</span>}
            </p>
          )}
          {lifetimeTotal !== undefined && !isFeatured && (
            <p>Total {sponsorDollars.format(lifetimeTotal)}</p>
          )}
        </div>
        <div className="sponsor-profile-links">
          <a
            aria-label={`@${github} on GitHub`}
            href={`https://github.com/${github}`}
          >
            <RiGithubFill aria-hidden="true" size={14} />
            <span>@{github}</span>
          </a>
          {website !== undefined && (
            <a href={website}>
              <Globe aria-hidden="true" size={14} />
              <span>{new URL(website).hostname}</span>
            </a>
          )}
        </div>
      </div>
    </div>
    {isFeatured && lifetimeTotal !== undefined && (
      <div className="sponsor-profile-total">
        <span>Lifetime support</span>
        <span>{sponsorDollars.format(lifetimeTotal)}</span>
      </div>
    )}
  </article>
);

const SponsorRoster = ({
  entries,
  group,
  title,
}: {
  entries: readonly SponsorProfile[];
  group: string;
  title: string;
}) =>
  entries.length > 0 && (
    <section aria-label={title} className="sponsor-roster" data-group={group}>
      <h2>{title}</h2>
      <ul className="sponsor-list">
        {entries.map((sponsor) => (
          <li key={sponsor.github}>
            {group === "featured" || group === "supporter" ? (
              <SponsorCard
                isFeatured={group === "featured"}
                sponsor={sponsor}
              />
            ) : (
              <a
                className="sponsor-profile-row"
                href={`https://github.com/${sponsor.github}`}
              >
                <SponsorAvatar
                  github={sponsor.github}
                  size={group === "past" ? 36 : 28}
                />
                <div className="sponsor-profile-row-details">
                  <span className="sponsor-profile-row-name">
                    {sponsor.name}
                  </span>
                  {group === "past" && sponsor.lifetimeTotal !== undefined && (
                    <span>{sponsorDollars.format(sponsor.lifetimeTotal)}</span>
                  )}
                  {group === "backer" && sponsor.rate !== undefined && (
                    <span>{rateLabel(sponsor.rate)}</span>
                  )}
                </div>
                <ArrowUpRight aria-hidden="true" size={14} />
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );

const SponsorsPage = () => (
  <CanopyShell
    footer={
      <p>
        Payments run through{" "}
        <a className="whitespace-nowrap" href={githubSponsorsUrl}>
          GitHub Sponsors
        </a>
        . Public recognition is optional.
      </p>
    }
  >
    <div className="sponsors-content">
      <header className="canopy-intro">
        <h1>Sponsor ChatJS</h1>
        <p>
          Help fund open-source development, documentation, and infrastructure.
        </p>
      </header>

      <div className="sponsor-grid">
        {options.map((option) => (
          <SponsorTile key={option.id} {...option} />
        ))}
      </div>

      {Object.entries(sponsorGroups).map(([group, title]) => (
        <SponsorRoster
          entries={sponsors.filter(({ tier }) => tier === group)}
          group={group}
          key={group}
          title={title}
        />
      ))}
      <SponsorRoster
        entries={pastSponsors}
        group="past"
        title="Past sponsors"
      />
    </div>
  </CanopyShell>
);

export default SponsorsPage;
