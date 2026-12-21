"use client";

import type {
  ComponentProps,
  JSX as ReactJSX,
  KeyboardEvent,
  RefObject,
} from "react";

import { PromptForm } from "./prompt-form";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { ArrowUpIcon, Loader2Icon, SquareIcon } from "@/components/app-icons";

import type { ChatStatus } from "ai";

import { useAutoFocus } from "@/hooks/use-auto-focus";
import { useMounted } from "@/hooks/use-mounted";

import React, { useCallback, useLayoutEffect } from "react";
import type { ReadonlyReactNode } from "@/lib/readonly-react-node";

import { useIsMobile } from "@/hooks/use-mobile";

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

const useComposerEditor = ({
  autoFocus,
  draft,
  fitToDraft,
  editorRef,
}: {
  readonly autoFocus: boolean;
  readonly draft: string;
  readonly fitToDraft: boolean;
  readonly editorRef?: RefObject<HTMLTextAreaElement | null>;
}) => {
  const inputRef = useAutoFocus(autoFocus);
  const setEditor = useCallback(
    (element: HTMLTextAreaElement | null) => {
      inputRef.current = element;
      if (editorRef) {
        editorRef.current = element;
      }
    },
    [editorRef, inputRef]
  );
  useLayoutEffect((): (() => void) | undefined => {
    const input = inputRef.current;
    if (
      !fitToDraft ||
      !input ||
      !draft ||
      CSS.supports("field-sizing", "content")
    ) {
      return undefined;
    }

    // Clearing the explicit height lets shorter or newly unwrapped drafts shrink.
    const fitDraft = (): void => {
      input.style.height = "";
      input.style.height = `${input.scrollHeight}px`;
    };
    fitDraft();
    let width = input.offsetWidth;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (input.offsetWidth !== width) {
        width = input.offsetWidth;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(fitDraft);
      }
    });
    observer.observe(input);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      input.style.height = "";
    };
  }, [draft, fitToDraft, inputRef]);
  return setEditor;
};

type EditorAttributes = Pick<
  ComponentProps<"textarea">,
  "className" | "dir" | "rows" | "spellCheck" | "maxLength"
> & { readonly "data-composer"?: string };

const ComposerEditor = ({
  label,
  draft,
  onDraftChange,
  onEditorKeyDown,
  onPaste,
  editorAttributes,
  editorReadOnly,
  placeholder,
  setEditor,
  submit,
}: {
  readonly label: string;
  readonly draft: string;
  readonly onDraftChange: (draft: string) => void;
  readonly onEditorKeyDown?: (
    event: KeyboardEvent<HTMLTextAreaElement>,
    submit: () => void
  ) => void;
  readonly onPaste?: ComponentProps<"textarea">["onPaste"];
  readonly editorAttributes?: EditorAttributes;
  readonly editorReadOnly: boolean;
  readonly placeholder?: string;
  readonly setEditor: (node: HTMLTextAreaElement | null) => void;
  readonly submit: () => void;
}): ReactJSX.Element => {
  const isMobile = useIsMobile();
  const mounted = useMounted();
  return (
    <InputGroupTextarea
      aria-label={label}
      className="max-h-[max(35svh,5rem)] min-h-[60px] flex-none [scrollbar-width:thin] overflow-y-auto px-2.5 pt-2.5 pb-[5px] leading-normal [tab-size:1] placeholder:text-base placeholder-shown:pt-2 placeholder-shown:pl-3 sm:min-h-[80px] md:text-[15px]"
      data-testid="multimodal-input"
      dir="auto"
      ref={setEditor}
      rows={1}
      spellCheck
      {...editorAttributes}
      value={draft}
      onChange={(event) => {
        onDraftChange(event.currentTarget.value);
      }}
      onKeyDown={(event) => {
        if (onEditorKeyDown) {
          onEditorKeyDown(event, submit);
          return;
        }
        if (
          event.key === "Enter" &&
          !event.nativeEvent.isComposing &&
          // oxlint-disable-next-line typescript/no-deprecated -- WebKit clears isComposing before the IME confirmation keydown.
          event.nativeEvent.keyCode !== 229 &&
          (isMobile ? event.ctrlKey : !event.shiftKey)
        ) {
          event.preventDefault();
          submit();
        }
      }}
      onPaste={onPaste}
      placeholder={
        placeholder ??
        (isMobile
          ? "Send a message... (Ctrl+Enter to send)"
          : "Send a message...")
      }
      readOnly={!mounted || editorReadOnly}
    />
  );
};

/**
 * A controlled composer for runtimes that own their own submission lifecycle.
 *
 * @param {string} draft - Current text controlled by the runtime.
 * @param {(draft: string) => void} onDraftChange - Writes text changes back to the runtime.
 * @param {() => void} onSubmit - Submits the current draft.
 * @param {boolean} disabled - Disables submission.
 * @param {ChatStatus | undefined} status - Runtime-owned status value.
 * @param {(() => void) | undefined} onStop - Cancels the active submission.
 * @param {boolean | undefined} stopDisabled - Runtime-owned stopDisabled value.
 * @param {boolean | undefined} autoFocus - Focuses the input on mount.
 * @param {ReadonlyReactNode | undefined} tools - Tool controls in the footer.
 * @param {ReadonlyReactNode | undefined} attachments - Current attached files.
 * @param {boolean | undefined} hasAttachments - Runtime-owned hasAttachments value.
 * @param {boolean | undefined} readOnly - Runtime-owned readOnly value.
 * @param {boolean | undefined} allowDraftWhileBusy - Allows typing during a submission without a Stop action.
 * @param {boolean | undefined} allowSendWhileStreaming - Switches Stop to Send when the draft contains text or files.
 * @param {ComponentProps<"textarea">["onPaste"] | undefined} onPaste - Runtime-owned onPaste value.
 * @returns {React.JSX.Element} The composed message interface.
 */
export const Composer = ({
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
  readonly editorAttributes?: EditorAttributes;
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
  const setEditor = useComposerEditor({
    autoFocus: autoFocus && !editorReadOnly,
    draft,
    fitToDraft,
    editorRef,
  });
  const canSend = canSubmitDraft(
    actionStatus,
    hasDraft,
    draft.length,
    maxLength,
    disabled,
    editorReadOnly
  );
  const submit = (): void => {
    if (canSend) {
      onSubmit();
    }
  };
  return (
    <PromptForm
      data-slot={formSlot}
      primitives={primitives}
      editable={!editorReadOnly}
      onSubmit={(event) => {
        event.preventDefault();
        if (event.target === event.currentTarget) {
          submit();
        }
      }}
      attachments={attachments}
      tools={tools}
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
      message={
        draft.length > maxLength ? (
          <p className="text-destructive px-3 text-sm" role="alert">
            Messages must be at most {maxLength.toLocaleString("en-US")}{" "}
            characters.
          </p>
        ) : (
          message
        )
      }
    >
      {beforeEditor}
      <ComposerEditor
        label={label}
        draft={draft}
        onDraftChange={onDraftChange}
        onEditorKeyDown={onEditorKeyDown}
        onPaste={onPaste}
        editorAttributes={editorAttributes}
        editorReadOnly={editorReadOnly}
        placeholder={placeholder}
        setEditor={setEditor}
        submit={submit}
      />
    </PromptForm>
  );
};
