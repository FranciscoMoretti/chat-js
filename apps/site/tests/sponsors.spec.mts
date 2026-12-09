import { githubSponsorsUrl } from "@chatjs/brand/sponsors";
import { expect, test } from "@uiverify/playwright";

test("sponsorship options are reachable from the homepage", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.goto("/");
  const sponsorLink = page
    .getByRole("contentinfo")
    .getByRole("link", { name: "sponsor ChatJS" });
  await expect(sponsorLink).toHaveAttribute("href", "/sponsors");
  await sponsorLink.click();
  await expect(
    page.getByRole("heading", { name: "Sponsor ChatJS", exact: true })
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "Supporter" })).toContainText(
    "$5 / month"
  );
  await expect(
    page.getByRole("region", { name: "Featured sponsor" })
  ).toContainText("$100 / month");
  await expect(
    page.getByRole("link", { name: "Sponsor on GitHub" })
  ).toHaveAttribute("href", githubSponsorsUrl);
  await expect(
    page.getByRole("link", { name: "one-time sponsorship" })
  ).toHaveAttribute("href", `${githubSponsorsUrl}?frequency=one-time`);
  await page.addStyleTag({
    content: "nextjs-portal { display: none !important; }",
  });
  await uiVerify.snapshot("sponsorship-options");

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390
  );
  await uiVerify.snapshot("sponsorship-options-mobile");
});
