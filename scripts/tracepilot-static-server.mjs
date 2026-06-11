#!/usr/bin/env node
/**
 * @license
 * Copyright 2026 TracePilot contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] || process.env.STATIC_ROOT || 'dist/tracepilot-site');
const port = Number(process.env.PORT || process.argv[3] || 8080);

const server = createServer((request, response) => {
  const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
  const filePath = resolveFile(url.pathname);
  if (!filePath) {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Not found');
    return;
  }
  response.writeHead(200, {
    'cache-control': cacheControl(filePath),
    'content-type': contentType(filePath),
  });
  createReadStream(filePath).pipe(response);
});

server.listen(port, () => {
  console.log(`TracePilot static site serving ${root} on port ${port}`);
});

function resolveFile(pathname) {
  const decoded = decodeURIComponent(pathname);
  const clean = decoded === '/' ? '/index.html' : decoded;
  const candidate = path.resolve(root, `.${clean}`);
  if (!candidate.startsWith(`${root}${path.sep}`) && candidate !== root) {
    return undefined;
  }
  if (!existsSync(candidate)) return undefined;
  const stats = statSync(candidate);
  if (stats.isDirectory()) {
    const index = path.join(candidate, 'index.html');
    return existsSync(index) ? index : undefined;
  }
  return stats.isFile() ? candidate : undefined;
}

function contentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.html':
      return 'text/html; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    case '.js':
      return 'text/javascript; charset=utf-8';
    case '.ps1':
      return 'text/plain; charset=utf-8';
    case '.zip':
      return 'application/zip';
    default:
      return 'application/octet-stream';
  }
}

function cacheControl(filePath) {
  return path.extname(filePath).toLowerCase() === '.html'
    ? 'no-store'
    : 'public, max-age=300';
}
