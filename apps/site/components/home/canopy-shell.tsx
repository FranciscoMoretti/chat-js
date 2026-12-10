import { sponsors } from "@chatjs/brand/sponsors";
import { RiGithubFill } from "@remixicon/react";
import { Equal, Plus, X } from "lucide-react";
import Link from "next/link";
import { DemoLink } from "@/components/demo-link";
import { ModeSwitcher } from "@/vendor/shadcn-create/components/mode-switcher";
import { Brand } from "@/components/brand";
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from "@/components/create-preview/ui/base/avatar";
import { docsNavigationHref, siteLinks } from "@/lib/site-config";
import { buttonVariants } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import type { ReactNode } from "react";

import "../carbon.css";
import "./home.css";

const footerSponsors = [
  ...sponsors.filter(({ tier }) => tier === "featured"),
  ...sponsors.filter(({ tier }) => tier === "supporter"),
];
const maxVisibleSponsors = 3;

const HomeSponsorLink = () => (
  <Link className="canopy-footer-sponsor-link" href="/sponsors">
    <span>{footerSponsors.length > 0 ? "Sponsored by" : "Sponsor ChatJS"}</span>
    {footerSponsors.length > 0 && (
      <AvatarGroup aria-hidden="true" className="canopy-sponsor-avatars">
        {footerSponsors.slice(0, maxVisibleSponsors).map(({ github, name }) => (
          <Avatar key={github} size="sm">
            <AvatarImage
              alt=""
              src={`https://github.com/${github}.png?size=48`}
            />
            <AvatarFallback>{name.slice(0, 1).toUpperCase()}</AvatarFallback>
          </Avatar>
        ))}
        {footerSponsors.length > maxVisibleSponsors && (
          <AvatarGroupCount>
            +{footerSponsors.length - maxVisibleSponsors}
          </AvatarGroupCount>
        )}
      </AvatarGroup>
    )}
  </Link>
);

const HomeLinks = () => (
  <>
    <a href={docsNavigationHref}>Docs</a>
    <Link href="/create">Create</Link>
    <DemoLink />
  </>
);

const HomeHeader = () => (
  <header className="canopy-header">
    <div className="canopy-bar">
      <Brand />
      <nav aria-label="Main">
        <div className="canopy-nav-links">
          <HomeLinks />
        </div>
        <button
          type="button"
          className={buttonVariants({
            variant: "ghost",
            className: "canopy-menu-toggle",
          })}
          popoverTarget="canopy-mobile-menu"
        >
          <Equal aria-hidden="true" absoluteStrokeWidth className="size-5" />
          <X aria-hidden="true" className="size-5" />
          Menu
        </button>
        <div
          id="canopy-mobile-menu"
          className="canopy-mobile-menu"
          popover="auto"
        >
          <HomeLinks />
          <ModeSwitcher showLabel />
        </div>
        <a
          href={siteLinks.github}
          aria-label="ChatJS on GitHub"
          className={buttonVariants({
            variant: "ghost",
            size: "icon",
            className: "canopy-repo",
          })}
        >
          <RiGithubFill aria-hidden="true" className="size-5" />
        </a>
        <ModeSwitcher className="canopy-theme-toggle" />
        <Link
          href="/create"
          className={buttonVariants({ className: "canopy-new" })}
        >
          New <Plus data-icon="inline-end" aria-hidden="true" />
        </Link>
      </nav>
    </div>
  </header>
);

export const CanopyShell = ({
  children,
  footer,
  testId,
}: {
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  readonly testId?: string;
}) => (
  <div className="carbon-page canopy-page" data-testid={testId}>
    <a className="canopy-skip" href="#main">
      Skip to content
    </a>
    <HomeHeader />
    <main id="main" tabIndex={-1}>
      {children}
    </main>
    <footer className="canopy-footer">
      {footer ?? (
        <div className="canopy-footer-credit">
          <span className="canopy-footer-credit-links">
            <span>
              Built by <a href="https://x.com/franmoretti_">Francisco</a>
            </span>
            <span aria-hidden="true">·</span>
            <a href={siteLinks.github}>GitHub</a>
          </span>
          <span aria-hidden="true">·</span>
          <HomeSponsorLink />
        </div>
      )}
    </footer>
  </div>
);
