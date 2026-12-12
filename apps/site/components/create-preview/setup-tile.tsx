import type { ReactNode } from "react";
import {
  Field,
  FieldLabel,
  FieldTitle,
} from "@/vendor/shadcn-create/styles/base-nova/ui/field";

export const setupTileGrid = "create-choices grid gap-3";
export const setupTileControl =
  "absolute! end-4 top-4 size-4! max-w-4! min-w-4!";

export const SetupTile = ({
  title,
  caption,
  controlId,
  control,
  visual,
  action,
}: {
  readonly title: string;
  readonly caption: string;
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
        {control}
        <span className="create-symbol">{visual}</span>
        <div className="min-w-0 space-y-1">
          <FieldTitle className="text-sm leading-5 break-words">
            {title}
          </FieldTitle>
          <p className="text-muted-foreground text-[13px] leading-5 font-normal">
            {caption}
          </p>
        </div>
      </Field>
    </FieldLabel>
    {action}
  </div>
);
