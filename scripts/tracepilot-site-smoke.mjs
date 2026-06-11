#!/usr/bin/env node
/**
 * @license
 * Copyright 2026 TracePilot contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const url = getArgValue(args, '--url');
const secretPattern =
  /(AIza[0-9A-Za-z_-]{20,}|sk-(?:proj-)?[0-9A-Za-z_-]{20,}|px-[0-9A-Za-z_-]{20,}|Bearer\s+[A-Za-z0-9._~+/=-]+)/i;

let server;
let baseUrl = url;

try {
  if (!baseUrl) {
    const outDir = mkdtempSync(path.join(tmpdir(), 'tracepilot-site-'));
    execFileSync(process.execPath, ['scripts/tracepilot-site-build.mjs'], {
      cwd: process.cwd(),
      env: { ...process.env, TRACEPILOT_SITE_OUT_DIR: outDir },
      stdio: 'pipe',
    });
    const port = await findOpenPort();
    server = spawn(
      process.execPath,
      ['scripts/tracepilot-static-server.mjs', outDir, String(port)],
      {
        cwd: process.cwd(),
        stdio: 'ignore',
        windowsHide: true,
      },
    );
    baseUrl = `http://127.0.0.1:${port}`;
    await waitForServer(`${baseUrl}/`);
  }

  const home = await fetchText(`${baseUrl}/`);
  assertContains(home, 'TracePilot');
  assertContains(home, '/tracepilot:doctor');
  assertNoSecrets(home, 'site home');

  const installer = await fetchText(`${baseUrl}/install.ps1`);
  assertContains(installer, 'TracePilot configured');
  assertNoSecrets(installer, 'installer');

  const zip = new Uint8Array(
    await (await fetch(`${baseUrl}/downloads/tracepilot-windows.zip`)).arrayBuffer(),
  );
  if (zip.length < 1024 || zip[0] !== 0x50 || zip[1] !== 0x4b) {
    throw new Error('TracePilot Windows zip is missing or invalid.');
  }

  console.log(`TracePilot static site smoke passed: ${baseUrl}`);
} finally {
  if (server) {
    server.kill();
    await new Promise((resolve) => server.once('exit', resolve));
  }
}

async function fetchText(target) {
  const response = await fetch(target);
  if (!response.ok) {
    throw new Error(`${target} returned ${response.status}`);
  }
  return response.text();
}

function assertContains(text, expected) {
  if (!text.includes(expected)) {
    throw new Error(`Expected response to contain ${expected}`);
  }
}

function assertNoSecrets(text, label) {
  if (secretPattern.test(text)) {
    throw new Error(`${label} appears to contain a secret or key assignment.`);
  }
}

async function waitForServer(target) {
  const started = Date.now();
  while (Date.now() - started < 10_000) {
    try {
      const response = await fetch(target);
      if (response.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error(`Timed out waiting for ${target}`);
}

async function findOpenPort() {
  const { createServer } = await import('node:net');
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      probe.close(() => {
        if (!address || typeof address === 'string') {
          reject(new Error('Could not allocate local port.'));
          return;
        }
        resolve(address.port);
      });
    });
  });
}

function getArgValue(argv, name) {
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === name) return argv[index + 1];
    if (arg.startsWith(`${name}=`)) return arg.slice(name.length + 1);
  }
  return undefined;
}
