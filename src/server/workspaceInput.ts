import { constants } from 'node:fs';
import { open, realpath, type FileHandle } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';

const dirFlags = constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW;

const readFlags = constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW;

// On Linux, resolve each validated component relative to a pinned directory.
export function descriptorPath(file: FileHandle) {
  return `/proc/self/fd/${file.fd}`;
}

export async function openParent(root: FileHandle, parts: Array<string>) {
  let parent = root;

  try {
    for (const part of parts.slice(0, -1)) {
      const next = await open(join(descriptorPath(parent), part), dirFlags);
      if (parent !== root) await parent.close();
      parent = next;
    }

    return parent;
  } catch (error) {
    if (parent !== root) await parent.close();
    throw error;
  }
}

export async function openInput(root: FileHandle, parts: Array<string>) {
  const parent = await openParent(root, parts);

  try {
    return await open(join(descriptorPath(parent), parts.at(-1)!), readFlags);
  } finally {
    if (parent !== root) await parent.close();
  }
}

// Darwin's O_NOFOLLOW_ANY checks all components in one open. Node omits it from fs.constants.
const darwinNoFollowAny = 0x20000000;

export async function openWorkspaceInput(workspace: string, path: string) {
  const root = await realpath(workspace);
  const source = await realpath(resolve(root, path));
  if (!source.startsWith(root + sep)) return;

  if (process.platform === 'darwin') return open(source, readFlags | darwinNoFollowAny);

  const directory = await open(root, dirFlags);
  try {
    return await openInput(directory, source.slice(root.length + 1).split(sep));
  } finally {
    await directory.close();
  }
}
