import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, open, realpath, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';

export const presentationLimit = 32 * 1024 * 1024;

export async function workspaceFile(workspace: string, path: string) {
  const root = await realpath(workspace);
  const source = await realpath(resolve(root, path));
  if (!source.startsWith(root + sep)) return;

  const file = await open(source, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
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
