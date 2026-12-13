import { Fragment, useRef, useState } from "react";
import { Menu } from "@base-ui/react/menu";
import { ChevronDown, Layers, Undo2 } from "lucide-react";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import { useInstallation } from "./installation-provider";

interface PresetOption {
  label: string;
  description: string;
  preview: () => string[];
  handleApply: () => void;
}

export const PresetActions = ({
  scope,
  options,
  template,
}: {
  scope: "agent" | "setup";
  options: readonly PresetOption[];
  template?: PresetOption;
}) => {
  const { presetUndo } = useInstallation();
  const undo = presetUndo?.scope === scope ? presetUndo : undefined;
  const trigger = useRef<HTMLButtonElement>(null);
  const [preview, setPreview] = useState<string>();
  const actions = template ? [...options, template] : options;
  const active = actions.find((option) => option.label === preview);
  const changes = active?.preview() ?? [];
  const name = scope === "agent" ? "Agent presets" : "Setup presets";
  return (
    <div className="flex shrink-0 items-center gap-1">
      <span className="sr-only" aria-live="polite">
        {undo && `${undo.label} applied`}
      </span>
      {undo && (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Undo"
          title={`Undo ${undo.label}`}
          onClick={() => {
            undo.restore();
            trigger.current?.focus({ preventScroll: true });
          }}
        >
          <Undo2 aria-hidden="true" />
        </Button>
      )}
      <Menu.Root
        modal={false}
        onItemHighlighted={(item) => {
          setPreview(item?.dataset.preset);
        }}
        onOpenChange={(open) => {
          if (!open) {
            setPreview(undefined);
          }
        }}
      >
        <Menu.Trigger
          ref={trigger}
          render={<Button variant="outline" size="sm" />}
          aria-label={name}
          title={name}
        >
          <Layers className="max-[420px]:hidden" aria-hidden="true" />
          Preset
          <ChevronDown className="text-muted-foreground" aria-hidden="true" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner align="end" sideOffset={6} className="z-50">
            <Menu.Popup
              aria-label={name}
              className="bg-popover text-popover-foreground ring-foreground/10 max-h-(--available-height) w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-lg p-1 shadow-md ring-1 outline-none"
            >
              <div className="text-muted-foreground px-2.5 py-1.5 text-xs">
                {name}
              </div>
              {actions.map((option) => (
                <Fragment key={option.label}>
                  {option === template && (
                    <Menu.Separator className="bg-border my-1 h-px" />
                  )}
                  <Menu.Item
                    data-preset={option.label}
                    aria-label={option.label}
                    label={option.label}
                    onClick={option.handleApply}
                    className="data-highlighted:bg-accent data-highlighted:text-accent-foreground grid cursor-pointer gap-0.5 rounded-md px-2.5 py-2 text-sm outline-none select-none"
                  >
                    <span className="font-medium">{option.label}</span>
                    <span className="text-muted-foreground text-xs leading-4">
                      {option.description}
                    </span>
                  </Menu.Item>
                </Fragment>
              ))}
              <div
                aria-live="polite"
                className="mt-1 border-t px-2.5 py-2 text-xs leading-5 empty:hidden"
              >
                {changes.map((change) => (
                  <div key={change}>{change}</div>
                ))}
              </div>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
  );
};
