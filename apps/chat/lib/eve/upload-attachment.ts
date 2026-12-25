import { reserveEveUpload, writeEveUpload } from "@/lib/db/eve-files";
import { createFileId, uploadFileAtKey } from "@/lib/file-storage";

/** Keep the reservation on failure. An uncertain storage write can still finish. */
export const uploadOwnedAttachment = async (
  ownerId: string,
  name: string,
  bytes: ArrayBuffer,
  contentType: string
) => {
  const key = createFileId();
  await reserveEveUpload(ownerId, key);
  return await writeEveUpload(
    ownerId,
    key,
    async (lookup) =>
      await uploadFileAtKey(key, name, bytes, contentType, { lookup })
  );
};
