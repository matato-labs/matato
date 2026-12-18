export function contentType(message: Request | Response) {
  return message.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() ?? '';
}

export async function readLimitedBody(message: Request | Response, limit: number) {
  if (Number(message.headers.get('content-length')) > limit) return;

  const chunks: Array<Uint8Array> = [];
  let size = 0;
  const reader = message.body?.getReader();
  try {
    while (reader) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > limit) return;
      chunks.push(chunk.value);
    }
  } finally {
    reader?.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
