import { Hint } from "@/components/hint";
import type { JSX as ReactJSX } from "react";

import { PanelLeft } from "@/components/app-icons";

import { useSidebar } from "@/components/ui/sidebar";

import { Button } from "./ui/button";

export const SidebarToggle = ({
  className,
  showTooltip,
}: {
  readonly className?: string;
  readonly showTooltip: boolean;
}): ReactJSX.Element => {
  const { toggleSidebar } = useSidebar();
  const button = (
    <Button
      aria-label="Toggle sidebar"
      className={className}
      onClick={toggleSidebar}
      size="icon"
      variant="ghost"
    >
      <PanelLeft size={16} />
    </Button>
  );

  return showTooltip ? (
    <Hint trigger={button} contentProps={{ align: "start" }}>
      Toggle Sidebar
    </Hint>
  ) : (
    button
  );
};
