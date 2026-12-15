"use client";
import { Badge } from "@/components/ui/badge";
import { ConnectorIcon, getUrlWithoutParams } from "./connector-identity";
import React from "react";

export const ConnectorHeader = ({
  name,
  url,
  type,
  isCustom,
  statusText,
}: {
  readonly name: string;
  readonly url: string;
  readonly type: string;
  readonly isCustom: boolean;
  readonly statusText?: string;
}): React.JSX.Element => (
  <div className="flex min-w-0 flex-1 items-center gap-3 overflow-hidden">
    <div className="bg-muted flex size-10 shrink-0 items-center justify-center rounded-lg">
      <ConnectorIcon type={type} url={url} />
    </div>

    <div className="min-w-0 flex-1 overflow-hidden">
      <div className="flex items-center gap-2 overflow-hidden">
        <span className="truncate text-sm font-medium">{name}</span>
        {isCustom ? (
          <Badge className="h-5 shrink-0 px-2 text-[10px]" variant="secondary">
            CUSTOM
          </Badge>
        ) : (
          <Badge className="h-5 shrink-0 px-2 text-[10px]" variant="outline">
            Built-in
          </Badge>
        )}
      </div>
      <p className="text-muted-foreground mt-0.5 truncate text-xs">
        {getUrlWithoutParams(url)}
      </p>
      {typeof statusText === "string" && statusText !== "" ? (
        <p className="text-muted-foreground mt-0.5 text-[11px]">{statusText}</p>
      ) : null}
    </div>
  </div>
);
