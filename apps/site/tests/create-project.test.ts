import { selectApplication } from "../../../packages/registry/project-configuration";
import { expect, test } from "bun:test";
import {
  encodeAppPreset,
  decodeAppPreset,
} from "../../../packages/registry/app-preset";
import { resolveInfrastructure } from "../../../packages/registry/infrastructure";
import { applicationSwitchIssue } from "../components/create-project";
import { startingInstallation } from "../components/create-model";
import {
  applySetupPreset,
  setupPresets,
} from "../../../packages/registry/setup-presets";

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
  const { selection: installation, inactive: retained } = selectApplication(
    agent,
    "chat",
    {}
  );
  const edited = { ...installation, auth: ["google" as const] };
  const chat = selectApplication(edited, "chat", retained).selection;
  expect(chat.hosting?.workflows).toBeUndefined();
  expect(chat.storage?.source).toBe("fs");
  const restored = selectApplication(edited, "none", retained).selection;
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
  const { selection: installation, inactive: retained } = selectApplication(
    board,
    "chat",
    {}
  );
  expect(installation.eve).toEqual(["extension/agent-browser"]);
  const restored = selectApplication(installation, "board", retained).selection;
  expect(restored.plugins).toEqual([]);
  expect(restored.app).toEqual(board.app);
  expect(restored.eve).toContain("integration/board-repository");
  expect(restored.eve).toContain("integration/board-slack");
  const direct = selectApplication(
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
      const active = applySetupPreset(
        selectApplication(startingInstallation, ui).selection,
        preset
      );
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

test("switching applications checks the model and approval policy without mutating the draft", () => {
  const draft = {
    ...startingInstallation,
    agent: {
      ...startingInstallation.agent,
      approval: "always" as const,
      defaultTools: true,
      reasoning: "provider-default" as const,
    },
  };
  expect(applicationSwitchIssue("board", "chat", "bad model", draft)).toContain(
    "valid Board model"
  );
  expect(applicationSwitchIssue("chat", "board", "", draft)).toContain(
    "approval"
  );
  expect(
    applicationSwitchIssue("chat", "none", "", startingInstallation)
  ).toBeUndefined();
  expect(draft.agent.approval).toBe("always");
});
