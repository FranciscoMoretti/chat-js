import { sponsors } from "@chatjs/brand/sponsors";

export const dynamic = "force-static";

export const GET = () =>
  Response.json({
    sponsors: sponsors.map(({ github, name, tier, website }) => ({
      github,
      name,
      tier,
      website,
    })),
  });
