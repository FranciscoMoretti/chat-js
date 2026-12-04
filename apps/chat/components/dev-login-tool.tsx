import { LogIn } from "@/components/app-icons";
import React from "react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const DevLoginTool = (): React.JSX.Element | null => {
  if (process.env.NODE_ENV !== "development") {
    return null;
  }

  return (
    // oxlint-disable-next-line next/no-html-link-for-pages -- /api/dev-login sets the auth cookie and redirects via a full document GET; this is an API endpoint, not a client page transition.
    <a
      className={cn(
        buttonVariants({ size: "sm" }),
        "group fixed bottom-5 left-16 z-50 h-9 rounded-full border border-white/10 bg-black/80 px-2.5 text-xs text-zinc-300 shadow-lg shadow-black/30 backdrop-blur-md hover:border-white/15 hover:bg-zinc-900 hover:text-white"
      )}
      href="/api/dev-login"
    >
      <span aria-hidden="true" className="relative flex size-1.5">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-50 motion-reduce:animate-none" />
        <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" />
      </span>
      <LogIn className="size-3.5 text-zinc-500 transition-colors group-hover:text-zinc-300" />
      <span>Dev login</span>
    </a>
  );
};
