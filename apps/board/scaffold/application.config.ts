type ApplicationConfig = {
  interfaces: { chat: boolean; board: boolean };
  boardBackend: "managed" | "postgres";
  boardHosting?: "vercel" | "self-hosted";
  dependencies: readonly ("database" | "board")[];
};

export const application: ApplicationConfig = {
  interfaces: { chat: false, board: true },
  boardBackend: "managed",
  boardHosting: "vercel",
  dependencies: ["database", "board"],
};
