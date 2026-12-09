// server/scripts/devMern.js — Start Express backend + Vite React frontend concurrently
'use strict';

const { spawn } = require('child_process');
const path = require('path');

const rootDir = path.resolve(__dirname, '../..');
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const serverProc = spawn(npmCmd, ['run', 'dev'], {
  cwd: rootDir,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

const frontendProc = spawn(npmCmd, ['--prefix', 'frontend', 'run', 'dev'], {
  cwd: rootDir,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

function shutdown() {
  if (!serverProc.killed) serverProc.kill();
  if (!frontendProc.killed) frontendProc.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

serverProc.on('exit', (code) => {
  if (code !== null && code !== 0) shutdown();
});

frontendProc.on('exit', (code) => {
  if (code !== null && code !== 0) shutdown();
});
