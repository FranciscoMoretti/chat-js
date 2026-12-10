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
import { appInterfaces, interfaceLabels } from "../create-interfaces";
import type { AppInterface } from "../create-interfaces";

import { projectChannelIds } from "../../../../packages/registry/project-channels";
import { useInstallation } from "./installation-provider";
import { Checkbox } from "@/vendor/shadcn-create/styles/base-nova/ui/checkbox";

const channelLabels = {
  slack: "Slack",
  teams: "Microsoft Teams",
  whatsapp: "WhatsApp",
} as const;
const interfaceDetails = {
  chat: { icon: MessagesSquare, caption: "Agent chats and history" },
  none: { icon: Bot, caption: "Run an EVE worker without a web app" },
  board: { icon: Columns3, caption: "Channels, tasks, and threads" },
} as const;

export const InterfaceOptions = ({
  ui,
  setUi,
}: Readonly<{
  ui: AppInterface;
  setUi: (ui: AppInterface) => void;
}>) => {
  const { channels, setChannels } = useInstallation();
  return (
    <section className="bg-background flex flex-col gap-3 rounded-xl border p-4">
      <h2 id="app-interface-title" className="text-sm font-semibold">
        Primary UI
      </h2>
      <RadioGroup
        aria-labelledby="app-interface-title"
        aria-orientation="vertical"
        className="auto-rows-fr"
        value={ui}
        onValueChange={(next) => {
          const choice = appInterfaces.find((value) => value === next);
          if (choice !== undefined && choice !== ui) {
            setUi(choice);
          }
        }}
      >
        {appInterfaces.map((value) => {
          const { icon: Icon, caption } = interfaceDetails[value];
          const id = `app-ui-${value}`;
          return (
            <FieldLabel
              key={value}
              htmlFor={id}
              className="bg-card has-data-checked:border-foreground/60! has-data-checked:bg-accent/60! h-full min-w-0 cursor-pointer rounded-lg"
            >
              <Field
                orientation="horizontal"
                className="min-h-16 items-center gap-3"
              >
                <span
                  aria-hidden="true"
                  className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-md"
                >
                  <Icon className="size-4" />
                </span>
                <FieldContent className="min-w-0">
                  <FieldTitle>{interfaceLabels[value]}</FieldTitle>
                  <FieldDescription
                    id={`${id}-description`}
                    className="text-xs"
                  >
                    {caption}
                  </FieldDescription>
                </FieldContent>
                <RadioGroupItem
                  id={id}
                  value={value}
                  aria-label={interfaceLabels[value]}
                  aria-describedby={`${id}-description`}
                />
              </Field>
            </FieldLabel>
          );
        })}
      </RadioGroup>
      <fieldset className="flex flex-col gap-2 border-t pt-3">
        <legend className="float-left mb-2 text-sm font-semibold">
          Agent channels
        </legend>
        {projectChannelIds.map((id) => (
          <label key={id} className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={channels.includes(id)}
              onCheckedChange={(checked) => {
                setChannels(
                  checked
                    ? [...channels, id]
                    : channels.filter((channel) => channel !== id)
                );
              }}
            />
            {channelLabels[id]}
          </label>
        ))}
        {ui === "board" && (
          <p className="text-muted-foreground text-xs">
            Selecting Slack sends messages directly to EVE and turns off Board’s
            Slack sync.
          </p>
        )}
      </fieldset>
    </section>
  );
};
