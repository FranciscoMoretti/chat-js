import { cn } from "@/lib/utils";

export const BoardStatus = ({
  text,
  error,
}: {
  text: string;
  error?: Error | null;
}) => {
  const failed = error instanceof Error;
  return (
    <p
      role={failed ? "alert" : "status"}
      className={cn(
        "px-4 py-5 text-sm",
        failed ? "text-destructive" : "text-muted-foreground"
      )}
    >
      {error?.message ?? text}
    </p>
  );
};
