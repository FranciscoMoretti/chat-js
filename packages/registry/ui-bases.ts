export const uiBases = ["base", "radix", "ui-sdk"] as const;

export type UiBase = (typeof uiBases)[number];

export const isUiBase = (value: unknown): value is UiBase =>
  uiBases.some((base) => base === value);
