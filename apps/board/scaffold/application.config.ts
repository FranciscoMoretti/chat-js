type ApplicationConfig = {
  interfaces: { chat: boolean; board: boolean };
  boardBackend: "managed" | "postgres";
  workers: { chat?: string; factory?: string };
};

export const application: ApplicationConfig = {
  interfaces: { chat: false, board: true },
  boardBackend: "managed",
  workers: { factory: "./integrations/factory" },
};
