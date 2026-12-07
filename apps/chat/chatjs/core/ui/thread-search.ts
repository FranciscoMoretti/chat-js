type SearchTarget = Readonly<{ id: string; channel: string }>;

export interface ThreadSearchProps {
  readonly channels: readonly { readonly path: string }[];
  readonly selected?: string;
  readonly loadThreads: (
    query: Readonly<{ channel: string; text: string; before?: string }>,
    signal: AbortSignal
  ) => Promise<{
    readonly threads: readonly {
      readonly message: SearchTarget & { readonly text: string };
    }[];
    readonly older?: string | null;
  }>;
  readonly onClose: () => void;
  readonly onSelect: (message: SearchTarget) => void;
}
