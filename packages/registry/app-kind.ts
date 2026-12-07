export const appKinds = ["chat", "board"] as const;

export type AppKind = (typeof appKinds)[number];
