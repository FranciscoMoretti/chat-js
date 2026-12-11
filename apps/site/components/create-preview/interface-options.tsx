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

const interfaceDetails = {
  chat: { icon: MessagesSquare, caption: "Agent chats and history" },
  none: { icon: Bot, caption: "Run an EVE worker without a web app" },
  board: { icon: Columns3, caption: "Channels, tasks, and threads" },
} as const;

type InterfacePickerProps = Readonly<{
  ui: AppInterface;
  setUi: (ui: AppInterface) => void;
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
                <FieldTitle>
                  {value === "none" ? "No web app" : interfaceLabels[value]}
                </FieldTitle>
                <FieldDescription id={`${id}-description`} className="text-xs">
                  {caption}
                </FieldDescription>
              </FieldContent>
              <RadioGroupItem
                id={id}
                value={value}
                aria-label={
                  value === "none" ? "No web app" : interfaceLabels[value]
                }
                aria-describedby={`${id}-description`}
              />
            </Field>
          </FieldLabel>
        );
      })}
    </RadioGroup>
  </>
);
