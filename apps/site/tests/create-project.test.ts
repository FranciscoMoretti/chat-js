import { expect, test } from "bun:test";
import {
  encodeAppPreset,
  decodeAppPreset,
} from "../../../packages/registry/app-preset";
import { resolveInfrastructure } from "../../../packages/registry/infrastructure";
import {
  readProjectDraft,
  resolveCreateProject,
} from "../components/create-project";
import { startingInstallation } from "../components/create-model";
import {
  setupPresetChanges,
  setupPresets,
} from "../components/create-setup-presets";

test("standalone workflows and channels survive a web edit without exporting web settings", () => {
  const agent = decodeAppPreset(
    encodeAppPreset({
      app: { kind: "none" },
      channels: ["whatsapp"],
      plugins: [],
      tools: [],
      hosting: {
        target: "self-hosted",
        workflows: "postgres",
        database: "neon",
      },
    })
  );
  const { installation, retained } = readProjectDraft(agent, "chat", {});
  if (!installation || !retained) {
    throw new Error("Missing draft");
  }
  const edited = { ...installation, auth: ["google" as const] };
  const chat = resolveCreateProject(edited, "chat", retained).selection;
  expect(chat.hosting?.workflows).toBeUndefined();
  expect(chat.storage?.source).toBe("fs");
  const restored = resolveCreateProject(edited, "none", retained).selection;
  expect(decodeAppPreset(encodeAppPreset(restored))).toEqual(agent);
  expect(resolveInfrastructure(restored).redis).toBe(true);
});

test("Board-only choices stay out of Chat and return with the same search and hosting policy", () => {
  const board = decodeAppPreset(
    encodeAppPreset({
      app: { kind: "board", backend: "postgres" },
      plugins: [],
      tools: [],
      gateway: "vercel",
      eve: [
        "integration/board-slack",
        "integration/board-github",
        "integration/board-repository",
        "extension/agent-browser",
      ],
    })
  );
  const { installation, retained } = readProjectDraft(board, "chat", {});
  if (!installation || !retained) {
    throw new Error("Missing draft");
  }
  expect(installation.eve).toEqual(["extension/agent-browser"]);
  const restored = resolveCreateProject(
    installation,
    "board",
    retained
  ).selection;
  expect(restored.plugins).toEqual([]);
  expect(restored.app).toEqual(board.app);
  expect(restored.eve).toContain("integration/board-repository");
  expect(restored.eve).toContain("integration/board-slack");
  const direct = resolveCreateProject(
    { ...installation, channels: ["slack"] },
    "board",
    retained
  ).selection;
  expect(direct.channels).toEqual(["slack"]);
  expect(direct.eve).not.toContain("integration/board-slack");
});

for (const ui of ["chat", "board", "none"] as const) {
  for (const preset of setupPresets) {
    test(`${ui} resolves and round trips ${preset.label}`, () => {
      const { selection, changes } = setupPresetChanges(
        startingInstallation,
        ui,
        preset
      );
      const active = resolveCreateProject(selection, ui, changes).selection;
      const plan = resolveInfrastructure(
        decodeAppPreset(encodeAppPreset(active))
      );
      expect(plan.issues).toEqual([]);
      expect(plan.target).toBe(preset.target);
      expect(plan.app.kind).toBe(ui);
      const web = preset.target === "vercel" ? "vercel" : "postgres";
      expect(plan.workflows).toBe(
        ui === "none" ? (preset.workflows ?? "vercel") : web
      );
    });
  }
}
