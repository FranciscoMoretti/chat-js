import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import { workspaceFile } from "../workspace-file";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";

import { getAccountUserId } from "@/lib/account-session";
import { config } from "@/lib/config";
import { uploadOwnedAttachment } from "@/lib/eve/upload-attachment";
import { createModuleLogger } from "@/lib/logger";

// Allow multipart headers and fields without buffering an unbounded request.
const MAX_MULTIPART_OVERHEAD_BYTES = 65_536;
const logger = createModuleLogger("attachments/upload");
const requestTooLarge = (): NextResponse<{ error: string }> =>
  NextResponse.json(
    { error: "Upload request exceeds the size limit" },
    { status: 413 }
  );

// Validate uploaded bytes through the Blob interface; File extends Blob.
const FileSchema = z.object({
  file: z
    .instanceof(Blob)
    .refine(
      (file: Readonly<Pick<Blob, "size">>): boolean =>
        file.size <= config.attachments.maxBytes,
      {
        error: "File exceeds the upload size limit",
      }
    )
    .refine(
      (file: Readonly<Pick<Blob, "type">>): boolean =>
        config.attachments.allowWorkspaceFiles === true ||
        Object.hasOwn(config.attachments.acceptedTypes, file.type),
      {
        error: "Unsupported file type",
      }
    ),
});
// Keep stream accounting synchronous; the getter observes the counter after parsing.
const limitUploadBody = (
  request: ReadonlyNativeSurface<Pick<Request, "body">>,
  maxRequestBytes: number
): {
  readonly body: ReadableStream<Uint8Array> | undefined;
  readonly exceeded: boolean;
} => {
  let receivedBytes = 0;
  let exceedsLimit = false;
  const body = request.body?.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(
        chunk: ReadonlyNativeSurface<Uint8Array>,
        controller: Readonly<
          Pick<
            TransformStreamDefaultController<Uint8Array>,
            "error" | "enqueue"
          >
        >
      ): void {
        receivedBytes += chunk.byteLength;
        if (receivedBytes > maxRequestBytes) {
          exceedsLimit = true;
          controller.error(new Error("Upload request exceeds the size limit"));
          return;
        }
        controller.enqueue(chunk);
      },
    })
  );
  return {
    body,
    get exceeded(): boolean {
      return exceedsLimit;
    },
  };
};

const validateUploadForm = (
  formData: ReadonlyNativeSurface<Pick<FormData, "get">>
):
  | { readonly file: File }
  | { readonly response: ReturnType<typeof requestTooLarge> } => {
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return {
      response: NextResponse.json(
        { error: "No file uploaded" },
        { status: 400 }
      ),
    };
  }

  const validatedFile = FileSchema.safeParse({ file });

  if (!validatedFile.success) {
    const errorMessage = validatedFile.error.issues
      .map(
        (issue: Readonly<Pick<z.core.$ZodIssue, "message">>): string =>
          issue.message
      )
      .join(", ");

    return {
      response: NextResponse.json({ error: errorMessage }, { status: 400 }),
    };
  }

  return {
    file: Object.hasOwn(config.attachments.acceptedTypes, file.type)
      ? file
      : workspaceFile(file),
  };
};

// Provider messages can include signed URLs and user-controlled filenames.
const uploadStorageFailure = (error: unknown) => {
  if (
    !(error instanceof Error) ||
    error.name !== "FilesError" ||
    !("code" in error) ||
    error.code !== "Provider"
  ) {
    return null;
  }
  return {
    errorType: "FilesError",
    storageCode: error.code,
    providerError:
      error.cause instanceof Error ? error.cause.constructor.name : "unknown",
  };
};

export const POST = async (
  request: ReadonlyNativeSurface<Request>
): Promise<
  | ReturnType<typeof requestTooLarge>
  | NextResponse<{ code: string; error: string }>
  | NextResponse<Awaited<ReturnType<typeof uploadOwnedAttachment>>>
> => {
  const userId = await getAccountUserId(await headers());

  if (userId === null) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const maxRequestBytes =
    config.attachments.maxBytes + MAX_MULTIPART_OVERHEAD_BYTES;
  if (Number(request.headers.get("content-length")) > maxRequestBytes) {
    return requestTooLarge();
  }

  const limitedBody = limitUploadBody(request, maxRequestBytes);
  const formData = await new Response(limitedBody.body, {
    headers: request.headers,
  })
    .formData()
    .catch(() => null);
  if (limitedBody.exceeded) {
    return requestTooLarge();
  }
  if (!formData) {
    return NextResponse.json({ error: "Invalid upload form" }, { status: 400 });
  }

  try {
    const validated = validateUploadForm(formData);
    if ("response" in validated) {
      return validated.response;
    }
    const { file } = validated;

    // Get filename from formData since Blob doesn't have name property
    const filename = file.name;
    const fileBuffer = await file.arrayBuffer();

    try {
      const data = await uploadOwnedAttachment(
        userId,
        filename,
        fileBuffer,
        file.type
      );
      return NextResponse.json(data);
    } catch (error) {
      const failure = uploadStorageFailure(error);
      if (failure) {
        logger.error(failure, "Attachment upload failed");
        return NextResponse.json(
          {
            code: "storage_unavailable",
            error:
              file.type === "text/markdown"
                ? "File uploads are temporarily unavailable. Paste the text into your message or try again later."
                : "File uploads are temporarily unavailable. Try again later.",
          },
          { status: 503 }
        );
      }
      logger.error(
        { errorType: error instanceof Error ? error.name : "unknown" },
        "Attachment upload failed"
      );
      return NextResponse.json(
        { error: "We couldn’t attach this file. Try again." },
        { status: 500 }
      );
    }
  } catch {
    return NextResponse.json(
      { error: "Failed to process request" },
      { status: 500 }
    );
  }
};
