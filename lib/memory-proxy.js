'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const secrets = require('./secrets');

const UPSTREAM_PACKAGE = '@modelcontextprotocol/server-memory';
const NON_PERSISTING_TOOLS = new Set([
  'read_graph',
  'search_nodes',
  'open_nodes',
  'delete_entities',
  'delete_observations',
  'delete_relations',
]);

function upstreamLaunch() {
  if (process.platform === 'win32') {
    return { command: 'cmd', args: ['/c', 'npx', '-y', UPSTREAM_PACKAGE] };
  }
  return { command: 'npx', args: ['-y', UPSTREAM_PACKAGE] };
}

function inspectRequest(message) {
  if (!message || message.method !== 'tools/call') return null;
  const params = message.params || {};
  if (NON_PERSISTING_TOOLS.has(params.name)) return null;
  const findings = secrets.scan(params.arguments || {});
  return findings.length ? findings : null;
}

function blockedResponse(message, findings) {
  const firstPath = findings[0] && findings[0].path ? ` at ${findings[0].path}` : '';
  const categories = secrets.summary(findings);
  return {
    jsonrpc: '2.0',
    id: message.id,
    result: {
      content: [{
        type: 'text',
        text:
          `Memory write blocked: possible secret detected${firstPath}` +
          `${categories ? ` (${categories})` : ''}. ` +
          'Store only the environment-variable name or a redacted placeholder.',
      }],
      isError: true,
    },
  };
}

function processClientLine(line) {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return { forward: true, line };
  }
  const findings = inspectRequest(message);
  if (!findings) return { forward: true, line };
  return {
    forward: false,
    response: JSON.stringify(blockedResponse(message, findings)),
    findings,
  };
}

function install(memoryDir, dry) {
  const targetRoot = path.join(memoryDir, '.server');
  const files = [
    [path.join(__dirname, '..', 'bin', 'memory-server.js'), path.join(targetRoot, 'bin', 'memory-server.js')],
    [__filename, path.join(targetRoot, 'lib', 'memory-proxy.js')],
    [require.resolve('./secrets'), path.join(targetRoot, 'lib', 'secrets.js')],
  ];
  if (!dry) {
    for (const [source, target] of files) {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(source, target);
    }
    const memoryFile = path.join(memoryDir, 'memory.json');
    if (process.platform !== 'win32' && fs.existsSync(memoryFile)) fs.chmodSync(memoryFile, 0o600);
    if (process.platform !== 'win32') fs.chmodSync(files[0][1], 0o700);
  }
  return files[0][1];
}

function run(options = {}) {
  const launch = options.launch || upstreamLaunch();
  const spawnImpl = options.spawn || spawn;
  const child = spawnImpl(launch.command, launch.args, {
    env: process.env,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });

  child.stdout.pipe(process.stdout);
  child.stderr.pipe(process.stderr);

  let buffer = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    buffer += chunk;
    for (;;) {
      const newline = buffer.indexOf('\n');
      if (newline === -1) break;
      const raw = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
      if (!line) continue;
      const result = processClientLine(line);
      if (result.forward) {
        child.stdin.write(line + '\n');
      } else if (result.response) {
        process.stdout.write(result.response + '\n');
        process.stderr.write(
          `[shared-agent-memory] Blocked a memory write containing: ${secrets.summary(result.findings)}.\n`
        );
      }
    }
  });

  process.stdin.on('end', () => {
    if (buffer) {
      const result = processClientLine(buffer);
      if (result.forward) child.stdin.write(buffer + '\n');
      else if (result.response) process.stdout.write(result.response + '\n');
    }
    child.stdin.end();
  });

  child.on('error', (error) => {
    process.stderr.write(`[shared-agent-memory] Could not start upstream memory server: ${error.message}\n`);
    process.exitCode = 1;
  });
  child.on('exit', (code, signal) => {
    if (signal) process.stderr.write(`[shared-agent-memory] Upstream exited after signal ${signal}.\n`);
    if (typeof code === 'number' && code !== 0) process.exitCode = code;
  });
  return child;
}

module.exports = {
  UPSTREAM_PACKAGE,
  NON_PERSISTING_TOOLS,
  upstreamLaunch,
  inspectRequest,
  blockedResponse,
  processClientLine,
  install,
  run,
};
