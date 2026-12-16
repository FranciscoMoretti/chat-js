"use client";
import { Table2Icon } from "lucide-react";
import { useEffect, useState } from "react";
import type {
  FileReference,
  FileViewerProps,
} from "@/components/file-viewer-actions";
import { ArtifactDownloadAction } from "@/chatjs/integrations/artifacts/artifact-download-action";
import { ViewerAction } from "@/chatjs/ui/viewer-action";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { loadSpreadsheet, spreadsheetFormat } from "./load";
import { SpreadsheetPreview } from "./preview";
import type { SpreadsheetState } from "./preview";

const LoadedSpreadsheet = ({
  artifact,
}: {
  readonly artifact: FileReference;
}) => {
  const { url, name, mediaType } = artifact;
  const [state, setState] = useState<SpreadsheetState>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const sheets = await loadSpreadsheet(
          { url, name, mediaType },
          controller.signal
        );
        if (!controller.signal.aborted) {
          setState({ status: "ready", sheets });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            status: "error",
            message:
              error instanceof Error
                ? error.message
                : "Could not open this spreadsheet.",
          });
        }
      }
    };
    void load();
    return () => {
      controller.abort();
    };
  }, [url, name, mediaType]);
  return <SpreadsheetPreview state={state} />;
};
export const SpreadsheetViewerAction = ({
  file,
  ...trigger
}: FileViewerProps) => {
  if (!spreadsheetFormat(file)) {
    return null;
  }
  return (
    <ViewerAction
      {...trigger}
      label="Open spreadsheet"
      icon={<Table2Icon size={16} />}
    >
      {(close) => (
        <Dialog open onOpenChange={close}>
          <DialogContent className="w-[calc(100%-2rem)] max-w-5xl sm:max-w-5xl">
            <DialogTitle className="truncate pe-8">{file.name}</DialogTitle>
            <DialogDescription>Spreadsheet preview</DialogDescription>
            <LoadedSpreadsheet key={file.url} artifact={file} />
            <div className="flex justify-end">
              <ArtifactDownloadAction
                artifact={file}
                filename={file.name}
                label="Download spreadsheet"
              />
            </div>
          </DialogContent>
        </Dialog>
      )}
    </ViewerAction>
  );
};
