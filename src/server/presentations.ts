import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { openWorkspaceInput } from './workspaceInput.ts';

export const presentationLimit = 32 * 1024 * 1024;

export async function workspaceFile(workspace: string, path: string) {
  const file = await openWorkspaceInput(workspace, path);
  if (!file) return;

  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > presentationLimit || stat.nlink !== 1) return;

    return await file.readFile();
  } finally {
    await file.close();
  }
}

export async function savePresentation(data: string, name: string, bytes: Buffer) {
  const id = randomUUID();
  const directory = join(data, 'presentations', id);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(join(directory, name), bytes, { flag: 'wx', mode: 0o600 });

  return id;
}
