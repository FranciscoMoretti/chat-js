import type { ReactNode } from "react";

/** Shared edit presentation; the runtime owns branching and draft recovery. */
export const ChatMessageEditor = ({
  composer,
  error,
}: {
  readonly composer: ReactNode;
  readonly error?: string;
}) => (
  <div className="w-full">
    {composer}
    {error !== undefined && error !== "" && (
      <p className="text-destructive text-sm" role="alert">
        {error}
      </p>
    )}
  </div>
);
