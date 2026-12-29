import type { ReactNode } from "react";
import {
  creationRetryMessage,
  messageNotSent,
} from "@/lib/conversations/create-conversation";
import { cn } from "@/lib/utils";
import { CircleAlert } from "@/components/app-icons";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export const EveChatError = ({
  children,
  message,
  title = "Chat error",
}: {
  readonly children?: ReactNode;
  readonly message: string;
  readonly title?: string;
}): ReactNode => (
  <Alert
    className="has-[>svg]:grid-cols-[auto_minmax(0,1fr)]"
    variant="destructive"
  >
    <CircleAlert className="size-4" aria-hidden="true" />
    <AlertTitle>{title}</AlertTitle>
    <AlertDescription className="wrap-anywhere">{message}</AlertDescription>
    {children !== undefined && (
      <div className="col-start-2 mt-2">{children}</div>
    )}
  </Alert>
);

// A retry button already tells the user what to do. Keep specific guidance
// (e.g. signing in or adding credits) visible alongside it.
export const MessageFailure = ({
  message,
}: {
  readonly message: string;
}): ReactNode => (
  <span
    role="alert"
    className="inline-flex items-center gap-2 text-sm"
    title={message}
  >
    <CircleAlert
      aria-hidden="true"
      className="text-destructive size-4 shrink-0"
    />
    <span
      className={cn(
        (message === messageNotSent || message === creationRetryMessage()) &&
          "sr-only"
      )}
    >
      {message}
    </span>
  </span>
);
