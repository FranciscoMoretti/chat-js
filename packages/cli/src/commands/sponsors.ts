import { Command } from "commander";
import { z } from "zod";

const sponsorPage = "https://www.chatjs.dev/sponsors";
const sponsorResponse = z.object({
  sponsors: z.array(
    z.object({
      github: z.string(),
      name: z.string(),
      tier: z.enum(["featured", "supporter", "backer"]),
    })
  ),
});

export const sponsors = new Command("sponsors")
  .description("Show the people and companies sponsoring ChatJS")
  .action(async () => {
    try {
      const response = await fetch(new URL("/api/sponsors", sponsorPage), {
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok) {
        throw new Error(`Sponsor list returned HTTP ${response.status}`);
      }
      const { sponsors: entries } = sponsorResponse.parse(
        await response.json()
      );

      for (const [tier, heading] of [
        ["featured", "Special sponsors"],
        ["supporter", "Active sponsors"],
        ["backer", "Backers"],
      ] as const) {
        const group = entries.filter((sponsor) => sponsor.tier === tier);
        if (group.length > 0) {
          console.log(heading);
          for (const { name, github } of group) {
            console.log(
              `  ${name} · https://github.com/${encodeURIComponent(github)}`
            );
          }
          console.log();
        }
      }
    } catch {
      console.error("The ChatJS sponsor list is temporarily unavailable.");
      process.exitCode = 1;
    }

    console.log(`Sponsor ChatJS: ${sponsorPage}`);
  });
