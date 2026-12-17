export const limitedBody = async (request: Request, limit: number) => {
  if (Number(request.headers.get("content-length") ?? 0) > limit) {
    return null;
  }
  if (!request.body) {
    return new Uint8Array();
  }
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for await (const value of request.body) {
    bytes += value.byteLength;
    if (bytes > limit) {
      return null;
    }
    chunks.push(value);
  }
  const result = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
};

export const readBoardJson = async (
  request: Request,
  limit = 4096
): Promise<unknown> => {
  const body = await limitedBody(request, limit);
  if (body === null) {
    return new Response(null, { status: 413 });
  }
  try {
    return JSON.parse(new TextDecoder().decode(body)) as unknown;
  } catch {
    return null;
  }
};
