"use client";

import { Bot, Columns3, MessagesSquare } from "lucide-react";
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
import { applicationIds } from "../../../../packages/registry/applications";
import type { ApplicationId } from "../../../../packages/registry/applications";
import { groupAppPlugins } from "../../../../packages/registry/create-groups";
import { FeatureChoices } from "./installation-choices";
import { useInstallation } from "./installation-provider";
import { interfaceLabel } from "../create-interfaces";

const interfaceDetails: Partial<
  Record<ApplicationId, { icon: typeof MessagesSquare; caption: string }>
> = {
  chat: { icon: MessagesSquare, caption: "Agent chats and history" },
  none: { icon: Bot, caption: "Run an EVE worker without a web app" },
  board: { icon: Columns3, caption: "Channels, tasks, and threads" },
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
        const { icon: Icon, caption } = interfaceDetails[value] ?? {
          icon: Bot,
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
                className="text-muted-foreground flex size-5 shrink-0 items-center justify-center"
              >
                <Icon className="size-4" />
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
  const { ui, catalog, installation } = useInstallation();
  const platforms = groupAppPlugins(catalog, ui).find(
    (group) => group.id === "platforms"
  );
  if (!installation || !platforms) {
    return null;
  }
  return (
    <section aria-label={platforms.title} className="border-t p-4 text-sm">
      <h2 className="font-semibold">{platforms.title}</h2>
      <p className="text-muted-foreground mt-1 text-xs">Web is included.</p>
      <FeatureChoices items={platforms.items} descriptions />
    </section>
  );
};
