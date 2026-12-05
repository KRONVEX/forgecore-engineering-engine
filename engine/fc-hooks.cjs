'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  toPosix,
  isoNow,
  ensureDir,
  readJson,
  writeJson,
  getStateDir,
} = require('./utils.cjs');
const { readCheckpoint, createCheckpoint } = require('./ledger.cjs');
const { checkConfigEdit, checkBashBypass, runGuard } = require('./guards.cjs');
const { auditCode } = require('./verify-audit.cjs');

function getProfile() {
  const raw = String(process.env.FORGECORE_PROFILE || 'standard').toLowerCase().trim();
  if (raw === 'minimal' || raw === 'standard' || raw === 'strict') return raw;
  return 'standard';
}

function getDisabledHooks() {
  return new Set(
    String(process.env.FORGECORE_DISABLED_HOOKS || '')
      .split(',')
      .map(s => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

function extractEditedPath(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const input = payload.tool_input || payload.input || payload.arguments || payload;
  return input.file_path || input.filePath || input.Path || input.path || input.target_file || null;
}

function extractCommand(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const input = payload.tool_input || payload.input || payload.arguments || payload;
  return input.command || input.CommandLine || input.cmd || null;
}

function handleHook(eventName, payload = {}, opts = {}) {
  const cwd = opts.cwd || payload.cwd || process.cwd();
  const profile = opts.profile || getProfile();
  const disabled = getDisabledHooks();
  const dryRun = Boolean(opts.dryRun);
  const event = String(eventName || '').trim();

  try {
    const { info, worktreeDir } = getStateDir(cwd);
    const dirtyPath = path.join(worktreeDir, 'dirty-files.json');

    // 1. SessionStart — surface worktree & checkpoint context
    if (/^sessionstart$/i.test(event)) {
      const cp = readCheckpoint(cwd);
      const summary = cp
        ? `ForgeCore active on \`${info.branch}\` (${info.worktreeId}). Last checkpoint: ${cp.ts}${cp.activeTask ? ` | Task ${cp.activeTask.id} (${cp.activeTask.status})` : ''}.`
        : `ForgeCore active on \`${info.branch}\` (${info.worktreeId}). Profile: ${profile}.`;
      return {
        exitCode: 0,
        decision: 'allow',
        event,
        profile,
        message: summary,
        worktree: info,
      };
    }

    // 2. PreToolUse — deterministic config-protection & hook-bypass guard
    if (/^pretooluse$/i.test(event)) {
      const toolName = String(payload.tool_name || payload.toolName || payload.tool || '');
      const cmd = extractCommand(payload);
      const filePath = extractEditedPath(payload);

      // Shell bypass guard (active in minimal, standard, strict)
      if (cmd && !disabled.has('bash-bypass-guard')) {
        const bashRes = checkBashBypass(cmd);
        if (!bashRes.allowed) {
          return {
            exitCode: dryRun ? 0 : 2,
            decision: 'block',
            dryRun,
            event,
            profile,
            code: bashRes.violations[0].code,
            reason: bashRes.violations.map(v => v.message).join(' '),
            violations: bashRes.violations,
          };
        }
      }

      // Config protection guard (active in standard, strict)
      const isEditTool = !toolName || /(write|edit|patch|replace|multi)/i.test(toolName);
      if (filePath && isEditTool && profile !== 'minimal' && !disabled.has('config-guard')) {
        const cfgRes = checkConfigEdit(filePath, info.root);
        if (!cfgRes.allowed) {
          return {
            exitCode: dryRun ? 0 : 2,
            decision: 'block',
            dryRun,
            event,
            profile,
            code: cfgRes.code,
            reason: cfgRes.reason,
            file: cfgRes.file,
          };
        }
      }

      return { exitCode: 0, decision: 'allow', dryRun, event, profile };
    }

    // 3. PostToolUse — ultra-fast O(1) dirty-file accumulator (no slow checks per edit!)
    if (/^posttooluse$/i.test(event)) {
      const filePath = extractEditedPath(payload);
      if (!filePath || profile === 'minimal' || disabled.has('dirty-accumulator')) {
        return { exitCode: 0, decision: 'allow', dryRun, event, profile, accumulated: false };
      }
      const abs = path.isAbsolute(filePath) ? filePath : path.resolve(info.root, filePath);
      const rel = toPosix(path.relative(info.root, abs));
      if (!dryRun) {
        ensureDir(worktreeDir);
        const acc = readJson(dirtyPath, { files: [], updatedAt: isoNow() });
        const set = new Set(acc.files || []);
        set.add(rel);
        writeJson(dirtyPath, { files: [...set].sort(), updatedAt: isoNow() });
      }
      return { exitCode: 0, decision: 'allow', dryRun, event, profile, accumulated: true, file: rel };
    }

    // 4. Stop — single batched check across accumulated touched files
    if (/^stop$/i.test(event)) {
      if (profile === 'minimal' || disabled.has('stop-batch')) {
        return { exitCode: 0, decision: 'allow', dryRun, event, profile, checkedFiles: 0 };
      }
      const acc = readJson(dirtyPath, { files: [] });
      const files = (acc.files || []).filter(f => fs.existsSync(path.resolve(info.root, f)));
      if (files.length === 0) {
        return { exitCode: 0, decision: 'allow', dryRun, event, profile, checkedFiles: 0 };
      }

      const guardRes = runGuard(info.root, { files, strict: profile === 'strict' });
      const auditRes = (profile === 'strict' && !disabled.has('stop-audit'))
        ? auditCode(info.root, { files, strict: false })
        : null;

      const blocked = !guardRes.ok || (auditRes && !auditRes.ok);
      if (!blocked && !dryRun) {
        writeJson(dirtyPath, { files: [], updatedAt: isoNow() });
      }

      return {
        exitCode: 0, // Stop hooks report diagnostics without crashing the agent session
        decision: blocked ? 'warn' : 'allow',
        dryRun,
        event,
        profile,
        checkedFiles: files.length,
        files,
        guard: { ok: guardRes.ok, blockingCount: guardRes.blockingCount, findings: guardRes.findings.slice(0, 8) },
        audit: auditRes ? { ok: auditRes.ok, score: auditRes.score, blockingCount: auditRes.blockingCount, findings: auditRes.findings.slice(0, 8) } : null,
      };
    }

    // 5. PreCompact — auto-snapshot progress & worktree state
    if (/^precompact$/i.test(event)) {
      if (disabled.has('precompact-snapshot')) {
        return { exitCode: 0, decision: 'allow', dryRun, event, profile, snapshotted: false };
      }
      if (dryRun) {
        return { exitCode: 0, decision: 'allow', dryRun: true, event, profile, snapshotted: false };
      }
      const cp = createCheckpoint(info.root, { note: 'Auto-snapshot triggered by PreCompact hook' });
      return {
        exitCode: 0,
        decision: 'allow',
        event,
        profile,
        snapshotted: true,
        checkpointPath: toPosix(cp.checkpointPath),
      };
    }

    return { exitCode: 0, decision: 'allow', event, profile, note: `Unknown hook event '${event}' (fail-open)` };
  } catch (err) {
    // Fail-open guarantee: hook dispatcher must never lock out the user's editor
    return {
      exitCode: 0,
      decision: 'allow',
      failOpen: true,
      event,
      profile,
      warning: `ForgeCore hook fail-open: ${err && err.message ? err.message : String(err)}`,
    };
  }
}

function generateHooksConfig(cliAbsPath) {
  const cli = toPosix(cliAbsPath || path.resolve(__dirname, '..', 'scripts', 'cli.cjs'));
  const makeEntry = event => ({
    hooks: [{ type: 'command', command: `node "${cli}" hook ${event}` }],
  });
  return {
    hooks: {
      SessionStart: [makeEntry('SessionStart')],
      PreToolUse: [
        { matcher: 'Edit|Write|MultiEdit|Bash', hooks: [{ type: 'command', command: `node "${cli}" hook PreToolUse` }] },
      ],
      PostToolUse: [
        { matcher: 'Edit|Write|MultiEdit', hooks: [{ type: 'command', command: `node "${cli}" hook PostToolUse` }] },
      ],
      Stop: [makeEntry('Stop')],
      PreCompact: [makeEntry('PreCompact')],
    },
  };
}

module.exports = {
  getProfile,
  handleHook,
  generateHooksConfig,
};
