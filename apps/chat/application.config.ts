export const application = {
  dependencies: ["database"] as const,
  workers: { chat: "." },
};
