type ApplicationConfig = {
  interfaces: { chat: boolean; board: boolean };
  boardBackend: "managed" | "postgres";
  dependencies: readonly ("database" | "board")[];
};

export const application: ApplicationConfig = {
  interfaces: { chat: false, board: true },
  boardBackend: "managed",
  dependencies: ["database", "board"],
};
