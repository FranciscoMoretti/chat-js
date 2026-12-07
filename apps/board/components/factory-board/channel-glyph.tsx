import { cn } from "@/lib/utils";

export const ChannelGlyph = ({ className }: { className?: string }) => (
  <span
    aria-hidden="true"
    className={cn(
      "inline-grid size-4 shrink-0 place-items-center text-base leading-none",
      className
    )}
  >
    #
  </span>
);
