import { defineConfig } from "@playwright/test";
import chat from "./playwright.chat.config";
import visual from "./playwright.visual.config";

export default defineConfig({
  ...chat,
  projects: [...(chat.projects ?? []), ...(visual.projects ?? [])],
});
