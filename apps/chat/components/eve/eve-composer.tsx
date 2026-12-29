"use client";

import { config } from "@/lib/config";
import { isWorkspaceFile, supportsAttachment } from "@/lib/eve/attachment-type";
import { attachmentUploads } from "@/integrations/chat/uploads";

import type {
  ComponentProps,
  Dispatch,
  JSX as ReactJSX,
  SetStateAction,
  ReactNode,
} from "react";
import React from "react";

import { ActiveTool } from "@/components/composer/active-tool";
import { ComposerMenu } from "@/components/composer/composer-menu";
import { ContextBar } from "@/components/context-bar";
import { Composer } from "@/components/composer/composer";
import type { UiToolName } from "@/lib/ai/types";
import type { DraftAttachment } from "@/lib/eve/draft";
import { useChatModels } from "@/components/chat/model-catalog";
import { useDefaultModel } from "@/components/chat/model-preference";
import { useAvailableTools } from "../composer/tool-availability";

import type { useEveAttachments } from "./use-eve-attachments";

const uploadsOmitted = (): void => {
  // Uploads are omitted from this installation.
};

const attachmentProblem = (
  models: readonly ReturnType<
    ReturnType<typeof useChatModels>["getModelById"]
  >[],
  files: readonly Readonly<DraftAttachment>[],
  pending?: boolean
): string | null => {
  if (files.length === 0) {
    return null;
  }
  if (
    config.attachments.allowWorkspaceFiles !== true &&
    files.some((file) => isWorkspaceFile(file.contentType))
  ) {
    return "Workspace files are disabled. Remove the file to send your message.";
  }
  if (pending === true) {
    return "Wait for the active model before sending attachments.";
  }
  return models.some((model) =>
    files.some((file) => !supportsAttachment(file.contentType, model?.input))
  )
    ? "The selected model does not support all attached files."
    : null;
};

const isUnavailableTool = (
  tool: UiToolName | null,
  available: ReadonlySet<string>
): boolean => tool !== null && !available.has(tool);

interface ComposerCapabilities {
  readonly files: Readonly<
    Omit<ReturnType<typeof useEveAttachments>, "attachments" | "uploadQueue">
  > & {
    readonly attachments: readonly Readonly<DraftAttachment>[];
    readonly uploadQueue: readonly string[];
  };
  readonly selectedTool: UiToolName | null;
  readonly onToolChange: Dispatch<SetStateAction<UiToolName | null>>;
  readonly turnOptionsLocked?: boolean;
  readonly attachmentModelPending?: boolean;
}

type ComposerProps = Omit<
  ComponentProps<typeof Composer>,
  "tools" | "attachments" | "hasAttachments" | "onPaste"
> & {
  /** Model IDs used for capability checks; selection state belongs to the caller. */
  readonly modelIds?: readonly string[];
  /** Optional model selection control. Inherits the composer lock. */
  readonly modelPicker?: ReactNode;
};

const CapableComposer = ({
  files,
  modelIds,
  modelPicker,
  selectedTool,
  onToolChange,
  turnOptionsLocked,
  attachmentModelPending,
  ...props
}: ComposerProps & ComposerCapabilities): ReactJSX.Element => {
  const selected = useDefaultModel();
  const { getModelById } = useChatModels();
  const models = (modelIds ?? [selected]).map((modelId) =>
    getModelById(modelId)
  );
  const attachmentWarning =
    props.readOnly === true
      ? null
      : attachmentProblem(models, files.attachments, attachmentModelPending);
  const available = useAvailableTools();
  const unavailableTool =
    turnOptionsLocked !== true && isUnavailableTool(selectedTool, available);
  const locked = props.disabled || files.uploadQueue.length > 0;
  const uploadLocked = locked || props.readOnly;
  const optionsLocked = uploadLocked === true || turnOptionsLocked === true;
  const removeAttachment = (attachment: { readonly url: string }): void => {
    files.setAttachments((current: readonly Readonly<DraftAttachment>[]) =>
      current.filter((file) => file.url !== attachment.url)
    );
  };
  const target = React.useRef<HTMLFieldSetElement>(null);
  const uploads = attachmentUploads.usePicker({
    target,
    disabled: Boolean(uploadLocked) || !files.enabled,
    onFiles: files.enqueue,
  });
  return (
    <fieldset ref={target} className="min-w-0" aria-label="Message composer">
      {uploads && <input {...uploads.inputProps} />}
      <Composer
        {...props}
        attachments={
          <ContextBar
            attachments={files.attachments}
            onRemoveAction={
              uploadLocked === true ? undefined : removeAttachment
            }
            uploadQueue={files.uploadQueue}
          />
        }
        disabled={locked || attachmentWarning !== null || unavailableTool}
        message={
          attachmentWarning === null ? (
            props.message
          ) : (
            <p className="text-destructive text-sm" role="alert">
              {attachmentWarning}
            </p>
          )
        }
        hasAttachments={files.attachments.length > 0}

        tools={
          <>
            <ComposerMenu
              disabled={uploadLocked}
              toolsDisabled={optionsLocked}
              selectedModelId={models[0]?.id ?? ""}
              selectedTool={selectedTool}
              onToolChange={onToolChange}
              onAttach={uploads?.open ?? uploadsOmitted}
            />
            <ActiveTool
              selectedTool={selectedTool}
              disabled={optionsLocked}
              onClear={() => {
                onToolChange(null);
              }}
            />
            <fieldset className="min-w-0 empty:hidden" disabled={optionsLocked}>
              {modelPicker}
            </fieldset>
          </>
        }
      />
      {unavailableTool && (
        <p className="text-destructive text-sm" role="alert">
          The selected tool is unavailable. Clear it or choose another tool
          before sending.
        </p>
      )}
    </fieldset>
  );
};

/** Omit capabilities for text-only chat; account callers supply their owned controls. */
export const EveComposer = ({
  capabilities,
  ...props
}: ComposerProps & {
  readonly capabilities?: ComposerCapabilities;
}): ReactJSX.Element => {
  if (capabilities) {
    return <CapableComposer {...props} {...capabilities} />;
  }
  const { modelPicker, modelIds: _modelIds, ...composer } = props;
  return (
    <fieldset className="min-w-0" aria-label="Message composer">
      <Composer
        {...composer}
        tools={
          <fieldset
            className="min-w-0 empty:hidden"
            disabled={composer.disabled || composer.readOnly}
          >
            {modelPicker}
          </fieldset>
        }
      />
    </fieldset>
  );
};
