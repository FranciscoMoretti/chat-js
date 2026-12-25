import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import { canReadEveFile } from "@/lib/db/eve-file-access";
import { resolveEvePrincipal } from "@/lib/eve/principal";
import { createFileContentResponse } from "@/lib/file-content-response";
import { isFileStorageKey } from "@/lib/file-url";

const downloadFilename = /^[\w.-]{1,100}$/u;

export const GET = async (
  request: ReadonlyNativeSurface<Request>,
  { params }: { readonly params: Readonly<Promise<{ readonly key: string }>> }
): Promise<Response> => {
  const { key } = await params;
  if (!isFileStorageKey(key)) {
    return new Response("Invalid file key", { status: 400 });
  }
  const principal = await resolveEvePrincipal(request.headers);
  const access = await canReadEveFile(key, principal?.ownerId);
  if (!(access.allowed && access.managed)) {
    return new Response("File not found", {
      headers: { "Cache-Control": "private, no-store" },
      status: 404,
    });
  }
  const name = new URL(request.url).searchParams.get("download");
  const attachment = name !== null && downloadFilename.test(name);
  // Downloads with a filename stay same-origin so the browser saves the file.
  const response = await createFileContentResponse(request, key, {
    allowRedirect: !attachment,
  });
  if (attachment && response.ok) {
    response.headers.set(
      "Content-Disposition",
      `attachment; filename="${name}"`
    );
  }
  return response;
};
