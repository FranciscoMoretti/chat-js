import { readSharedTranscript } from "@/lib/conversations/shared-transcript";

const PUBLIC_TRANSCRIPT_SNAPSHOT_TIMEOUT_MS = 15_000;
const PUBLIC_TRANSCRIPT_TITLE_PREVIEW_MAX_LENGTH = 100;

export const getPublicEveTranscript = async (id: string) => {
  const transcript = await readSharedTranscript(
    id,
    PUBLIC_TRANSCRIPT_SNAPSHOT_TIMEOUT_MS
  );
  if (!transcript) {
    return null;
  }
  const { firstMessage, title, ...conversation } = transcript;
  return {
    ...conversation,
    title:
      title ??
      firstMessage.slice(0, PUBLIC_TRANSCRIPT_TITLE_PREVIEW_MAX_LENGTH),
  };
};
