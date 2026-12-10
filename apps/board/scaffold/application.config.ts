type ApplicationConfig = {
  interfaces: { chat: boolean; board: boolean };
  slackDelivery: "board" | "eve";
  boardBackend: "managed" | "postgres";
  boardHosting?: "vercel" | "self-hosted";
  dependencies: readonly ("database" | "board")[];
};

export const application: ApplicationConfig = {
  interfaces: { chat: false, board: true },
  slackDelivery: "board",
  boardBackend: "managed",
  boardHosting: "vercel",
  dependencies: ["database", "board"],
};
