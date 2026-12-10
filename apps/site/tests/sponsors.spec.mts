import {
  githubSponsorsUrl,
  pastSponsors,
  sponsors,
} from "@chatjs/brand/sponsors";
import { expect, test } from "@uiverify/playwright";

test("sponsorship options are reachable from the homepage", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.route(
    /^https:\/\/github\.com\/[^/]+\.png\?size=48$/u,
    async (route) => {
      await route.abort();
    }
  );
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  const sponsorCount = sponsors.filter(({ tier }) => tier !== "backer").length;
  const sponsorLink = footer.getByRole("link", {
    name: sponsorCount > 0 ? "Sponsored by" : "Sponsor ChatJS",
    exact: true,
  });
  await expect(sponsorLink).toHaveAttribute("href", "/sponsors");
  await expect(sponsorLink.locator('[data-slot="avatar"]')).toHaveCount(
    Math.min(sponsorCount, 3)
  );
  await expect(
    sponsorLink.locator('[data-slot="avatar-group-count"]')
  ).toHaveText(sponsorCount > 3 ? [`+${sponsorCount - 3}`] : []);
  await page.addStyleTag({
    content: "nextjs-portal { display: none !important; }",
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await uiVerify.snapshot("homepage-sponsor-footer");
  await sponsorLink.click();
  await expect(
    page.getByRole("heading", { name: "Sponsor ChatJS", exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "New", exact: true })
  ).toHaveAttribute("href", "/create");
  await expect(
    page.getByRole("region", { name: "Sponsor", exact: true })
  ).toContainText("$5 / month");
  await expect(
    page.getByRole("region", { name: "Special sponsor", exact: true })
  ).toContainText("$100 / month");
  await expect(
    page.getByRole("link", { name: "Become a sponsor", exact: true })
  ).toHaveAttribute("href", `${githubSponsorsUrl}/sponsorships?tier_id=694124`);
  await expect(
    page.getByRole("link", { name: "Become a special sponsor", exact: true })
  ).toHaveAttribute("href", `${githubSponsorsUrl}/sponsorships?tier_id=694125`);
  await expect(
    page.getByRole("link", { name: "View one-time options" })
  ).toHaveAttribute("href", `${githubSponsorsUrl}?frequency=one-time`);
  const pastRoster = page.getByRole("region", {
    name: "Past sponsors",
    exact: true,
  });
  await expect(pastRoster.locator(".sponsor-profile-row-name")).toHaveText(
    pastSponsors.map(({ name }) => name)
  );
  const activeRoster = page.getByRole("region", {
    name: "Active sponsors",
    exact: true,
  });
  await expect(activeRoster.getByRole("heading", { level: 3 })).toHaveText(
    sponsors.filter(({ tier }) => tier === "supporter").map(({ name }) => name)
  );
  await expect(
    activeRoster.getByRole("link", { name: "@haydenbleasel on GitHub" })
  ).toHaveAttribute("href", "https://github.com/haydenbleasel");
  await expect(
    activeRoster.getByRole("link", { name: "haydenbleasel.com" })
  ).toHaveAttribute("href", "https://haydenbleasel.com/");
  await page.addStyleTag({
    content: "nextjs-portal { display: none !important; }",
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await uiVerify.snapshot("sponsorship-options");

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390
  );
  await uiVerify.snapshot("sponsorship-options-mobile");
});
