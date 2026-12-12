import { Cpu, Database, Minus, Monitor, PlugZap, Route } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import styles from "./capability-visual.module.css";
import { CapabilityVisual } from "./capability-visual";

import type {
  CreateIcon,
  CreateSymbol,
} from "../../../../packages/registry/create-icons";

const symbols = {
  cpu: Cpu,
  database: Database,
  minus: Minus,
  monitor: Monitor,
  plug: PlugZap,
  route: Route,
} satisfies Record<CreateSymbol, LucideIcon>;

const isSymbol = (icon: CreateIcon): icon is CreateSymbol =>
  Object.hasOwn(symbols, icon);

export const SetupProviderMark = ({
  icon = "monitor",
}: {
  readonly icon?: CreateIcon;
}) => {
  const Symbol = isSymbol(icon) ? symbols[icon] : undefined;
  return Symbol === undefined ? (
    <CapabilityVisual id={icon} />
  ) : (
    <span
      aria-hidden="true"
      className={styles.visual}
      data-capability-visual="symbol"
    >
      <Symbol strokeWidth={1.75} />
    </span>
  );
};
