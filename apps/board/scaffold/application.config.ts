type ApplicationConfig = {
  interfaces: { chat: boolean; board: boolean };
  boardBackend: "managed" | "postgres";
  dependencies: readonly ("database" | "board")[];
  workers: { chat?: string; factory?: string };
};

export const application: ApplicationConfig = {
  interfaces: { chat: false, board: true },
  boardBackend: "managed",
  dependencies: ["database", "board"],
  workers: { factory: "./integrations/factory" },
};
