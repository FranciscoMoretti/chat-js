import { AbstractThread, Thread } from "#thread-source/index";
import type { ThreadInit, ThreadState } from "#thread-source/index";

import { MemoryThreadState } from "#thread-source/thread-state";
import type { ReadonlyMessageValue } from "#thread-source/message-utils";
import type { UIMessage } from "ai";
import type { UseChatHelpers } from "@ai-sdk/react";
import type { UseThreadHelpers } from "#thread-source/react";
import { useThread } from "#thread-source/react";

declare function checkType(value: unknown): void;

declare const messageId: string;

export const useCompatibilityCheck = (): UseThreadHelpers => {
  const thread = useThread();
  const chatCompatible: Omit<
    UseChatHelpers<UIMessage>,
    "addToolResult"
  > = thread;

  checkType(chatCompatible.messages);
  void chatCompatible.sendMessage({ text: "hello" });
  chatCompatible.setMessages(
    <TMessages extends readonly ReadonlyMessageValue<UIMessage>[]>(
      messages: TMessages
    ): TMessages => messages
  );

  thread.tree.setCursor(messageId);
  thread.tree.setCursor(null);
  thread.tree.getPath(messageId);
  thread.tree.getChildren(null);
  thread.tree.getSiblings(messageId);
  void thread.tree.stopAll();
  checkType(thread.tree.activeRuns);
  checkType(thread.tree.runs);
  checkType(thread.tree.status);
  thread.tree.setActiveRun(messageId);
  thread.tree.getRunForMessage(messageId);
  thread.tree.getSnapshot();
  void thread.tree.startRun({ from: messageId, message: { text: "branch" } });

  return thread;
};

class StateBackedThread extends AbstractThread {
  public constructor(threadState: Readonly<ThreadState>) {
    super({ state: threadState });
  }
}

export const useExternalThreadCheck = (): {
  defaultThread: UseThreadHelpers;
  stateBackedThread: UseThreadHelpers;
} => {
  const thread = new Thread();
  const defaultThread = useThread({ thread });
  const state = new MemoryThreadState();

  const stateBackedThread = useThread({
    thread: new StateBackedThread(state),
  });
  return { defaultThread, stateBackedThread };
};

export const useInvalidOwnershipChecks = (): void => {
  const state = new MemoryThreadState();
  // @ts-expect-error Thread uses its own memory-backed state.
  checkType(new Thread({ state }));
  // @ts-expect-error useThread accepts a thread, not a chat projection.
  useThread({ chat: new Thread() });
};

// The SDK constructs canonical messages; arbitrary subtype fields and narrowed
// identifiers/roles/part tuples cannot be promised by the threaded engine.
type LabeledMessage = UIMessage<{ label: string }>;
type ExtendedMessage = LabeledMessage & {
  tenant: string;
  id: `tenant-${string}`;
  role: "user";
  parts: [{ type: "text"; text: string }];
};

export const useCanonicalMetadataCheck = (): void => {
  const labeled = new Thread<LabeledMessage>();
  const helpers = useThread({ thread: labeled });
  const [message] = helpers.messages;
  const label: string | undefined = message?.metadata?.label;
  checkType(label);
};

export const useUnsupportedShapeChecks = (): void => {
  const [message] = new Thread<ExtendedMessage>().getSnapshot().messages;
  // @ts-expect-error The SDK does not construct arbitrary required extensions.
  checkType(message.tenant);
  // @ts-expect-error Generated IDs retain the SDK string contract.
  const narrowedId: `tenant-${string}` = message.id;
  // @ts-expect-error The SDK can also construct assistant messages.
  const narrowedRole: "user" = message.role;
  // @ts-expect-error Streaming messages do not guarantee a fixed text tuple.
  const fixedParts: [{ type: "text"; text: string }] = message.parts;
  checkType(narrowedId);
  checkType(narrowedRole);
  checkType(fixedParts);
};

export const useNormalizedHookCheck = (): void => {
  const helpers = useThread({ thread: new Thread<ExtendedMessage>() });
  const [message] = helpers.messages;
  // @ts-expect-error Hooks must not reintroduce the unsupported extension.
  checkType(message?.tenant);
};

declare const labeledInitialMessages: LabeledMessage[];
export const useInitialMessageInferenceCheck = (): void => {
  const inferred = new Thread({ messages: labeledInitialMessages });
  const [message] = inferred.getSnapshot().messages;
  const label: string | undefined = message?.metadata?.label;
  checkType(label);
};

type RichMessage = UIMessage<
  { label: string },
  { progress: { percent: number } },
  { search: { input: { query: string }; output: { results: string[] } } }
>;
export const useCanonicalDataCheck = (): void => {
  const [message] = new Thread<RichMessage>().getSnapshot().messages;
  for (const part of message.parts) {
    if (part.type === "data-progress") {
      const percent: number = part.data.percent;
      checkType(percent);
    }
  }
};
export const useCanonicalToolsCheck = (): void => {
  const [message] = new Thread<RichMessage>().getSnapshot().messages;
  for (const part of message.parts) {
    if (part.type === "tool-search" && part.state === "output-available") {
      const results: string[] = part.output.results;
      const query: string = part.input.query;
      checkType(results);
      checkType(query);
    }
  }
};

const TYPE_PARAMETER_INDEX = 0;

declare const constructorFinishEvent: Parameters<
  NonNullable<ThreadInit<ExtendedMessage>["onFinish"]>
>[typeof TYPE_PARAMETER_INDEX];
export const useCanonicalConstructorCallbackCheck = (): void => {
  // @ts-expect-error Constructor callbacks also receive canonical SDK messages.
  checkType(constructorFinishEvent.message.tenant);
};
