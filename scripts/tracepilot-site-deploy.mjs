#!/usr/bin/env node
/**
 * @license
 * Copyright 2026 TracePilot contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const argv = process.argv.slice(2);
const project = requiredArg(argv, '--project');
const region = getArgValue(argv, '--region') || 'asia-south1';
const service = getArgValue(argv, '--service') || 'tracepilot';
const image =
  getArgValue(argv, '--image') ||
  `gcr.io/${project}/${service}:static-${new Date().toISOString().replace(/[:.]/g, '-')}`;
const dryRun = argv.includes('--dry-run');

const buildConfig = [
  'steps:',
  '- name: gcr.io/cloud-builders/docker',
  '  args:',
  '  - build',
  '  - -f',
  '  - Dockerfile.tracepilot-site',
  '  - -t',
  `  - ${image}`,
  '  - .',
  'images:',
  `- ${image}`,
  '',
].join('\n');

const commands = [
  [
    'gcloud',
    [
      'builds',
      'submit',
      '--project',
      project,
      '--config',
      '<generated-cloudbuild-static-site.yaml>',
      '.',
    ],
  ],
  [
    'gcloud',
    [
      'run',
      'deploy',
      service,
      '--project',
      project,
      '--region',
      region,
      '--image',
      image,
      '--allow-unauthenticated',
      '--min-instances',
      '0',
      '--max-instances',
      '1',
      '--cpu',
      '1',
      '--memory',
      '256Mi',
      '--set-env-vars',
      'NODE_ENV=production',
    ],
  ],
];

if (dryRun) {
  console.log('TracePilot static Cloud Run deploy dry run');
  console.log(buildConfig);
  for (const [command, args] of commands) {
    console.log(formatCommand(command, args));
  }
  process.exit(0);
}

const tempDir = mkdtempSync(path.join(tmpdir(), 'tracepilot-cloudbuild-'));
const configPath = path.join(tempDir, 'cloudbuild.tracepilot-site.yaml');
writeFileSync(configPath, buildConfig, 'utf8');

run('gcloud', [
  'builds',
  'submit',
  '--project',
  project,
  '--config',
  configPath,
  '.',
]);
run('gcloud', commands[1][1]);
console.log(`TracePilot static site deployed to Cloud Run service ${service}.`);

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function requiredArg(args, name) {
  const value = getArgValue(args, name);
  if (!value) {
    console.error(`Missing ${name}.`);
    process.exit(1);
  }
  return value;
}

function getArgValue(args, name) {
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === name) return args[index + 1];
    if (arg.startsWith(`${name}=`)) return arg.slice(name.length + 1);
  }
  return undefined;
}

function formatCommand(command, args) {
  return [command, ...args].join(' ');
}
