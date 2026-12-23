import type { ContentfulStatusCode, StatusCode } from 'hono/utils/http-status';
import { send, type SendResult } from '@fastify/send';
import { STATUS_CODES } from 'node:http';
import { existsSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { Readable } from 'node:stream';

import {
  presentationId,
  presentationName,
  presentationPrefix,
  presentationType,
} from '../shared/presentations.ts';

import { BodyError, readBody } from './requestBody.ts';
import { decodeRequestPath } from './requestTarget.ts';
import { httpOnly } from './webSocketTransport.ts';
import type { HttpApp, HttpContext } from './httpLifecycle.ts';

function fileError(c: HttpContext, result: SendResult, pageStatus?: number) {
  result.stream.destroy();
  if (result.statusCode === 404 && pageStatus !== 404) return c.notFound();
  const statusCode = result.statusCode as ContentfulStatusCode;
  const error = STATUS_CODES[statusCode];
  if (result.headers['Content-Range']) c.header('Content-Range', result.headers['Content-Range']);
  return c.json({ statusCode, error, message: error }, statusCode);
}

/** Retain the file sender's range, validator, cache and HEAD semantics. */
async function file(c: HttpContext, root: string, path: string, pageStatus?: number) {
  const result = await send(c.env.incoming, path, {
    root,
    index: false,
    cacheControl: !pageStatus,
  });
  if (result.type !== 'file') return fileError(c, result, pageStatus);
  const status = pageStatus === 404 ? 404 : result.statusCode;
  const empty = c.req.method === 'HEAD' || result.statusCode === 304;
  if (empty) result.stream.destroy();
  return c.newResponse(
    empty ? null : (Readable.toWeb(result.stream) as ReadableStream<Uint8Array>),
    {
      status: status as StatusCode,
      headers: result.headers,
    },
  );
}

function presentationContentType(type: string, download: boolean) {
  if (download) return 'application/octet-stream';

  return type === 'text/html' ? 'text/html; charset=utf-8' : type;
}

export function registerPresentations(app: HttpApp, data: string) {
  app.get(`${presentationPrefix}:id/:name`, httpOnly, async (c) => {
    const { id, name } = c.req.param();
    if (!presentationId.test(id) || !presentationName.test(name)) return c.notFound();

    const response = await file(c, join(data, 'presentations', id), '/' + encodeURIComponent(name));
    if (!response.ok) return response;

    const type = presentationType(name);
    const download = !type || c.req.query('download') !== undefined;
    response.headers.set('Cache-Control', 'private, no-store');
    response.headers.set(
      'Content-Disposition',
      `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(name)}`,
    );
    response.headers.set('Content-Type', presentationContentType(type, download));
    if (type === 'text/html') {
      response.headers.set(
        'Content-Security-Policy',
        "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
      );
    }
    return response;
  });
}

export function registerPages(app: HttpApp, directory: string) {
  if (!existsSync(join(directory, 'index.html')))
    throw new Error('UI build missing; run npm run build before starting Matato');

  for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = relative(directory, join(entry.parentPath, entry.name)).split(sep);
    if (path.some((part) => part.startsWith('.'))) continue;
    const url = `/${path.map(encodeURIComponent).join('/')}`;
    app.get(decodeRequestPath(url), httpOnly, (c) => file(c, directory, url));
  }
  for (const page of [
    '/',
    '/settings',
    '/settings/channels',
    '/settings/voice',
    '/settings/decisions',
    '/agents',
    '/agents/new',
    '/agents/:id/edit',
    '/sessions/:id',
    '/dashboard',
  ]) {
    app.get(page, httpOnly, (c) => file(c, directory, '/index.html', 200));
  }
  app.notFound(async (c) => {
    try {
      await readBody(c);
    } catch (failure) {
      if (!(failure instanceof BodyError)) throw failure;
      const { statusCode, code, message } = failure;
      return c.json({ statusCode, code, error: STATUS_CODES[statusCode], message }, statusCode);
    }
    c.header('Cache-Control', 'no-store');
    c.header('Vary', 'Accept');
    const browserPage = c.req.method === 'GET' && c.req.header('accept')?.includes('text/html');
    if (browserPage && !/^\/(api|internal|assets)(\/|$)/.test(c.req.path))
      return file(c, directory, '/index.html', 404);
    return c.json(
      {
        message: `Route ${c.req.method}:${c.env.incoming.url} not found`,
        error: 'Not Found',
        statusCode: 404,
      },
      404,
    );
  });
}
