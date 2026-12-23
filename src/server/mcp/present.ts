import { basename } from 'node:path';
import { Type } from 'typebox';

import { presentationPrefix, presentationName } from '../../shared/presentations.ts';
import { presentationLimit, workspaceFile, savePresentation } from '../presentations.ts';
import { screenshotTool } from './browserTools.ts';
import { message, type McpTool } from './types.ts';

const inputErrors = new Set([
  'ENOENT',
  'ENOTDIR',
  'ELOOP',
  'EACCES',
  'EPERM',
  'ENAMETOOLONG',
  'ENXIO',
  'ERR_INVALID_ARG_VALUE',
]);

async function readWorkspaceFile(workspace: string, path: string) {
  try {
    return await workspaceFile(workspace, path);
  } catch (error) {
    // Let MCP report unexpected storage failures without logging the path.
    if (
      error instanceof Error &&
      'code' in error &&
      typeof error.code === 'string' &&
      inputErrors.has(error.code)
    )
      return;
    throw error;
  }
}

async function share(data: string, name: string, bytes: Buffer) {
  const id = await savePresentation(data, name, bytes);
  return message(`[${name}](${presentationPrefix}${id}/${encodeURIComponent(name)})`);
}

export const present: McpTool = {
  name: 'present',
  label: 'Present file',
  description:
    'Share a workspace file up to 32 MiB in chat, or use path "browser:viewport" for a fresh screenshot. Include the returned Markdown link verbatim in your reply. Images, audio, video and self-contained HTML have previews.',
  parameters: Type.Object({ path: Type.String({ minLength: 1 }) }, { additionalProperties: false }),
  async execute(args, ctx) {
    const path = String(args.path);

    if (path === 'browser:viewport') {
      const result = await screenshotTool.execute({}, ctx);
      const image = result.content.find((block) => block.type === 'image');
      if (!image?.data) return message('Browser screenshot unavailable.', true);

      const bytes = Buffer.from(image.data, 'base64');
      if (bytes.length > presentationLimit) return message('Screenshot exceeds 32 MiB.', true);
      return share(ctx.paths.data, 'screenshot.jpg', bytes);
    }

    const name = Array.from(basename(path).replace(/[^\p{L}\p{N}_. -]/gu, '_'))
      .slice(-180)
      .join('')
      .replace(/^\./, '_');
    const bytes = await readWorkspaceFile(ctx.paths.workspace, path);
    if (!bytes || bytes.length > presentationLimit || !presentationName.test(name))
      return message('Choose a regular file inside the workspace up to 32 MiB.', true);

    return share(ctx.paths.data, name, bytes);
  },
};
