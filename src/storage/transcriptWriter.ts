import { randomBytes } from 'node:crypto';
import { closeSync, constants, fstatSync, openSync, writeFileSync } from 'node:fs';

import { scanRecords, type TranscriptEntry } from './transcriptRecords.ts';

/** Append to the active branch of a validated Matato session, including after a harness change. */
export function transcriptWriter(path: string | null) {
  if (!path) throw new Error('Missing session transcript');
  const fd = openSync(path, constants.O_RDWR | constants.O_APPEND | constants.O_NOFOLLOW);
  let parentId: string | null = null;
  let closed = false;

  try {
    scanRecords(fd, fstatSync(fd).size, (entry) => {
      if (entry.type !== 'session') parentId = entry.id ?? null;
    });
  } catch (error) {
    closeSync(fd);
    throw error;
  }

  return {
    append(entry: TranscriptEntry) {
      if (closed) throw new Error('Transcript is closed');
      const id = randomBytes(8).toString('hex');
      const record = { ...entry, id, parentId, timestamp: new Date().toISOString() };
      writeFileSync(fd, JSON.stringify(record) + '\n');
      parentId = id;
    },
    close() {
      if (closed) return;
      closed = true;
      closeSync(fd);
    },
  };
}
