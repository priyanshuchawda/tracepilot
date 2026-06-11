/**
 * @license
 * Copyright 2026 TracePilot contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { createHash } from 'node:crypto';
import { appendFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const REDACTED = '[REDACTED]';

const secretPatterns = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /AIza[0-9A-Za-z_-]{20,}/g,
  /sk-(?:proj-)?[0-9A-Za-z_-]{20,}/g,
  /ghp_[0-9A-Za-z_]{20,}/g,
  /github_pat_[0-9A-Za-z_]{20,}/g,
  /Bearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /Authorization\s*:\s*(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi,
  /\bDATABASE_URL\s*=\s*("[^"]*"|'[^']*'|[^\s,;&]+)/gi,
  /\b([A-Z0-9_.-]*(?:password|passwd|api[_-]?key|access[_-]?key(?:[_-]?id)?|secret(?:[_-]?key)?|client[_-]?secret|private[_-]?key|refresh[_-]?token|session[_-]?token|token|webhook[_-]?url)[A-Z0-9_.-]*)(\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;&]+)/gi,
];

export function redact(value) {
  let text = typeof value === 'string' ? value : JSON.stringify(value ?? null);
  for (const pattern of secretPatterns) {
    text = text.replace(pattern, (match, key, separator) => {
      if (typeof key === 'string' && typeof separator === 'string') {
        return `${key}${separator}${REDACTED}`;
      }
      if (/^Authorization\s*:/i.test(match)) {
        return `Authorization: ${REDACTED}`;
      }
      if (/^Bearer\s+/i.test(match)) {
        return `Bearer ${REDACTED}`;
      }
      if (/^DATABASE_URL\s*=/i.test(match)) {
        return `DATABASE_URL=${REDACTED}`;
      }
      return REDACTED;
    });
  }
  for (const name of sensitiveEnvNames()) {
    const secret = process.env[name];
    if (typeof secret === 'string' && secret.length >= 8) {
      text = text.split(secret).join(REDACTED);
    }
  }
  return text;
}

export function tracepilotHome(env = process.env) {
  if (nonEmpty(env.TRACEPILOT_HOME)) {
    return env.TRACEPILOT_HOME;
  }
  return path.join(env.USERPROFILE || env.HOME || process.cwd(), '.tracepilot');
}

export function configPath(env = process.env) {
  return path.join(tracepilotHome(env), 'config.json');
}

export async function readConfig(env = process.env) {
  const file = configPath(env);
  const fromFile = existsSync(file)
    ? JSON.parse(await readFile(file, 'utf8'))
    : {};
  return {
    ...fromFile,
    PHOENIX_API_KEY: env.PHOENIX_API_KEY || fromFile.PHOENIX_API_KEY || '',
    PHOENIX_HOST: env.PHOENIX_HOST || fromFile.PHOENIX_HOST || '',
    PHOENIX_BASE_URL:
      env.PHOENIX_BASE_URL || fromFile.PHOENIX_BASE_URL || '',
    PHOENIX_COLLECTOR_ENDPOINT:
      env.PHOENIX_COLLECTOR_ENDPOINT ||
      fromFile.PHOENIX_COLLECTOR_ENDPOINT ||
      '',
    PHOENIX_PROJECT:
      env.PHOENIX_PROJECT || fromFile.PHOENIX_PROJECT || '',
    TRACEPILOT_PHOENIX_MCP_PACKAGE:
      env.TRACEPILOT_PHOENIX_MCP_PACKAGE ||
      fromFile.TRACEPILOT_PHOENIX_MCP_PACKAGE ||
      '@arizeai/phoenix-mcp@4.0.13',
  };
}

export function phoenixStatus(config) {
  const missing = [];
  if (!nonEmpty(config.PHOENIX_API_KEY)) missing.push('PHOENIX_API_KEY');
  if (!nonEmpty(config.PHOENIX_PROJECT)) missing.push('PHOENIX_PROJECT');
  if (
    !nonEmpty(config.PHOENIX_HOST) &&
    !nonEmpty(config.PHOENIX_BASE_URL) &&
    !nonEmpty(config.PHOENIX_COLLECTOR_ENDPOINT)
  ) {
    missing.push('PHOENIX_HOST');
  }
  return {
    ok: missing.length === 0,
    missing,
    phoenixHost: normalizePhoenixUrl(
      config.PHOENIX_HOST ||
        config.PHOENIX_BASE_URL ||
        config.PHOENIX_COLLECTOR_ENDPOINT,
    ),
    project: config.PHOENIX_PROJECT || undefined,
    mcpPackage:
      config.TRACEPILOT_PHOENIX_MCP_PACKAGE || '@arizeai/phoenix-mcp@4.0.13',
  };
}

export function normalizePhoenixUrl(value) {
  const trimmed = String(value || '').trim().replace(/\/+$/, '');
  if (!trimmed || /YOUR_|example/i.test(trimmed)) return undefined;
  try {
    const url = new URL(trimmed);
    url.search = '';
    url.hash = '';
    url.pathname = url.pathname
      .replace(/\/+$/, '')
      .replace(/\/v1\/traces$/i, '')
      .replace(/\/v1$/i, '');
    return url.toString().replace(/\/+$/, '');
  } catch {
    return undefined;
  }
}

export async function readStdinJson() {
  let text = '';
  for await (const chunk of process.stdin) {
    text += chunk.toString();
  }
  return text.trim() ? JSON.parse(text) : {};
}

export async function writeHookLog(input, env = process.env) {
  const sessionId = safeId(input.session_id || 'unknown-session');
  const event = String(input.hook_event_name || 'unknown');
  const record = {
    at: input.timestamp || new Date().toISOString(),
    sessionId,
    event,
    cwd: redact(String(input.cwd || '')),
    toolName: typeof input.tool_name === 'string' ? input.tool_name : undefined,
    status: statusFromInput(input),
    inputSha256: sha256(redact(input)),
    summary: summarizeInput(input),
  };
  const logDir = path.join(tracepilotHome(env), 'logs');
  await mkdir(logDir, { recursive: true });
  await appendFile(
    path.join(logDir, `${sessionId}.jsonl`),
    `${JSON.stringify(record)}\n`,
    'utf8',
  );
  return record;
}

export async function listSessions(env = process.env) {
  const logDir = path.join(tracepilotHome(env), 'logs');
  if (!existsSync(logDir)) return [];
  const files = (await readdir(logDir)).filter((file) => file.endsWith('.jsonl'));
  return files.map((file) => file.replace(/\.jsonl$/, '')).sort();
}

export async function readSessionEvents(sessionId, env = process.env) {
  const file = path.join(tracepilotHome(env), 'logs', `${safeId(sessionId)}.jsonl`);
  if (!existsSync(file)) return [];
  const text = await readFile(file, 'utf8');
  return text
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

export async function exportProof(sessionId, env = process.env) {
  const events = await readSessionEvents(sessionId, env);
  const proof = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    sessionId,
    proofLevel: 'local_tracepilot_logs',
    strictLiveProof: false,
    eventCount: events.length,
    events,
  };
  const proofDir = path.join(tracepilotHome(env), 'proof');
  await mkdir(proofDir, { recursive: true });
  const outputPath = path.join(proofDir, `${safeId(sessionId)}.json`);
  await writeFile(outputPath, `${JSON.stringify(proof, null, 2)}\n`, 'utf8');
  return { outputPath, proof };
}

function summarizeInput(input) {
  const safe = input && typeof input === 'object' ? input : {};
  if (typeof safe.prompt === 'string') {
    return truncate(safe.prompt);
  }
  if (safe.tool_input) {
    return truncate(JSON.stringify(safe.tool_input));
  }
  if (safe.prompt_response) {
    return truncate(safe.prompt_response);
  }
  return truncate(JSON.stringify(safe));
}

function statusFromInput(input) {
  if (input.tool_response && typeof input.tool_response === 'object') {
    return input.tool_response.error ? 'error' : 'ok';
  }
  return 'ok';
}

function truncate(value, length = 500) {
  const text = redact(String(value || ''));
  return text.length > length ? `${text.slice(0, length)}...[TRUNCATED]` : text;
}

function safeId(value) {
  return String(value).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120);
}

function sha256(value) {
  return createHash('sha256').update(redact(value)).digest('hex');
}

function nonEmpty(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function sensitiveEnvNames() {
  return Object.keys(process.env).filter((name) =>
    /key|token|secret|password|authorization/i.test(name),
  );
}
