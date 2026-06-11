#!/usr/bin/env node
/**
 * @license
 * Copyright 2026 TracePilot contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { existsSync } from 'node:fs';
import {
  configPath,
  exportProof,
  listSessions,
  phoenixStatus,
  readConfig,
  readSessionEvents,
  redact,
  tracepilotHome,
} from '../lib/tracepilot-common.mjs';

const [command = 'status', ...args] = process.argv.slice(2);

try {
  if (command === 'doctor' || command === 'status') {
    await printStatus(command === 'doctor');
  } else if (command === 'logs') {
    await printLogs();
  } else if (command === 'export-proof') {
    await printProof(args);
  } else {
    process.stderr.write(
      'Usage: tracepilot-command.mjs doctor|status|logs|export-proof [--session SESSION]\n',
    );
    process.exitCode = 1;
  }
} catch (error) {
  process.stderr.write(`TracePilot command failed: ${redact(String(error))}\n`);
  process.exitCode = 1;
}

async function printStatus(verbose) {
  const config = await readConfig();
  const phoenix = phoenixStatus(config);
  const sessions = await listSessions();
  const status = {
    ok: phoenix.ok,
    tracepilotHome: tracepilotHome(),
    configPresent: existsSync(configPath()),
    phoenix: {
      configured: phoenix.ok,
      missing: phoenix.missing,
      host: phoenix.phoenixHost,
      project: phoenix.project,
      mcpPackage: phoenix.mcpPackage,
    },
    sessionCount: sessions.length,
    latestSession: sessions.at(-1),
  };
  if (verbose) {
    process.stdout.write(`${JSON.stringify(status, null, 2)}\n`);
  } else {
    process.stdout.write(
      `TracePilot ${status.ok ? 'ready' : 'needs configuration'}; sessions=${status.sessionCount}; config=${status.configPresent}\n`,
    );
  }
}

async function printLogs() {
  const sessions = await listSessions();
  if (sessions.length === 0) {
    process.stdout.write('TracePilot logs: no sessions found.\n');
    return;
  }
  for (const session of sessions.slice(-10)) {
    const events = await readSessionEvents(session);
    process.stdout.write(`${session}: ${events.length} event(s)\n`);
  }
}

async function printProof(args) {
  const sessionArg = getArg(args, '--session');
  const sessions = await listSessions();
  const session = sessionArg || sessions.at(-1);
  if (!session) {
    throw new Error('No TracePilot session logs are available to export.');
  }
  const { outputPath } = await exportProof(session);
  process.stdout.write(`TracePilot proof export: ${outputPath}\n`);
}

function getArg(args, name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}
