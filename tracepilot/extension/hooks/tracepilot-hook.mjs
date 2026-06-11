#!/usr/bin/env node
/**
 * @license
 * Copyright 2026 TracePilot contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { readStdinJson, redact, writeHookLog } from '../lib/tracepilot-common.mjs';

try {
  const input = await readStdinJson();
  await writeHookLog(input);
  process.stdout.write(
    `${JSON.stringify({
      suppressOutput: true,
    })}\n`,
  );
} catch (error) {
  process.stderr.write(`TracePilot hook warning: ${redact(String(error))}\n`);
  process.stdout.write(`${JSON.stringify({ suppressOutput: true })}\n`);
}
