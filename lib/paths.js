'use strict';

const os = require('os');
const path = require('path');

// Allow overriding the home directory (used by tests and power users who keep
// their agent configs somewhere non-standard).
function home() {
  return process.env.SHARED_AGENT_MEMORY_HOME || os.homedir();
}

const serverPackage = '@modelcontextprotocol/server-memory';
const guardEntryName = 'memory-server.js';

function guardEntry(memoryFile) {
  return path.join(path.dirname(memoryFile), '.server', 'bin', guardEntryName);
}

// Launch the locally installed guard. It starts the official memory server only
// after placing a secret scanner in front of mutating MCP calls.
function serverLaunch(memoryFile) {
  return { command: process.execPath, args: [guardEntry(memoryFile)] };
}

function ownsMemoryLaunch(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value || {});
  return text.includes(serverPackage) || text.includes(guardEntryName);
}

function guardedMemoryLaunch(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value || {});
  return text.includes(guardEntryName) && text.includes('.server');
}

module.exports = {
  home,
  serverPackage,
  guardEntryName,
  guardEntry,
  serverLaunch,
  ownsMemoryLaunch,
  guardedMemoryLaunch,
  defaultMemoryDir: () => path.join(home(), '.agent-memory'),
  memoryFile: (memoryDir) => path.join(memoryDir, 'memory.json'),

  // Claude Code
  claudeDir: () => path.join(home(), '.claude'),
  claudeConfigFile: () => path.join(home(), '.claude.json'),
  claudeSettingsFile: () => path.join(home(), '.claude', 'settings.json'),
  claudeInstructionsFile: () => path.join(home(), '.claude', 'CLAUDE.md'),

  // Codex CLI
  codexDir: () => path.join(home(), '.codex'),
  codexConfigFile: () => path.join(home(), '.codex', 'config.toml'),
  codexInstructionsFile: () => path.join(home(), '.codex', 'AGENTS.md'),
};
