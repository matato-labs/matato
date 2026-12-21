import { randomBytes } from 'node:crypto';
import { closeSync, constants, openSync, writeFileSync } from 'node:fs';

import type { Message } from '../domain/sessions/index.ts';
import { transcriptBranch } from './transcriptReader.ts';
import { readRecord, type TranscriptEntry } from './transcriptRecords.ts';

/** Append to the active branch of a validated Matato session, including after a harness change. */
export function transcriptWriter(path: string | null, expected: string | null = null) {
  if (!path) throw new Error('Missing session transcript');
  const fd = openSync(path, constants.O_RDWR | constants.O_APPEND | constants.O_NOFOLLOW);
  let index: ReturnType<typeof transcriptBranch> | undefined;
  let closed = false;

  try {
    index = transcriptBranch(fd, expected);
  } catch (error) {
    closeSync(fd);
    throw error;
  }

  let parentId = index.branch.at(-1)?.id ?? null;
  let separator = index.separator;

  return {
    flatMapMessages<T>(project: (message: Message) => Array<T>): Array<T> {
      if (closed) throw new Error('Transcript is closed');
      index ??= transcriptBranch(fd, expected);

      return index.branch.flatMap((position) => {
        if (position.type !== 'message') return [];

        const { message } = readRecord(fd, position);
        return message ? project(message) : [];
      });
    },
    append(entry: TranscriptEntry) {
      if (closed) throw new Error('Transcript is closed');
      const id = randomBytes(8).toString('hex');
      const record = { ...entry, id, parentId, timestamp: new Date().toISOString() };
      writeFileSync(fd, separator + JSON.stringify(record) + '\n');
      index = undefined;
      separator = '';
      parentId = id;
    },
    close() {
      if (closed) return;
      closed = true;
      closeSync(fd);
    },
  };
}
