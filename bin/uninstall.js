#!/usr/bin/env node
/**
 * Uninstall script for claude-persistent-memory
 * Removes MCP config, hooks, and config file. Does NOT delete .claude-memory/ data.
 * Background services (launchd/systemd) are kept since they are shared across projects.
 */

const fs = require('fs');
const path = require('path');

const PROJECT_ROOT = process.env.INIT_CWD || process.cwd();
const CONFIG_FILE = path.join(PROJECT_ROOT, '.claude-memory.config.js');
const MCP_FILE = path.join(PROJECT_ROOT, '.mcp.json');
const SETTINGS_FILE = path.join(PROJECT_ROOT, '.claude', 'settings.json');

const PREFIX = '\x1b[36m[claude-memory]\x1b[0m';
function log(msg) { console.log(`${PREFIX} ${msg}`); }
function ok(msg) { console.log(`${PREFIX} \x1b[32m${msg}\x1b[0m`); }
function warn(msg) { console.log(`${PREFIX} \x1b[33m${msg}\x1b[0m`); }

// ── [1/4] Remove launchd / systemd services ─────────────────────────────────
function removeServices() {
  log('[1/4] Removing background services ...');

  if (process.platform === 'darwin') {
    const agentsDir = path.join(process.env.HOME, 'Library', 'LaunchAgents');
    const labels = ['com.claude-memory.embedding-server', 'com.claude-memory.llm-server'];
    for (const label of labels) {
      const plist = path.join(agentsDir, `${label}.plist`);
      if (fs.existsSync(plist)) {
        try { require('child_process').execSync(`launchctl unload ${plist}`, { stdio: 'ignore' }); } catch {}
        fs.unlinkSync(plist);
        ok(`  Removed ${label}`);
      }
    }
  } else if (process.platform === 'linux') {
    const names = ['claude-memory-embedding', 'claude-memory-llm'];
    const unitDir = path.join(process.env.HOME, '.config', 'systemd', 'user');
    for (const name of names) {
      try { require('child_process').execSync(`systemctl --user disable --now ${name}`, { stdio: 'ignore' }); } catch {}
      const unit = path.join(unitDir, `${name}.service`);
      if (fs.existsSync(unit)) { fs.unlinkSync(unit); ok(`  Removed ${name}`); }
    }
    try { require('child_process').execSync(`systemctl --user daemon-reload`, { stdio: 'ignore' }); } catch {}
  }
}

// ── [1/3] Remove MCP entry ──────────────────────────────────────────────────
function removeMCP() {
  log('[1/3] Cleaning .mcp.json ...');
  try {
    const data = JSON.parse(fs.readFileSync(MCP_FILE, 'utf8'));
    if (data.mcpServers && data.mcpServers.memory) {
      delete data.mcpServers.memory;
      if (Object.keys(data.mcpServers).length === 0) {
        fs.unlinkSync(MCP_FILE);
        ok('  Removed .mcp.json (was empty).');
      } else {
        fs.writeFileSync(MCP_FILE, JSON.stringify(data, null, 2) + '\n');
        ok('  Removed memory entry from .mcp.json.');
      }
    }
  } catch {
    log('  .mcp.json not found, skipping.');
  }
}

// ── [2/3] Remove hooks ──────────────────────────────────────────────────────
function removeHooks() {
  log('[2/3] Cleaning .claude/settings.json hooks ...');
  try {
    const data = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    if (!data.hooks) { log('  No hooks found.'); return; }

    const hookFiles = [
      'user-prompt-hook.js', 'pre-tool-memory-hook.js', 'post-tool-memory-hook.js',
      'pre-compact-hook.js', 'session-end-hook.js',
    ];

    let removed = 0;
    for (const event of Object.keys(data.hooks)) {
      const before = data.hooks[event].length;
      data.hooks[event] = data.hooks[event].filter(
        h => !hookFiles.some(f =>
          (h.hooks && h.hooks.some(hh => hh.command && hh.command.includes(f))) ||
          (h.command && h.command.includes(f))
        )
      );
      removed += before - data.hooks[event].length;
      if (data.hooks[event].length === 0) delete data.hooks[event];
    }
    if (Object.keys(data.hooks).length === 0) delete data.hooks;

    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(data, null, 2) + '\n');
    ok(`  Removed ${removed} hooks.`);
  } catch {
    log('  settings.json not found, skipping.');
  }
}

// ── [3/3] Remove config ─────────────────────────────────────────────────────
function removeConfig() {
  log('[3/3] Removing config ...');
  if (fs.existsSync(CONFIG_FILE)) {
    fs.unlinkSync(CONFIG_FILE);
    ok('  Removed .claude-memory.config.js');
  }
}

// ── Main ────────────────────────────────────────────────────────────────────
console.log('');
log('Uninstalling claude-persistent-memory ...');
console.log('');

removeMCP();
removeHooks();
removeConfig();

console.log('');
warn('Data directory .claude-memory/ was NOT deleted.');
warn('Remove it manually if you no longer need the memory database:');
warn(`  rm -rf ${path.join(PROJECT_ROOT, '.claude-memory')}`);
console.log('');
ok('Uninstall complete.');
console.log('');
