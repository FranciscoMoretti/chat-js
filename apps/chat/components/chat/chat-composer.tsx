"use client";

import type {
  ComponentProps,
  JSX as ReactJSX,
  KeyboardEvent,
  RefObject,
} from "react";

import { MessageComposer } from "@/components/shared/message-composer";
import type { PromptForm } from "@/components/shared/prompt-form";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
} from "@/components/ui/input-group";
import { ArrowUpIcon, Loader2Icon, SquareIcon } from "@/components/app-icons";

import type { ChatStatus } from "ai";

import type { ReadonlyReactNode } from "@/lib/readonly-react-node";

const MAX_DRAFT_LENGTH = 16_000;

const defaultPrimitives = { InputGroup, InputGroupAddon, InputGroupButton };
type ComposerPrimitives = NonNullable<
  ComponentProps<typeof PromptForm>["primitives"]
> & {
  InputGroupButton: React.ComponentType<
    Omit<ComponentProps<"button">, "onClick"> & {
      onClick?: () => void;
      size: "icon-sm";
      variant: "outline" | "default";
    }
  >;
};

const ComposerAction = ({
  status,
  onStop,
  stopDisabled,
  canSend,
  primitives,
  sendIcon,
}: {
  readonly status: ChatStatus;
  readonly onStop?: () => void;
  readonly stopDisabled: boolean;
  readonly canSend: boolean;
  readonly primitives: ComposerPrimitives;
  readonly sendIcon?: ReadonlyReactNode;
}): React.JSX.Element => {
  const stopping =
    (status === "submitted" || status === "streaming") && Boolean(onStop);
  let icon = sendIcon ?? <ArrowUpIcon />;
  if (status === "submitted") {
    icon = <Loader2Icon className="animate-spin" />;
  } else if (stopping) {
    icon = <SquareIcon />;
  }
  return (
    <primitives.InputGroupButton
      aria-label={stopping ? "Stop" : "Send"}
      size="icon-sm"
      variant={stopping ? "outline" : "default"}
      type={stopping ? "button" : "submit"}
      disabled={stopping ? stopDisabled : !canSend}
      onClick={stopping ? onStop : undefined}
    >
      {icon}
    </primitives.InputGroupButton>
  );
};

const composerActionStatus = (
  status: ChatStatus,
  allowFollowUp: boolean | undefined,
  hasDraft: boolean
): ChatStatus =>
  status === "streaming" && allowFollowUp === true && hasDraft
    ? "ready"
    : status;

const canSubmitDraft = (
  status: ChatStatus,
  hasDraft: boolean,
  draftLength: number,
  maxLength: number,
  disabled: boolean,
  readOnly: boolean
): boolean =>
  !disabled &&
  !readOnly &&
  (status === "ready" || status === "error") &&
  hasDraft &&
  draftLength <= maxLength;

const isEditorReadOnly = (
  status: ChatStatus,
  readOnly: boolean,
  canStop: boolean,
  allowDraftWhileBusy: boolean
): boolean =>
  readOnly ||
  ((status === "submitted" || status === "streaming") &&
    !canStop &&
    !allowDraftWhileBusy);

/**
 * A controlled composer for runtimes that own their own submission lifecycle.
 *
 * @param {string} draft Current text controlled by the runtime.
 * @param {(draft: string) => void} onDraftChange Writes text changes back to the runtime.
 * @param {() => void} onSubmit Submits the current draft.
 * @param {boolean} disabled Disables submission.
 * @param {ChatStatus | undefined} status Runtime-owned status value.
 * @param {(() => void) | undefined} onStop Cancels the active submission.
 * @param {boolean | undefined} stopDisabled Runtime-owned stopDisabled value.
 * @param {boolean | undefined} autoFocus Focuses the input on mount.
 * @param {ReadonlyReactNode | undefined} tools Tool controls in the footer.
 * @param {ReadonlyReactNode | undefined} attachments Current attached files.
 * @param {boolean | undefined} hasAttachments Runtime-owned hasAttachments value.
 * @param {boolean | undefined} readOnly Runtime-owned readOnly value.
 * @param {boolean | undefined} allowDraftWhileBusy Allows typing during a submission without a Stop action.
 * @param {boolean | undefined} allowSendWhileStreaming Switches Stop to Send when the draft contains text or files.
 * @param {ComponentProps<"textarea">["onPaste"] | undefined} onPaste Runtime-owned onPaste value.
 * @returns {React.JSX.Element} The composed message interface.
 */
export const ChatComposer = ({
  draft,
  onDraftChange,
  onSubmit,
  disabled,
  status = "ready",
  onStop,
  stopDisabled = false,
  autoFocus = false,
  tools,
  attachments,
  hasAttachments = false,
  readOnly = false,
  allowDraftWhileBusy = false,
  allowSendWhileStreaming,
  onPaste,
  primitives = defaultPrimitives,
  sendIcon,
  label = "Message",
  placeholder,
  maxLength = MAX_DRAFT_LENGTH,
  fitToDraft = true,
  editorRef,
  editorAttributes,
  onEditorKeyDown,
  beforeEditor,
  message,
  renderActions,
  formSlot,
}: {
  readonly label?: string;
  readonly placeholder?: string;
  readonly maxLength?: number;
  readonly fitToDraft?: boolean;
  readonly editorRef?: RefObject<HTMLTextAreaElement | null>;
  readonly editorAttributes?: ComponentProps<
    typeof MessageComposer
  >["editorAttributes"];
  readonly onEditorKeyDown?: (
    event: KeyboardEvent<HTMLTextAreaElement>,
    submit: () => void
  ) => void;
  readonly beforeEditor?: ReadonlyReactNode;
  readonly message?: ReadonlyReactNode;
  readonly renderActions?: (canSubmit: boolean) => ReactJSX.Element;
  readonly formSlot?: string;
  readonly primitives?: ComposerPrimitives;
  readonly sendIcon?: ReadonlyReactNode;
  readonly attachments?: ReadonlyReactNode;
  readonly hasAttachments?: boolean;
  readonly readOnly?: boolean;
  readonly allowDraftWhileBusy?: boolean;
  readonly allowSendWhileStreaming?: boolean;
  readonly onPaste?: ComponentProps<"textarea">["onPaste"];
  readonly draft: string;
  readonly onDraftChange: (draft: string) => void;
  readonly onSubmit: () => void;
  readonly disabled: boolean;
  readonly status?: ChatStatus;
  readonly onStop?: () => void;
  readonly stopDisabled?: boolean;
  readonly autoFocus?: boolean;
  readonly tools?: ReadonlyReactNode;
}): ReactJSX.Element => {
  const hasDraft = Boolean(draft.trim()) || hasAttachments;
  const actionStatus = composerActionStatus(
    status,
    allowSendWhileStreaming,
    hasDraft
  );
  const editorReadOnly = isEditorReadOnly(
    status,
    readOnly,
    Boolean(onStop),
    allowDraftWhileBusy
  );
  const canSend = canSubmitDraft(
    actionStatus,
    hasDraft,
    draft.length,
    maxLength,
    disabled,
    editorReadOnly
  );
  return (
    <MessageComposer
      formSlot={formSlot}
      primitives={primitives}
      readOnly={editorReadOnly}
      draft={draft}
      onDraftChange={onDraftChange}
      onSubmit={onSubmit}
      canSend={canSend}
      label={label}
      placeholder={placeholder}
      maxLength={maxLength}
      autoFocus={autoFocus}
      fitToDraft={fitToDraft}
      editorRef={editorRef}
      editorAttributes={editorAttributes}
      onEditorKeyDown={onEditorKeyDown}
      onPaste={onPaste}
      attachments={attachments}
      tools={tools}
      beforeEditor={beforeEditor}
      message={message}
      actions={
        renderActions?.(canSend) ?? (
          <ComposerAction
            primitives={primitives}
            sendIcon={sendIcon}
            status={canSend ? actionStatus : status}
            onStop={onStop}
            stopDisabled={stopDisabled}
            canSend={canSend}
          />
        )
      }
    />
  );
};
