import type { ReactNode } from "react";
import {
  Field,
  FieldLabel,
  FieldTitle,
} from "@/vendor/shadcn-create/styles/base-nova/ui/field";

export const setupTileGrid = "create-choices grid gap-3";

export const SetupTile = ({
  title,
  caption,
  controlId,
  control,
  visual,
  action,
}: {
  readonly title: string;
  readonly caption?: string;
  readonly controlId: string;
  readonly control: ReactNode;
  readonly visual: ReactNode;
  readonly action?: ReactNode;
}) => (
  <div className="relative min-w-0">
    <FieldLabel
      htmlFor={controlId}
      className="create-choice h-full cursor-pointer"
    >
      <Field
        orientation="horizontal"
        className="relative h-full min-w-0 items-start gap-3"
      >
        {visual}
        <div className="min-w-0 flex-1 space-y-1">
          <FieldTitle className="text-sm leading-5 break-words">
            {title}
          </FieldTitle>
          {caption !== undefined && (
            <p className="text-muted-foreground text-[13px] leading-5 font-normal">
              {caption}
            </p>
          )}
        </div>
        <span className="create-choice-controls">{control}</span>
      </Field>
    </FieldLabel>
    {action}
  </div>
);
