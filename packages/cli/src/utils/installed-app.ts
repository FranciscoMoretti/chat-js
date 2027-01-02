import { optionalFile } from "./installation-files";
import path from "node:path";
import { hostingTargets } from "../../../registry/infrastructure";
import { z } from "zod";
import {
  appSelectionSchema,
  webApplicationIds,
} from "../../../registry/applications";

// The recipe is a reproducible installation snapshot. Project commands only
// need the application's declarative identity, even before a recipe exists.
const manifest = z.object({
  chatjs: z
    .object({ app: z.string(), hosting: z.enum(hostingTargets).optional() })
    .catchall(z.unknown())
    .optional(),
});

export const projectIdentity = async (cwd: string) => {
  const file = path.join(cwd, "package.json");
  const source = await optionalFile(file);
  if (!source) {
    return null;
  }
  const parsed = manifest.safeParse(JSON.parse(source.toString("utf-8")));
  if (!parsed.success) {
    throw new Error(`Expected chatjs.app to be an application ID in ${file}.`);
  }
  const { chatjs } = parsed.data;
  if (!chatjs) {
    return null;
  }
  const { app, hosting, ...settings } = chatjs;
  if ("modelIds" in settings) {
    throw new Error(
      `Move chatjs.modelIds from ${file} to lib/model-policy.ts.`
    );
  }
  const selection = appSelectionSchema.safeParse({ ...settings, kind: app });
  if (!selection.success) {
    throw new Error(
      `Invalid chatjs application settings in ${file}: ${selection.error.message}`
    );
  }
  return { app: selection.data, hosting: hosting && { target: hosting } };
};

export const installedProject = async (cwd: string) => {
  const project = await projectIdentity(cwd);
  if (!project) {
    throw new Error(
      `Missing chatjs.app in ${path.join(cwd, "package.json")}. Set it to the application used to create this project.`
    );
  }
  return project;
};

export const installedApp = async (cwd: string) => {
  const { app } = await installedProject(cwd);
  return app;
};

export const installedWebApp = async (cwd: string) => {
  const { kind: id } = await installedApp(cwd);
  return webApplicationIds.find((app) => app === id);
};
