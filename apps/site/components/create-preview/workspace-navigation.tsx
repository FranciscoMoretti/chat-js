import { createContext, useContext } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import { SetupWarning } from "./installation-panel";
import { applications } from "../../../../packages/registry/applications";
import { useInstallation } from "./installation-provider";
import type { ConfigureSetup } from "./setup-guidance";

export const views = [
  "app",
  "appearance",
  "plugins",
  "agent",
  "channels",
  "setup",
] as const;
export type View = (typeof views)[number];
export const WorkspaceNavigation = createContext<{
  view: View;
  open: (next: View, destination?: string) => void;
  configure: ConfigureSetup;
  selectedOnly: boolean;
  setSelectedOnly: (selected: boolean) => void;
  remember: (view: View, destination: string) => void;
  destination?: string;
} | null>(null);

export const useWorkspaceNavigation = () => {
  const navigation = useContext(WorkspaceNavigation);
  if (!navigation) {
    throw new Error("Missing Create workspace");
  }
  return navigation;
};

export interface Step {
  title: string;
  handleClick: () => void;
}
export const WorkspaceFooter = ({
  previous,
  next,
}: {
  previous?: Step;
  next?: Step;
}) => {
  const { configure } = useWorkspaceNavigation();
  const { ui } = useInstallation();
  return (
    <footer className="create-footer">
      {applications[ui].web && <SetupWarning onConfigureSetup={configure} />}
      <nav aria-label="Configuration steps" className="create-steps">
        {previous && (
          <Button
            variant="outline"
            aria-label={`Previous, ${previous.title}`}
            onClick={previous.handleClick}
          >
            <span>
              <ArrowLeft /> Previous
            </span>
            <strong>{previous.title}</strong>
          </Button>
        )}
        {next ? (
          <Button
            variant="secondary"
            aria-label={`Next, ${next.title}`}
            onClick={next.handleClick}
          >
            <span>
              Next <ArrowRight />
            </span>
            <strong>{next.title}</strong>
          </Button>
        ) : (
          <Button
            variant="secondary"
            aria-label="Next, Get Code"
            onClick={() =>
              document
                .querySelector<HTMLButtonElement>("#create-get-code")
                ?.click()
            }
          >
            <span>
              Next <ArrowRight />
            </span>
            <strong>Get Code</strong>
          </Button>
        )}
      </nav>
    </footer>
  );
};
