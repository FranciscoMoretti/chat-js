import {
  githubSponsorsUrl,
  sponsors,
  sponsorTiers,
} from "@chatjs/brand/sponsors";
import type { Sponsor } from "@chatjs/brand/sponsors";
import { ArrowUpRight, Check } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";

import { Footer } from "@/components/footer";
import { Navbar } from "@/components/navbar";
import { siteLinks } from "@/lib/site-config";
import { buttonVariants } from "@/vendor/shadcn-create/styles/base-nova/ui/button";

import "../../components/carbon.css";
import "./sponsors.css";

export const metadata: Metadata = {
  alternates: { canonical: siteLinks.sponsors },
  description:
    "Support ChatJS development and infrastructure through GitHub Sponsors.",
  title: "Sponsor ChatJS",
};

const SponsorList = ({ entries }: { entries: readonly Sponsor[] }) => (
  <ul className="sponsors-list">
    {entries.map(({ github, name, website }) => (
      <li key={github}>
        <a href={`https://github.com/${github}`}>
          <Image
            alt=""
            height={36}
            src={`https://github.com/${github}.png?size=72`}
            unoptimized
            width={36}
          />
          {name}
        </a>
        {website !== undefined && (
          <a aria-label={`${name} website`} href={website}>
            <ArrowUpRight size={16} aria-hidden="true" />
          </a>
        )}
      </li>
    ))}
  </ul>
);

const SponsorsPage = () => {
  const { supporter, featured } = sponsorTiers;
  const featuredSponsors = sponsors.filter(({ tier }) => tier === "featured");
  const supporters = sponsors.filter(({ tier }) => tier === "supporter");

  return (
    <div className="carbon-page sponsors-page">
      <Navbar />
      <main className="carbon-wrap sponsors-main">
        <header className="sponsors-intro">
          <h1>Sponsor ChatJS</h1>
          <p>
            Help fund open-source development, documentation, and
            infrastructure.
          </p>
        </header>

        <div className="sponsors-tiers">
          <section className="sponsors-tier" aria-labelledby="supporter-tier">
            <h2 id="supporter-tier">{supporter.name}</h2>
            <p className="sponsors-price">
              <strong>${supporter.amount}</strong> / month
            </p>
            <ul>
              <li>
                <Check aria-hidden="true" size={16} /> Sponsor page listing
              </li>
              <li>
                <Check aria-hidden="true" size={16} /> GitHub and npm README
                credits
              </li>
              <li>
                <Check aria-hidden="true" size={16} /> Recognition from the next
                CLI release
              </li>
            </ul>
          </section>
          <section
            className="sponsors-tier sponsors-featured"
            aria-labelledby="featured-tier"
          >
            <h2 id="featured-tier">{featured.name}</h2>
            <p className="sponsors-price">
              <strong>${featured.amount}</strong> / month
            </p>
            <ul>
              <li>
                <Check aria-hidden="true" size={16} /> Prominent website and
                README placement
              </li>
              <li>
                <Check aria-hidden="true" size={16} /> Featured in the docs
                sidebar
              </li>
              <li>
                <Check aria-hidden="true" size={16} /> Featured from the next
                CLI release
              </li>
            </ul>
          </section>
        </div>

        <div className="sponsors-actions">
          <a
            className={buttonVariants({ size: "lg" })}
            href={githubSponsorsUrl}
          >
            Sponsor on GitHub{" "}
            <ArrowUpRight aria-hidden="true" data-icon="inline-end" />
          </a>
          <p>
            For a{" "}
            <a href={`${githubSponsorsUrl}?frequency=one-time`}>
              one-time sponsorship
            </a>
            , ${supporter.amount} covers one month as a supporter. Every $
            {featured.amount} covers one month as a featured sponsor. Public
            recognition is optional.
          </p>
        </div>

        {featuredSponsors.length > 0 && (
          <section className="sponsors-roster">
            <h2>Featured sponsors</h2>
            <SponsorList entries={featuredSponsors} />
          </section>
        )}
        {supporters.length > 0 && (
          <section className="sponsors-roster">
            <h2>Supporters</h2>
            <SponsorList entries={supporters} />
          </section>
        )}
      </main>
      <Footer />
    </div>
  );
};

export default SponsorsPage;
