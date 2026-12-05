#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SKILL_NAME = 'forgecore-engineering-engine';
const SOURCE_ROOT = path.resolve(__dirname, '..');
const HOME = os.homedir();

// 16 universal AI coding agent skill directories
const PLATFORMS = [
  { id: 'antigravity', name: 'Google Antigravity', dir: path.join(HOME, '.gemini', 'config', 'skills', SKILL_NAME) },
  { id: 'gemini-cli', name: 'Gemini CLI', dir: path.join(HOME, '.gemini', 'skills', SKILL_NAME) },
  { id: 'claude-code', name: 'Claude Code', dir: path.join(HOME, '.claude', 'skills', SKILL_NAME) },
  { id: 'codex', name: 'OpenAI Codex', dir: path.join(HOME, '.codex', 'skills', SKILL_NAME) },
  { id: 'cursor', name: 'Cursor', dir: path.join(HOME, '.cursor', 'skills', SKILL_NAME) },
  { id: 'windsurf', name: 'Windsurf', dir: path.join(HOME, '.codeium', 'windsurf', 'skills', SKILL_NAME) },
  { id: 'cline', name: 'Cline', dir: path.join(HOME, '.cline', 'skills', SKILL_NAME) },
  { id: 'roo-code', name: 'Roo Code', dir: path.join(HOME, '.roo', 'skills', SKILL_NAME) },
  { id: 'copilot', name: 'GitHub Copilot', dir: path.join(HOME, '.copilot', 'skills', SKILL_NAME) },
  { id: 'opencode', name: 'OpenCode', dir: path.join(HOME, '.config', 'opencode', 'skills', SKILL_NAME) },
  { id: 'kiro', name: 'Kiro', dir: path.join(HOME, '.kiro', 'skills', SKILL_NAME) },
  { id: 'continue', name: 'Continue', dir: path.join(HOME, '.continue', 'skills', SKILL_NAME) },
  { id: 'trae', name: 'Trae', dir: path.join(HOME, '.trae', 'skills', SKILL_NAME) },
  { id: 'goose', name: 'Goose', dir: path.join(HOME, '.config', 'goose', 'skills', SKILL_NAME) },
  { id: 'augment', name: 'Augment', dir: path.join(HOME, '.augment', 'skills', SKILL_NAME) },
  { id: 'amp', name: 'Amp', dir: path.join(HOME, '.config', 'agents', 'skills', SKILL_NAME) },
];

const COPY_ITEMS = ['SKILL.md', 'AGENTS.md', 'README.md', 'README.ar.md', 'LICENSE', 'package.json', 'assets', 'references', 'engine', 'scripts'];

function copySkillTo(targetDir) {
  fs.mkdirSync(targetDir, { recursive: true });
  for (const item of COPY_ITEMS) {
    const src = path.join(SOURCE_ROOT, item);
    if (!fs.existsSync(src)) continue;
    const dst = path.join(targetDir, item);
    fs.cpSync(src, dst, { recursive: true, force: true });
  }
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const opts = { all: false, uninstall: false, status: false, platform: null, json: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--all') opts.all = true;
    else if (a === '--uninstall') opts.uninstall = true;
    else if (a === '--status') opts.status = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--platform' && args[i + 1]) { opts.platform = args[++i]; }
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv);
  const selected = opts.platform
    ? PLATFORMS.filter(p => p.id === opts.platform)
    : opts.all
      ? PLATFORMS
      : [PLATFORMS[0]];

  if (selected.length === 0) {
    console.error(`Unknown platform '${opts.platform}'. Available: ${PLATFORMS.map(p => p.id).join(', ')}`);
    process.exit(1);
  }

  if (opts.status) {
    const report = PLATFORMS.map(p => ({
      id: p.id,
      name: p.name,
      installed: fs.existsSync(path.join(p.dir, 'SKILL.md')),
      path: p.dir.replace(/\\/g, '/'),
    }));
    if (opts.json) console.log(JSON.stringify(report, null, 2));
    else {
      console.log(`[ForgeCore Installer Status] (${report.filter(r => r.installed).length}/${report.length} installed)`);
      for (const r of report) console.log(`  [${r.installed ? 'INSTALLED' : '   ---   '}] ${r.id.padEnd(13)} -> ${r.path}`);
    }
    return;
  }

  const results = [];
  for (const p of selected) {
    try {
      if (opts.uninstall) {
        if (fs.existsSync(p.dir)) fs.rmSync(p.dir, { recursive: true, force: true });
        results.push({ id: p.id, name: p.name, ok: true, action: 'uninstalled', path: p.dir.replace(/\\/g, '/') });
      } else {
        copySkillTo(p.dir);
        results.push({ id: p.id, name: p.name, ok: true, action: 'installed', path: p.dir.replace(/\\/g, '/') });
      }
    } catch (err) {
      results.push({ id: p.id, name: p.name, ok: false, error: err.message, path: p.dir.replace(/\\/g, '/') });
    }
  }

  const failed = results.filter(r => !r.ok);
  if (opts.json) {
    console.log(JSON.stringify({ ok: failed.length === 0, count: results.length, failed: failed.length, results }, null, 2));
  } else {
    const verb = opts.uninstall ? 'Uninstalled' : 'Installed';
    console.log(`[ForgeCore] ${verb} ${results.length - failed.length}/${results.length} platform(s):`);
    for (const r of results) {
      console.log(`  [${r.ok ? 'OK' : 'ERR'}] ${r.id.padEnd(13)} -> ${r.path}${r.error ? ` (${r.error})` : ''}`);
    }
  }
  if (failed.length > 0) process.exit(1);
}

main();
