#!/usr/bin/env node
/**
 * @license
 * Copyright 2026 TracePilot contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { spawn } from 'node:child_process';
import { phoenixStatus, readConfig, redact } from '../lib/tracepilot-common.mjs';

const config = await readConfig();
const status = phoenixStatus(config);

if (process.argv.includes('--doctor')) {
  process.stdout.write(`${JSON.stringify(status, null, 2)}\n`);
  process.exitCode = status.ok ? 0 : 0;
} else if (!status.ok) {
  process.stderr.write(
    `TracePilot Phoenix MCP is not configured. Missing: ${status.missing.join(', ')}\n`,
  );
  process.exitCode = 1;
} else {
  const packageSpec =
    config.TRACEPILOT_PHOENIX_MCP_PACKAGE || '@arizeai/phoenix-mcp@4.0.13';
  const child = spawn('npx', ['-y', packageSpec], {
    env: {
      ...process.env,
      PHOENIX_API_KEY: config.PHOENIX_API_KEY,
      PHOENIX_HOST: status.phoenixHost || config.PHOENIX_HOST,
      PHOENIX_PROJECT: config.PHOENIX_PROJECT,
    },
    shell: process.platform === 'win32',
    stdio: 'inherit',
    windowsHide: true,
  });
  child.on('error', (error) => {
    process.stderr.write(`TracePilot Phoenix MCP failed: ${redact(String(error))}\n`);
    process.exitCode = 1;
  });
  child.on('exit', (code) => {
    process.exitCode = code ?? 1;
  });
}
