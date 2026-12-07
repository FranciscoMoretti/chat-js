"use client";

import { useCallback, useLayoutEffect } from "react";
import type { ComponentProps, JSX, KeyboardEvent, RefObject } from "react";
import { InputGroupTextarea } from "@/components/ui/input-group";
import { useAutoFocus } from "@/hooks/use-auto-focus";
import { useMounted } from "@/hooks/use-mounted";
import { useIsMobile } from "@/hooks/use-mobile";
import type { ReadonlyReactNode } from "@/lib/readonly-react-node";
import { PromptForm } from "./prompt-form";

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
}): JSX.Element => {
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

export const MessageComposer = ({
  draft,
  onDraftChange,
  onSubmit,
  canSend,
  readOnly,
  actions,
  maxLength,
  autoFocus = false,
  fitToDraft = true,
  editorRef,
  label = "Message",
  placeholder,
  editorAttributes,
  onEditorKeyDown,
  onPaste,
  attachments,
  tools,
  beforeEditor,
  message,
  formSlot,
  primitives,
}: {
  readonly draft: string;
  readonly onDraftChange: (draft: string) => void;
  readonly onSubmit: () => void;
  readonly canSend: boolean;
  readonly readOnly: boolean;
  readonly actions: ReadonlyReactNode;
  readonly maxLength: number;
  readonly autoFocus?: boolean;
  readonly fitToDraft?: boolean;
  readonly editorRef?: RefObject<HTMLTextAreaElement | null>;
  readonly label?: string;
  readonly placeholder?: string;
  readonly editorAttributes?: EditorAttributes;
  readonly onEditorKeyDown?: ComponentProps<
    typeof ComposerEditor
  >["onEditorKeyDown"];
  readonly onPaste?: ComponentProps<"textarea">["onPaste"];
  readonly attachments?: ReadonlyReactNode;
  readonly tools?: ReadonlyReactNode;
  readonly beforeEditor?: ReadonlyReactNode;
  readonly message?: ReadonlyReactNode;
  readonly formSlot?: string;
  readonly primitives?: ComponentProps<typeof PromptForm>["primitives"];
}): JSX.Element => {
  const setEditor = useComposerEditor({
    autoFocus: autoFocus && !readOnly,
    draft,
    fitToDraft,
    editorRef,
  });
  const submit = (): void => {
    if (canSend) {
      onSubmit();
    }
  };
  return (
    <PromptForm
      data-slot={formSlot}
      primitives={primitives}
      editable={!readOnly}
      onSubmit={(event) => {
        event.preventDefault();
        if (event.target === event.currentTarget) {
          submit();
        }
      }}
      attachments={attachments}
      tools={tools}
      actions={actions}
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
        editorReadOnly={readOnly}
        placeholder={placeholder}
        setEditor={setEditor}
        submit={submit}
      />
    </PromptForm>
  );
};
