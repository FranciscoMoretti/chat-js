"use client";

import {
  databaseRequirement,
  factorySetupIssues,
  factoryRequirements,
  setupAction,
  setupActions,
} from "./setup-guidance";
import type { ConfigureSetup, SetupRequirementGroup } from "./setup-guidance";
import Link from "next/link";
import { useState } from "react";
import { CircleCheck, CircleAlert, ListChecks, Settings2 } from "lucide-react";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import {
  Alert,
  AlertTitle,
  AlertDescription,
} from "@/vendor/shadcn-create/styles/base-nova/ui/alert";
import { FieldLabel } from "@/vendor/shadcn-create/styles/base-nova/ui/field";
import { ChoiceSearch } from "./choice-search";
import { ScrollArea } from "@/vendor/shadcn-create/styles/base-nova/ui/scroll-area";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverDescription,
} from "@/vendor/shadcn-create/styles/base-nova/ui/popover";
import { useInstallation } from "./installation-provider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/vendor/shadcn-create/styles/base-nova/ui/select";
import {
  composerPickerChoice,
  pickerOptions,
  withComposerPickerChoice,
} from "../../../../packages/registry/installation";
import { FeatureChoices } from "./installation-choices";
import { groupAppPlugins } from "../../../../packages/registry/create-groups";

export const InvalidInstallation = () => (
  <Alert variant="destructive">
    <AlertTitle>Invalid installation options</AlertTitle>
    <AlertDescription>
      <Link href="/create" className="underline">
        Start a new setup
      </Link>
    </AlertDescription>
  </Alert>
);

const useSetupRequirements = (): {
  issues: readonly string[];
  requirements: readonly SetupRequirementGroup[];
  capabilities: number;
} => {
  const {
    resolution,
    ui,
    factoryModel,
    boardBackend,
    boardHosting,
    factoryGateway,
    factoryStorage,
    boardAuth,
  } = useInstallation();
  if (ui === "board") {
    return {
      issues: factorySetupIssues(
        factoryModel,
        boardBackend,
        factoryStorage.issues
      ),
      requirements: factoryRequirements(
        boardBackend,
        boardHosting,
        factoryGateway,
        boardAuth,
        factoryStorage
      ),
      capabilities: 0,
    };
  }
  const requirements = [
    ...new Set(
      resolution?.items.flatMap(
        (item) =>
          item.definition?.envRequirements?.map((requirement) =>
            requirement.options.map((option) => option.join(" + ")).join(" or ")
          ) ?? []
      )
    ),
  ];
  return {
    issues: resolution?.issues ?? [],
    requirements: [
      databaseRequirement("chat"),
      ...(requirements.length > 0 ? [{ variables: requirements }] : []),
    ],
    capabilities: resolution?.selection.eve?.length ?? 0,
  };
};

const Checklist = ({
  requirements,
}: {
  readonly requirements: readonly SetupRequirementGroup[];
}) => (
  <div className="flex flex-col gap-3">
    <p className="text-muted-foreground text-xs">
      For local development, copy <code>.env.example</code> to{" "}
      <code>.env.local</code> and fill in the values for your setup.
    </p>
    {requirements.length > 0 ? (
      <div className="flex flex-col gap-3" aria-label="Environment and access">
        {requirements.map(({ title, note, variables }) => (
          <div key={title ?? "app-credentials"}>
            {title !== undefined && (
              <h3 className="text-xs font-medium">{title}</h3>
            )}
            {note !== undefined && (
              <p className="text-muted-foreground mt-1 text-xs leading-relaxed">
                {note}
              </p>
            )}
            {variables !== undefined && variables.length > 0 && (
              <ul className="text-muted-foreground mt-1 list-disc space-y-1 ps-4 text-xs break-words">
                {variables.map((name) => (
                  <li key={name}>
                    <code>{name}</code>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    ) : (
      <p className="text-muted-foreground text-xs">
        No additional credentials required.
      </p>
    )}
  </div>
);

export const InstallationChecklist = () => {
  const { requirements } = useSetupRequirements();
  return <Checklist requirements={requirements} />;
};

export const InstallationRequirements = ({
  onConfigureSetup,
  compact = false,
}: {
  readonly onConfigureSetup?: ConfigureSetup;
  readonly compact?: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const { issues, requirements, capabilities } = useSetupRequirements();
  const choices = setupActions(issues);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            className={
              compact
                ? "size-8 p-0"
                : "h-auto min-h-15 w-full justify-between py-2 text-start whitespace-normal"
            }
          />
        }
        aria-label="Setup requirements"
      >
        <span className="flex min-w-0 items-center gap-2">
          {issues.length ? <CircleAlert /> : <CircleCheck />}
          <span className={compact ? "sr-only" : "min-w-0"}>
            {issues.length
              ? `Review setup · ${choices.length} ${choices.length === 1 ? "choice" : "choices"} needed`
              : "Ready to install"}
          </span>
        </span>
        {!compact && <Settings2 data-icon="inline-end" />}
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        className="w-80 max-w-[calc(100vw-2rem)]"
      >
        <PopoverHeader>
          <PopoverTitle>Setup requirements</PopoverTitle>
          <PopoverDescription>
            Selections are saved in your link and install command.
          </PopoverDescription>
        </PopoverHeader>
        <ScrollArea className="max-h-72 overflow-y-auto">
          <div className="flex flex-col gap-4">
            {capabilities > 0 && (
              <p className="text-sm">
                {capabilities} native EVE capabilities selected. Complete
                provider setup after installation; live access is not verified
                here.
              </p>
            )}
            {issues.length > 0 && (
              <Alert variant="destructive">
                <AlertTitle>Complete your setup</AlertTitle>
                <AlertDescription>
                  <ul
                    aria-label="Installation issues"
                    className="list-disc pl-4"
                  >
                    {issues.map((issue) => (
                      <li key={issue}>
                        <p>{issue}</p>
                        {onConfigureSetup && (
                          <Button
                            variant="link"
                            size="sm"
                            className="h-auto p-0 text-xs"
                            onClick={() => {
                              setOpen(false);
                              onConfigureSetup(setupAction(issue).destination);
                            }}
                          >
                            {setupAction(issue).label}
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">After installation</p>
              <Checklist requirements={requirements} />
            </div>
          </div>
        </ScrollArea>
        {onConfigureSetup && (
          <Button
            onClick={() => {
              setOpen(false);
              onConfigureSetup();
            }}
          >
            Open Setup
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
};

export const InstallationPanel = ({
  onConfigureSetup,
}: {
  readonly onConfigureSetup: ConfigureSetup;
}) => {
  const { catalog, installation, resolution, ui, update } = useInstallation();
  const board = ui === "board";
  const choice = resolution && composerPickerChoice(resolution.selection);
  const [filter, setFilter] = useState("");
  const groups = groupAppPlugins(catalog, ui)
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        item.title.toLowerCase().includes(filter.trim().toLowerCase())
      ),
    }))
    .filter((group) => group.items.length);
  return (
    <section
      aria-label="Configure your app"
      className="bg-card flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border"
    >
      <ScrollArea className="min-h-0 flex-1">
        <div className="create-plugins-header border-b px-4 py-4">
          <h2 className="text-sm font-medium">Plugins</h2>
          <p className="text-muted-foreground mt-1 text-xs leading-relaxed">
            Choose what people can do in your app.
          </p>
          {!board && (
            <ChoiceSearch
              className="mt-3"
              type="search"
              placeholder="Find a plugin"
              aria-label="Find a plugin"
              value={filter}
              onChange={(event) => {
                setFilter(event.target.value);
              }}
            />
          )}
        </div>
        <div className="space-y-5 p-4">
          {!filter && !board && installation && choice && (
            <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 py-2">
              <FieldLabel
                htmlFor="composer-picker"
                className="items-center text-xs font-normal"
              >
                <ListChecks
                  aria-hidden="true"
                  className="text-muted-foreground size-4 shrink-0"
                />
                Model selection
              </FieldLabel>
              <Select<ReturnType<typeof composerPickerChoice>>
                items={pickerOptions}
                value={choice}
                onValueChange={(value) => {
                  if (value !== null) {
                    update(withComposerPickerChoice(installation, value));
                  }
                }}
              >
                <SelectTrigger
                  id="composer-picker"
                  size="sm"
                  className="ms-auto text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent
                  align="end"
                  alignItemWithTrigger={false}
                  className="w-64 max-w-(--available-width) p-1"
                >
                  {pickerOptions.map(({ value, label, description }) => (
                    <SelectItem
                      key={value}
                      value={value}
                      label={label}
                      aria-label={label}
                      aria-describedby={`composer-picker-${value}-description`}
                      className="py-2"
                    >
                      <span className="flex flex-col gap-0.5 whitespace-normal">
                        <span>{label}</span>
                        <span
                          id={`composer-picker-${value}-description`}
                          className="text-muted-foreground text-xs"
                        >
                          {description}
                        </span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {filter && !groups.length && (
            <output className="text-muted-foreground text-sm">
              No matching plugins.
            </output>
          )}
          {board || (installation && choice) ? (
            groups.map(({ title, items }) => (
              <section key={title} aria-label={title}>
                <h3 className="text-muted-foreground mb-2 text-xs font-medium">
                  {title}
                </h3>
                <FeatureChoices
                  descriptions
                  items={items}
                  onConfigureSetup={onConfigureSetup}
                />
              </section>
            ))
          ) : (
            <InvalidInstallation />
          )}
        </div>
      </ScrollArea>
    </section>
  );
};
