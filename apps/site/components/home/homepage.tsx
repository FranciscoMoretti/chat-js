import { canopyBlocks, canopyBuildDefaults } from "./canopy-catalog";
import { CanopyHero } from "./canopy-hero";
import { CanopyShell } from "./canopy-shell";

export const Homepage = () => (
  <CanopyShell testId="homepage">
    <CanopyHero blocks={canopyBlocks} buildDefaults={canopyBuildDefaults} />
  </CanopyShell>
);
