"use client";

import { boardMark, chatMark } from "@chatjs/brand/identity";
import { Bot } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldTitle,
} from "@/vendor/shadcn-create/styles/base-nova/ui/field";
import {
  RadioGroup,
  RadioGroupItem,
} from "@/vendor/shadcn-create/styles/base-nova/ui/radio-group";
import {
  applicationIds,
  applications,
  supportsDesktop,
} from "../../../../packages/registry/applications";
import type { ApplicationId } from "../../../../packages/registry/applications";
import { createCatalog } from "../../../../packages/registry/create-catalog";
import { Checkbox } from "@/vendor/shadcn-create/styles/base-nova/ui/checkbox";
import { SetupProviderMark } from "./setup-provider-mark";
import { SetupTile } from "./setup-tile";
import { useInstallation } from "./installation-provider";
import { interfaceLabel } from "../create-interfaces";

const interfaceDetails: Partial<
  Record<ApplicationId, { path?: string; caption: string }>
> = {
  chat: { path: chatMark.path, caption: "Agent chats and history" },
  none: { caption: "Run an EVE worker without a web app" },
  board: { path: boardMark.path, caption: "Channels, tasks, and threads" },
};

type InterfacePickerProps = Readonly<{
  ui: ApplicationId;
  setUi: (ui: ApplicationId) => void;
}>;

export const InterfacePicker = ({ ui, setUi }: InterfacePickerProps) => (
  <>
    <h2 id="app-interface-title" className="text-sm font-semibold">
      Web interface
    </h2>
    <RadioGroup
      aria-labelledby="app-interface-title"
      aria-orientation="vertical"
      className="auto-rows-fr"
      value={ui}
      onValueChange={(next) => {
        const choice = applicationIds.find((value) => value === next);
        if (choice !== undefined && choice !== ui) {
          setUi(choice);
        }
      }}
    >
      {applicationIds.map((value) => {
        const { path, caption } = interfaceDetails[value] ?? {
          caption: "Web app with an EVE worker",
        };
        const id = `app-ui-${value}`;
        return (
          <FieldLabel
            key={value}
            htmlFor={id}
            className="create-choice h-full min-w-0 cursor-pointer"
          >
            <Field
              orientation="horizontal"
              className="min-h-16 items-start gap-3"
            >
              <span
                aria-hidden="true"
                className="flex size-5 shrink-0 items-center justify-center"
              >
                {path === undefined ? (
                  <Bot className="text-muted-foreground size-4" />
                ) : (
                  <BrandMark className="size-4.5" path={path} />
                )}
              </span>
              <FieldContent className="min-w-0">
                <FieldTitle>
                  {value === "none" ? "No web app" : interfaceLabel(value)}
                </FieldTitle>
                <FieldDescription id={`${id}-description`} className="text-xs">
                  {caption}
                </FieldDescription>
              </FieldContent>
              <span className="create-choice-controls">
                <RadioGroupItem
                  id={id}
                  value={value}
                  aria-label={
                    value === "none" ? "No web app" : interfaceLabel(value)
                  }
                  aria-describedby={`${id}-description`}
                />
              </span>
            </Field>
          </FieldLabel>
        );
      })}
    </RadioGroup>
  </>
);

export const Platforms = () => {
  const { ui, installation, update } = useInstallation();
  if (!installation || !supportsDesktop(applications[ui])) {
    return null;
  }
  const { label } = createCatalog.electron;
  return (
    <section aria-label="Platforms" className="border-t p-4 text-sm">
      <h2 className="font-semibold">Platforms</h2>
      <p className="text-muted-foreground mt-1 mb-3 text-xs">
        Web is included.
      </p>
      <SetupTile
        title={label}
        controlId="electron-target"
        caption="Open your app in a desktop window and sign in through your browser."
        visual={<SetupProviderMark icon="setup/electron" />}
        control={
          <Checkbox
            id="electron-target"
            aria-label={label}
            checked={installation.targets?.includes("electron") ?? false}
            onCheckedChange={(enabled) => {
              update({
                ...installation,
                targets: enabled ? ["electron"] : undefined,
              });
            }}
          />
        }
      />
    </section>
  );
};
