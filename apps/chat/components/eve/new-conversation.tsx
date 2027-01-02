"use client";

import React, { useSyncExternalStore } from "react";
import { useMounted } from "@/hooks/use-mounted";
import { Spinner } from "@/components/ui/spinner";
import { notFound } from "next/navigation";
import {
  addressedOperation,
  creationPath,
} from "@/lib/conversations/creation-storage";
import { NewChatContext } from "./eve-logical-context";
import { EveComposer } from "./eve-composer";
import { NewConversationView } from "./new-conversation-view";
import { useNewConversation } from "./use-new-conversation";

// Back and Forward change the address before the destination page mounts.
// Retire the previous retry action as soon as its URL stops matching.
const subscribeToTraversal = (notify: () => void): (() => void) => {
  globalThis.addEventListener("popstate", notify);
  return () => {
    globalThis.removeEventListener("popstate", notify);
  };
};

export const NewConversation = (
  props: Parameters<typeof useNewConversation>[0]
): React.JSX.Element => {
  const { activeOperationId, composer, contextual, submission, retained } =
    useNewConversation(props);
  const addressed = useSyncExternalStore(
    subscribeToTraversal,
    () =>
      activeOperationId === undefined ||
      contextual ||
      globalThis.location.pathname ===
        creationPath(props.ownerId, activeOperationId),
    () => true
  );
  if (!addressed) {
    return <Spinner aria-label="Loading conversation" />;
  }

  return (
    <NewConversationView
      inlineRecovery={!props.resume || retained}
      contextual={contextual}
      submission={submission}
      composer={
        <EveComposer
          {...composer}
          onSubmit={() => {
            // The submission owns its pending state. Waiting inside a React
            // transition would also hold up an unrelated New Chat navigation.
            void submission.submit();
          }}
        />
      }
    />
  );
};

// A send may still be in transit, so the database has no row yet.
export const LocalCreation = ({
  ownerId,
  chatId,
}: {
  readonly ownerId: string;
  readonly chatId: string;
}): React.JSX.Element => {
  const mounted = useMounted();
  const operationId = React.useMemo(
    () =>
      mounted
        ? addressedOperation(sessionStorage, ownerId, `/chat/${chatId}`)
        : null,
    [mounted, ownerId, chatId]
  );
  if (operationId === null) {
    return <Spinner aria-label="Loading conversation" />;
  }
  if (operationId === undefined) {
    notFound();
  }
  return (
    <NewConversation
      key={operationId}
      ownerId={ownerId}
      resume={{ operationId, firstMessage: "" }}
    />
  );
};

export const HomeConversation = ({
  ownerId,
}: {
  readonly ownerId: string;
}): React.JSX.Element => {
  const navigation = React.useContext(NewChatContext);
  return (
    <NewConversation
      key={`${ownerId}:${navigation.revision}`}
      ownerId={ownerId}
    />
  );
};
