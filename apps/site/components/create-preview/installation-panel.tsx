"use client";

import { applications } from "../../../../packages/registry/applications";
import { validBoardModel } from "../create-board-agent";
import { IntegrationChecklist } from "./integration-checklist";
import {
  databaseRequirement,
  boardModelIssue,
  boardRequirements,
  setupAction,
  setupActions,
} from "./setup-guidance";
import type { ConfigureSetup, SetupRequirementGroup } from "./setup-guidance";
import Link from "next/link";
import { useState } from "react";
import { ChevronRight, CircleAlert, ListChecks } from "lucide-react";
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
  authProviderEnv,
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

export const useInstallationIssues = () => {
  const { ui, installationIssues, boardModel } = useInstallation();
  return ui === "board" && !validBoardModel(boardModel)
    ? [boardModelIssue, ...installationIssues]
    : installationIssues;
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
    <IntegrationChecklist />
  </div>
);

export const InstallationChecklist = () => {
  const {
    resolution,
    ui,
    boardBackend,
    projectHosting,
    boardGateway,
    boardStorage,
    projectAuth,
  } = useInstallation();
  if (ui === "board") {
    return (
      <Checklist
        requirements={boardRequirements(
          boardBackend,
          projectHosting,
          boardGateway,
          projectAuth,
          boardStorage
        )}
      />
    );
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
  return (
    <Checklist
      requirements={[
        databaseRequirement("chat", projectHosting?.database),
        {
          title: "App secrets",
          variables: ["AUTH_SECRET", "EVE_GATEWAY_SECRET"],
        },
        {
          title: "Account sign-in",
          variables: projectAuth.flatMap(
            (provider) => authProviderEnv[provider]
          ),
        },
        ...(resolution?.selection.storage?.source === "fs"
          ? [
              {
                title: "Private disk",
                variables: ["CHATJS_FILES_DIR (optional)"],
              },
            ]
          : []),
        ...(requirements.length > 0 ? [{ variables: requirements }] : []),
      ]}
    />
  );
};

export const InstallationIssues = ({
  issues,
  onConfigureSetup,
}: {
  readonly issues: readonly string[];
  readonly onConfigureSetup: ConfigureSetup;
}) => (
  <ul className="space-y-3 text-xs" aria-label="Installation issues">
    {issues.map((issue) => {
      const action = setupAction(issue);
      return (
        <li key={issue}>
          <p className="text-muted-foreground break-words">{issue}</p>
          <Button
            variant="link"
            size="sm"
            className="h-auto px-0 py-1 text-xs pointer-coarse:min-h-10"
            onClick={() => {
              onConfigureSetup(action.destination);
            }}
          >
            {action.label}
          </Button>
        </li>
      );
    })}
  </ul>
);

export const SetupWarning = ({
  onConfigureSetup,
}: {
  readonly onConfigureSetup: ConfigureSetup;
}) => {
  const [open, setOpen] = useState(false);
  const issues = useInstallationIssues();
  if (issues.length === 0) {
    return null;
  }
  const count = setupActions(issues).length;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            className="min-h-10 w-full justify-start rounded-none px-4 text-xs"
          />
        }
      >
        <CircleAlert
          aria-hidden="true"
          className="text-amber-700 dark:text-amber-400"
        />
        Review setup · {count} {count === 1 ? "choice" : "choices"} needed
        <ChevronRight aria-hidden="true" className="ms-auto" />
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        className="max-h-[min(20rem,var(--available-height))] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto p-4"
      >
        <PopoverHeader>
          <PopoverTitle>Complete your setup</PopoverTitle>
        </PopoverHeader>
        <InstallationIssues
          issues={issues}
          onConfigureSetup={(destination) => {
            setOpen(false);
            onConfigureSetup(destination);
          }}
        />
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
  const host = applications[ui];
  const choice = resolution && composerPickerChoice(resolution.selection);
  const [filter, setFilter] = useState("");
  const query = filter.trim().toLowerCase();
  const groups = groupAppPlugins(catalog, ui)
    .filter(({ id }) => id !== "platforms")
    .map(({ id, title, items }) => {
      const matchGroup = title.toLowerCase().includes(query);
      return {
        id,
        title,
        items: matchGroup
          ? items
          : items.filter((item) => item.title.toLowerCase().includes(query)),
      };
    })
    .filter((group) => group.items.length > 0);
  return (
    <section
      aria-label="Configure your app"
      className="bg-card flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border"
    >
      <ScrollArea className="min-h-0 flex-1">
        <div className="create-plugins-header border-b px-4 py-4">
          <h2 className="text-sm font-medium">Features</h2>
          <p className="text-muted-foreground mt-1 text-xs leading-relaxed">
            Choose what people can do in your app.
          </p>
          <ChoiceSearch
            className="mt-3"
            type="search"
            placeholder="Find a feature"
            aria-label="Find a feature"
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value);
            }}
          />
        </div>
        <div className="space-y-5 p-4">
          {!filter && host.modelPicker && installation && choice && (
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
              No matching features.
            </output>
          )}
          {!host.modelPicker || (installation && choice) ? (
            groups.map(({ id, title, items }) => (
              <section key={id} aria-label={title}>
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
