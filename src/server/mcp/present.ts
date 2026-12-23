import { basename } from 'node:path';
import { Type } from 'typebox';

import { presentationPrefix, presentationName } from '../../shared/presentations.ts';
import { presentationLimit, workspaceFile, savePresentation } from '../presentations.ts';
import { screenshotTool } from './browserTools.ts';
import { message, type McpTool } from './types.ts';

export const present: McpTool = {
  name: 'present',
  label: 'Present file',
  description:
    'Share a workspace file up to 32 MiB in chat, or use path "browser:viewport" for a fresh screenshot. Include the returned Markdown link verbatim in your reply. Images, audio, video and self-contained HTML have previews.',
  parameters: Type.Object({ path: Type.String({ minLength: 1 }) }, { additionalProperties: false }),
  async execute(args, ctx) {
    const path = String(args.path);
    let bytes: Buffer | undefined;
    let name: string;
    if (path === 'browser:viewport') {
      const result = await screenshotTool.execute({}, ctx);
      const image = result.content.find((block) => block.type === 'image');
      if (!image) return message('Browser screenshot unavailable.', true);
      bytes = Buffer.from(image.data, 'base64');
      name = 'screenshot.jpg';
    } else {
      bytes = await workspaceFile(ctx.paths.workspace, path).catch(() => undefined);
      name = basename(path)
        .replace(/[^\p{L}\p{N}_. -]/gu, '_')
        .slice(-180)
        .replace(/^\./, '_');
    }
    if (!bytes || bytes.length > presentationLimit || !presentationName.test(name))
      return message('Choose a regular file inside the workspace up to 32 MiB.', true);

    const id = await savePresentation(ctx.paths.data, name, bytes);
    return message(`[${name}](${presentationPrefix}${id}/${encodeURIComponent(name)})`);
  },
};
