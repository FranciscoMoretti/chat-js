import { RadioGroup } from "@/vendor/shadcn-create/styles/base-nova/ui/radio-group";
import {
  factoryBoardBackendChoices,
  factoryBoardBackends,
} from "../create-interfaces";
import { useInstallation } from "./installation-provider";
import { ProviderTile } from "./provider-choices";
import { setupTileGrid } from "./setup-tile";

export const BoardInfrastructure = () => {
  const { boardBackend, setBoardBackend, hostingTarget } = useInstallation();
  const selected = factoryBoardBackendChoices[boardBackend];
  return (
    <div>
      <RadioGroup
        aria-label="Board backend"
        value={boardBackend}
        className={setupTileGrid}
        onValueChange={(value) => {
          const choice = factoryBoardBackends.find((id) => id === value);
          if (choice) {
            setBoardBackend(choice);
          }
        }}
      >
        {factoryBoardBackends.map((value) => {
          const { label, caption, icon } = factoryBoardBackendChoices[value];
          return (
            <ProviderTile
              key={value}
              id={`board-backend-${value}`}
              disabled={hostingTarget === "self-hosted" && value === "managed"}
              value={value}
              title={label}
              caption={caption}
              icon={icon}
            />
          );
        })}
      </RadioGroup>
      <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
        {hostingTarget === "self-hosted"
          ? "Postgres stores Board data and pending schedules."
          : selected.description}
      </p>
    </div>
  );
};
