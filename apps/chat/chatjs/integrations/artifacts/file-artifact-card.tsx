"use client";

import { FileIcon } from "@/components/app-icons";
import type { FileReference } from "@/components/file-viewer-actions";
import { FileViewerActions } from "@/components/file-viewer-actions";
import { ArtifactDownloadAction } from "./artifact-download-action";

/** Published and uploaded files can share this presentation; access stays server-side. */
export const FileArtifactCard = ({
  artifact,
}: {
  readonly artifact: FileReference & { readonly size: number };
}) => (
  <div className="bg-card flex min-w-0 items-center gap-3 rounded-lg border p-4">
    <div className="bg-muted text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-md">
      <FileIcon className="size-5" aria-hidden="true" />
    </div>
    <div className="min-w-0 flex-1">
      <p className="truncate text-sm font-medium" title={artifact.name}>
        {artifact.name}
      </p>
      <p className="text-muted-foreground text-xs">
        {artifact.size < 1024
          ? `${artifact.size} B`
          : `${(artifact.size / 1024).toLocaleString("en-US", { maximumFractionDigits: 1 })} KB`}
      </p>
    </div>
    <div className="flex shrink-0 items-center gap-1">
      <FileViewerActions file={artifact} />
      <ArtifactDownloadAction
        artifact={artifact}
        filename={artifact.name}
        label={`Download ${artifact.name}`}
      />
    </div>
  </div>
);
