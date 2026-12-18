import {
  createCatalog,
  registryChoices,
} from "../../../../packages/registry/create-catalog";
import { CapabilityRow } from "./capability-row";
import {
  RadioGroup,
  RadioGroupItem,
} from "@/vendor/shadcn-create/styles/base-nova/ui/radio-group";
import { useInstallation } from "./installation-provider";

const sandboxVisualIds: Readonly<Record<string, string>> = {
  vercel: "setup/vercel",
  "just-bash": "tool/bash",
};
export const SandboxConfiguration = () => {
  const { catalog, installation, update } = useInstallation();
  return (
    <RadioGroup
      aria-label="Sandbox"
      className="mt-5 grid gap-3 md:grid-cols-2"
      value={
        installation?.[createCatalog.sandboxProvider.target] ??
        createCatalog.sandboxProvider.defaultValue
      }
      onValueChange={(value) => {
        if (installation && typeof value === "string") {
          update({ ...installation, sandbox: value });
        }
      }}
    >
      {registryChoices(catalog, createCatalog.sandboxProvider.source).map(
        (item) => {
          const id = item.value;
          const controlId = `setup-sandbox-${id}`;
          return (
            <CapabilityRow
              key={id}
              title={item.label}
              description={item.hint}
              visualId={
                item.source === undefined
                  ? (sandboxVisualIds[id] ?? `sandbox/${id}`)
                  : "sandbox/default"
              }
              category="sandbox"
              source={item.source ?? "EVE"}
              docs={
                id === "default"
                  ? "https://eve.dev/docs/sandbox/default"
                  : undefined
              }
              details={
                id === "default" ? (
                  <div className="space-y-0.5 pt-2">
                    <p className="text-popover-foreground font-medium">
                      Self-hosted production
                    </p>
                    <p>
                      Run Docker during the build, or choose a sandbox provider.
                    </p>
                  </div>
                ) : undefined
              }
              controlId={controlId}
              checked={(installation?.sandbox ?? "default") === id}
              control={
                <RadioGroupItem
                  id={controlId}
                  value={id}
                  aria-label={item.label}
                  className="absolute! end-3 top-4 shrink-0"
                />
              }
            />
          );
        }
      )}
    </RadioGroup>
  );
};
