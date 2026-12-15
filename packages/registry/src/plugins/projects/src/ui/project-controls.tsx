"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { JSX as ReactJSX } from "react";
import React, { useState } from "react";

import { ProjectConfig } from "@/chatjs/plugins/projects/ui/project-config";
import { ProjectDetailsDialog } from "@/chatjs/plugins/projects/ui/project-details-dialog";
import { ProjectInstructionsDialog } from "@/chatjs/plugins/projects/ui/project-instructions-dialog";
import { Button } from "@/components/ui/button";
import { useRenameProject } from "@/chatjs/plugins/projects/use-projects";
import type { Project } from "@/chatjs/plugins/projects/db/project-schema";
import {
  DEFAULT_PROJECT_COLOR,
  DEFAULT_PROJECT_ICON,
  PROJECT_COLORS,
  PROJECT_ICONS,
} from "@/chatjs/plugins/projects/project-icons";
import { useTRPC } from "@/trpc/react";

export const ProjectControls = ({
  initialProject,
}: {
  readonly initialProject: Project;
}): ReactJSX.Element => {
  const trpc = useTRPC();
  const cache = useQueryClient();
  const project = useQuery(
    trpc.project.getById.queryOptions(
      { id: initialProject.id },
      { initialData: initialProject }
    )
  );
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [instructions, setInstructions] = useState("");
  const [renameOpen, setRenameOpen] = useState(false);
  const refresh = async (): Promise<void> => {
    await cache.invalidateQueries({ queryKey: trpc.project.pathKey() });
  };
  const save = useMutation(
    trpc.project.setInstructions.mutationOptions({
      onSuccess: async () => {
        await refresh();
        setInstructionsOpen(false);
      },
    })
  );
  const rename = useRenameProject();
  const current = project.data;
  const icon =
    PROJECT_ICONS.find((value) => value === current.icon) ??
    DEFAULT_PROJECT_ICON;
  const color =
    PROJECT_COLORS.find((value) => value.name === current.iconColor)?.name ??
    DEFAULT_PROJECT_COLOR;
  return (
    <>
      {" "}
      {project.isError && (
        <div role="alert">
          <p>Could not refresh this project.</p>
          <Button
            onClick={() => {
              void project.refetch();
            }}
            variant="outline"
          >
            Retry project
          </Button>
        </div>
      )}
      <ProjectConfig
        instructions={current.instructions}
        onEditInstructions={() => {
          save.reset();
          setInstructions(current.instructions ?? "");
          setInstructionsOpen(true);
        }}
        onRenameProject={() => {
          rename.reset();
          setRenameOpen(true);
        }}
        projectColor={color}
        projectIcon={icon}
        projectName={current.name}
      />
      <ProjectInstructionsDialog
        error={
          save.error ? "Could not save instructions. Try again." : undefined
        }
        isPending={save.isPending}
        onOpenChange={setInstructionsOpen}
        onSave={() => {
          save.mutate({ id: current.id, instructions });
        }}
        onValueChange={setInstructions}
        open={instructionsOpen}
        projectName={current.name}
        value={instructions}
      />
      <ProjectDetailsDialog
        initialColor={color}
        initialIcon={icon}
        initialName={current.name}
        isLoading={rename.isPending}
        mode="edit"
        onOpenChange={setRenameOpen}
        onSubmit={async (value) => {
          await rename.mutateAsync({
            id: current.id,
            updates: {
              icon: value.icon,
              iconColor: value.color,
              name: value.name,
            },
          });
        }}
        open={renameOpen}
      />
    </>
  );
};
