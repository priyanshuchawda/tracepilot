#!/usr/bin/env node
/**
 * @license
 * Copyright 2026 TracePilot contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';

const repoRoot = process.cwd();
const outDir = path.resolve(
  process.env.TRACEPILOT_SITE_OUT_DIR || path.join(repoRoot, 'dist', 'tracepilot-site'),
);
const downloadDir = path.join(outDir, 'downloads');
const bundleRoot = path.join(downloadDir, 'tracepilot');

rmSync(outDir, { recursive: true, force: true });
mkdirSync(downloadDir, { recursive: true });

cpSync(path.join(repoRoot, 'site', 'tracepilot'), outDir, {
  recursive: true,
  filter: (source) => !source.endsWith('README.md'),
});
cpSync(path.join(repoRoot, 'tracepilot'), bundleRoot, {
  recursive: true,
  filter: (source) => {
    const normalized = source.replaceAll('\\', '/');
    return (
      !normalized.includes('/node_modules/') &&
      !normalized.endsWith('/.env') &&
      !normalized.includes('/logs/') &&
      !normalized.includes('/proof/')
    );
  },
});
cpSync(
  path.join(repoRoot, 'tracepilot', 'installer', 'install.ps1'),
  path.join(outDir, 'install.ps1'),
);

const zipPath = path.join(downloadDir, 'tracepilot-windows.zip');
if (existsSync(zipPath)) {
  rmSync(zipPath, { force: true });
}
if (process.platform === 'win32') {
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      `Compress-Archive -LiteralPath '${bundleRoot.replaceAll("'", "''")}' -DestinationPath '${zipPath.replaceAll("'", "''")}' -Force`,
    ],
    { stdio: 'pipe' },
  );
} else {
  execFileSync('zip', ['-qr', zipPath, 'tracepilot'], {
    cwd: downloadDir,
    stdio: 'pipe',
  });
}

console.log(`TracePilot site built at ${outDir}`);
