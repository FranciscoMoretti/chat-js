import { CapabilityVisual } from "./capability-visual";
import { registryAccent } from "./registry-sources";
import { Badge } from "@/vendor/shadcn-create/styles/base-nova/ui/badge";
import { ArrowUpRight, Database, Info } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverDescription,
} from "@/vendor/shadcn-create/styles/base-nova/ui/popover";
import { Checkbox } from "@/vendor/shadcn-create/styles/base-nova/ui/checkbox";

export const CapabilityRow = ({
  title,
  badge,
  badges,
  registryUrl,
  visualId,
  category,
  description,
  source,
  requiresChatJS,
  controlId,
  controlLabel = title,
  checked,
  disabled,
  onCheckedChange,
  control,
  docs,
  reason,
  details,
  testId,
}: {
  readonly title: string;
  readonly badge?: string;
  readonly badges?: readonly string[];
  readonly registryUrl?: string;
  readonly visualId: string;
  readonly category?: string;
  readonly description: string;
  readonly source: string;
  readonly requiresChatJS?: boolean;
  readonly controlId: string;
  readonly controlLabel?: string;
  readonly checked: boolean;
  readonly disabled?: boolean;
  readonly control?: ReactNode;
  readonly onCheckedChange?: (checked: boolean) => void;
  readonly docs?: string;
  readonly reason?: string;
  readonly details?: ReactNode;
  readonly testId?: string;
}) => (
  <article
    data-testid={testId}
    data-selected={checked}
    data-disabled={disabled}
    className="create-choice has-[:focus-visible]:outline-ring relative flex min-h-20 min-w-0 rounded-md border has-[:focus-visible]:outline-2"
  >
    <label
      htmlFor={controlId}
      className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-md p-4 [-webkit-tap-highlight-color:transparent] has-[:disabled]:cursor-default"
    >
      <CapabilityVisual id={visualId} category={category} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm leading-5 font-medium">
          <span className="min-w-0 break-words">{title}</span>
          {badges?.map((label) => (
            <Badge
              key={label}
              variant="secondary"
              className="text-muted-foreground h-4 rounded-sm px-1.5 text-[10px] font-normal"
            >
              {label}
            </Badge>
          ))}
          {(badge !== undefined || registryUrl !== undefined) && (
            <span
              title={
                registryUrl === undefined
                  ? undefined
                  : `External registry: ${source}`
              }
              data-registry-accent={
                registryUrl === undefined
                  ? undefined
                  : registryAccent(registryUrl)
              }
              className="registry-source-badge bg-muted text-muted-foreground inline-flex max-w-full items-center gap-1 rounded px-1.5 py-0.5 text-[10px] leading-4 font-medium"
            >
              {registryUrl !== undefined && (
                <Database aria-hidden="true" className="size-2.5 shrink-0" />
              )}
              <span className="truncate">
                {registryUrl === undefined ? badge : source}
              </span>
            </span>
          )}
        </span>
        <span className="text-muted-foreground mt-1 line-clamp-2 text-[13px] leading-5">
          {description}
        </span>
        {reason !== undefined && (
          <span className="text-muted-foreground mt-1 block text-xs leading-5">
            {reason}
          </span>
        )}
      </span>
      <span className="create-choice-controls">
        {control ?? (
          <Checkbox
            id={controlId}
            nativeButton
            render={<button aria-label={controlLabel} type="button" />}
            checked={checked}
            disabled={disabled}
            onCheckedChange={onCheckedChange}
          />
        )}
      </span>
    </label>
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground absolute end-2.5 bottom-1.5 size-7"
          />
        }
        aria-label={`About ${title}`}
      >
        <Info className="size-3.5" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="max-h-[min(80dvh,var(--available-height))] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain p-4 motion-reduce:animate-none!"
      >
        <PopoverHeader>
          <PopoverTitle>{title}</PopoverTitle>
          <PopoverDescription>{description}</PopoverDescription>
        </PopoverHeader>
        <div className="text-muted-foreground space-y-1 text-xs">
          <p aria-label={`Source: ${source}`}>Source: {source}</p>
          {requiresChatJS === true && <p>Requires ChatJS</p>}
          {reason !== undefined && <p>{reason}</p>}
          {details}
        </div>
        {docs !== undefined && (
          <a
            href={docs}
            target="_blank"
            rel="noreferrer"
            aria-label={`${title} documentation`}
            className="focus-visible:outline-ring inline-flex items-center gap-1 text-xs underline underline-offset-4 focus-visible:outline-2"
          >
            Documentation
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </a>
        )}
      </PopoverContent>
    </Popover>
  </article>
);
