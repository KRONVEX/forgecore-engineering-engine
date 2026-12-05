'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  toPosix,
  isoNow,
  ensureDir,
  atomicWrite,
  readJson,
  writeJson,
  runGit,
  runShell,
  getStateDir,
} = require('./utils.cjs');

function initWorkspace(cwd = process.cwd()) {
  const { info, baseDir, worktreeDir } = getStateDir(cwd);
  ensureDir(baseDir);
  ensureDir(worktreeDir);
  ensureDir(path.join(baseDir, 'staging'));
  ensureDir(path.join(baseDir, 'rules'));
  ensureDir(path.join(baseDir, '.archive'));

  const created = [];
  const progressPath = path.join(baseDir, 'progress.md');
  if (!fs.existsSync(progressPath)) {
    const content = [
      '# ForgeCore Engineering Progress Ledger',
      '',
      `- **Repo Root**: \`${toPosix(info.root)}\``,
      `- **Branch**: \`${info.branch}\``,
      `- **Worktree ID**: \`${info.worktreeId}\` (linked worktree: \`${info.isWorktree}\`, submodule: \`${info.isSubmodule}\`)`,
      `- **Initialized**: ${isoNow()}`,
      '',
      '## Active Goal',
      '- (Set via `fc task-start` or `fc checkpoint`)',
      '',
      '## Rulings (Architectural & Scope Decisions)',
      '<!-- Format: Ruling: <decision> — <why> — <cost if wrong> -->',
      '',
      '## Slices & Verification Evidence',
      '',
    ].join('\n');
    atomicWrite(progressPath, content);
    created.push(toPosix(path.relative(info.root, progressPath)));
  }

  const constraintsPath = path.join(baseDir, 'CONSTRAINTS.md');
  if (!fs.existsSync(constraintsPath)) {
    const content = [
      '# ForgeCore Verification Constraints',
      '',
      'Ratchet these commands upward as the codebase grows. Never weaken a passing bar.',
      '',
      '- `check:fast`: targeted unit tests + incremental typecheck (<10s)',
      '- `check:task`: affected tests + lint + `fc guard` (<60s)',
      '- `check:full`: full build + types + lint + tests + `fc audit` + `fc contract-diff`',
      '',
    ].join('\n');
    atomicWrite(constraintsPath, content);
    created.push(toPosix(path.relative(info.root, constraintsPath)));
  }

  const telemetryPath = path.join(baseDir, 'telemetry.json');
  if (!fs.existsSync(telemetryPath)) {
    writeJson(telemetryPath, { totalOpportunities: 0, rules: {}, updatedAt: isoNow() });
    created.push(toPosix(path.relative(info.root, telemetryPath)));
  }

  return {
    ok: true,
    root: info.root,
    worktree: info,
    baseDir,
    worktreeDir,
    created,
  };
}

function planCheck(filePath) {
  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) {
    return {
      ok: false,
      score: 0,
      file: abs,
      errors: [`Plan/Spec file not found: ${abs}`],
      warnings: [],
      checks: {},
    };
  }

  const text = fs.readFileSync(abs, 'utf8');
  const lines = text.split(/\r?\n/);
  const errors = [];
  const warnings = [];

  const hasProblem = /^#{1,3}\s+.*(problem|goal|context|objective|summary|why)/im.test(text);
  const hasAcceptance = /^#{1,3}\s+.*(acceptance|criteria|success|requirements|expected)/im.test(text)
    || /^\s*[-*]\s+\[[ xX]\]/m.test(text);
  const hasFileOwnership = /^#{1,3}\s+.*(file|interface|ownership|scope|architecture|changes|slices)/im.test(text)
    && /`[^`\n]+\.[a-z0-9]{1,8}`/i.test(text);
  const hasVerification = /^#{1,3}\s+.*(verif|test|check|validation)/im.test(text)
    && (/`[^`\n]*(npm|pnpm|yarn|node|pytest|cargo|go test|jest|vitest|playwright|fc |make|mvn|gradle)[^`\n]*`/i.test(text)
      || /```(?:bash|sh|pwsh|powershell|shell)?[\s\S]+?```/i.test(text));
  const hasRollback = /^#{1,3}\s+.*(rollback|failure|risk|mitigation|fallback|migration)/im.test(text);
  const hasNonGoals = /(non-goal|out of scope|will not)/i.test(text);

  // Detect vague placeholders
  const placeholders = [];
  const placeholderRe = /\b(TBD|TODO|FIXME|TBA|coming soon|to be decided|placeholder)\b|\?\?\?/gi;
  lines.forEach((line, idx) => {
    // Ignore fenced code blocks if someone writes an example regex, still catch plain prose
    let m;
    while ((m = placeholderRe.exec(line)) !== null) {
      placeholders.push({ line: idx + 1, match: m[0] });
    }
  });

  if (!hasProblem) errors.push('Missing Problem/Goal section heading.');
  if (!hasAcceptance) errors.push('Missing Acceptance Criteria section or testable `- [ ]` checklist.');
  if (!hasFileOwnership) errors.push('Missing Interfaces/File Ownership with concrete file paths in backticks (e.g. `src/auth.ts`).');
  if (!hasVerification) errors.push('Missing Verification section with a concrete runnable command.');
  if (!hasRollback) errors.push('Missing Failure Modes / Rollback Plan section.');
  if (placeholders.length > 0) {
    errors.push(`Found ${placeholders.length} vague placeholder(s): ${placeholders.slice(0, 5).map(p => `L${p.line}("${p.match}")`).join(', ')}`);
  }
  if (!hasNonGoals) warnings.push('Consider adding explicit Non-Goals / Out-of-Scope boundaries to prevent scope creep.');
  if (lines.length < 12) warnings.push('Spec is very short (<12 lines); verify edge cases and interfaces are concrete.');

  let score = 100;
  score -= errors.length * 18;
  score -= warnings.length * 4;
  score = Math.max(0, Math.min(100, score));

  return {
    ok: errors.length === 0,
    score,
    file: toPosix(abs),
    checks: {
      hasProblem,
      hasAcceptance,
      hasFileOwnership,
      hasVerification,
      hasRollback,
      hasNonGoals,
      placeholderCount: placeholders.length,
    },
    errors,
    warnings,
  };
}

function appendProgress(cwd, block) {
  const { baseDir } = getStateDir(cwd);
  const progressPath = path.join(baseDir, 'progress.md');
  if (!fs.existsSync(progressPath)) {
    initWorkspace(cwd);
  }
  const existing = fs.readFileSync(progressPath, 'utf8');
  atomicWrite(progressPath, existing.trimEnd() + '\n\n' + block.trim() + '\n');
  return progressPath;
}

function incrementOpportunities(cwd) {
  const { baseDir } = getStateDir(cwd);
  const telemetryPath = path.join(baseDir, 'telemetry.json');
  const data = readJson(telemetryPath, { totalOpportunities: 0, rules: {}, updatedAt: isoNow() });
  data.totalOpportunities = (data.totalOpportunities || 0) + 1;
  data.updatedAt = isoNow();
  writeJson(telemetryPath, data);
  return data.totalOpportunities;
}

function taskStart(cwd, opts) {
  const { info, worktreeDir } = getStateDir(cwd);
  initWorkspace(cwd);
  const taskId = opts.id || `T-${Date.now().toString(36)}`;
  const statePath = path.join(worktreeDir, 'active-task.json');
  const task = {
    id: taskId,
    title: opts.title || 'Untitled engineering slice',
    tier: opts.tier || 'Tier 1',
    files: opts.files || [],
    startedAt: isoNow(),
    branch: info.branch,
    headAtStart: info.head,
    attempts: 0,
    status: 'in_progress',
  };
  writeJson(statePath, task);

  const entry = [
    `### [IN PROGRESS] ${task.id}: ${task.title}`,
    `- **Started**: ${task.startedAt} | **Branch**: \`${info.branch}\` | **Tier**: ${task.tier}`,
    task.files.length ? `- **Target Files**: ${task.files.map(f => `\`${f}\``).join(', ')}` : null,
  ].filter(Boolean).join('\n');

  const progressPath = appendProgress(cwd, entry);
  return { ok: true, task, progressPath };
}

function taskDone(cwd, opts) {
  const { info, worktreeDir } = getStateDir(cwd);
  initWorkspace(cwd);
  const statePath = path.join(worktreeDir, 'active-task.json');
  const active = readJson(statePath, null);
  const taskId = opts.id || (active ? active.id : `T-${Date.now().toString(36)}`);
  const title = opts.title || (active ? active.title : 'Completed slice');

  let verification = null;
  if (opts.cmd && !opts.skipVerify) {
    const res = runShell(opts.cmd, info.root, opts.timeoutMs || 180000);
    const tail = (res.stdout + '\n' + res.stderr).trim().split('\n').slice(-12).join('\n');
    verification = {
      cmd: opts.cmd,
      ok: res.ok,
      code: res.code,
      durationMs: res.durationMs,
      outputTail: tail,
    };
    if (!res.ok) {
      // Increment attempt counter to support 3-Fix Circuit Breaker awareness
      const attempts = (active ? (active.attempts || 0) : 0) + 1;
      if (active) {
        active.attempts = attempts;
        active.lastFailure = { at: isoNow(), cmd: opts.cmd, code: res.code };
        writeJson(statePath, active);
      }
      const circuitTripped = attempts >= 3;
      return {
        ok: false,
        blocked: true,
        taskId,
        attempts,
        circuitBreakerTripped: circuitTripped,
        reason: circuitTripped
          ? `Verification failed (exit ${res.code}) — 3-FIX CIRCUIT BREAKER TRIPPED (${attempts} attempts). STOP patching and question the architecture/assumptions.`
          : `Verification Gate FAILED (exit ${res.code}). Task cannot be marked done until fresh command exits 0.`,
        verification,
      };
    }
  } else if (!opts.cmd && !opts.skipVerify) {
    return {
      ok: false,
      blocked: true,
      taskId,
      reason: 'Verification Gate requires --cmd "<verify command>" (or explicit --skip-verify for Tier 0 docs-only changes).',
    };
  }

  const completedAt = isoNow();
  const opportunities = incrementOpportunities(cwd);
  if (active && (!opts.id || active.id === taskId)) {
    active.status = 'done';
    active.completedAt = completedAt;
    active.verification = verification;
    writeJson(statePath, active);
  }

  const headNow = runGit(['rev-parse', '--short', 'HEAD'], info.root).stdout.trim() || info.head || 'none';
  const entry = [
    `### [DONE] ${taskId}: ${title}`,
    `- **Completed**: ${completedAt} | **Branch**: \`${info.branch}\` (\`${headNow}\`)`,
    opts.summary ? `- **Summary**: ${opts.summary}` : null,
    verification
      ? `- **Fresh Verification**: \`${verification.cmd}\` -> **EXIT 0** (${verification.durationMs}ms)`
      : '- **Verification**: explicitly skipped (`--skip-verify`, Tier 0)',
  ].filter(Boolean).join('\n');

  const progressPath = appendProgress(cwd, entry);
  return {
    ok: true,
    taskId,
    title,
    completedAt,
    opportunities,
    verification,
    progressPath,
  };
}

function addRuling(cwd, { decision, why, costIfWrong, scope }) {
  const { info, baseDir } = getStateDir(cwd);
  initWorkspace(cwd);
  if (!decision || !why) {
    return { ok: false, error: 'Both --decision and --why are required for a Ruling.' };
  }
  const cost = costIfWrong || 'Revertible via scoped PR';
  const record = {
    ts: isoNow(),
    branch: info.branch,
    worktreeId: info.worktreeId,
    scope: scope || 'general',
    decision: decision.trim(),
    why: why.trim(),
    costIfWrong: cost.trim(),
  };

  const jsonlPath = path.join(baseDir, 'rulings.jsonl');
  fs.appendFileSync(jsonlPath, JSON.stringify(record) + '\n', 'utf8');

  const line = `- **Ruling** (\`${record.scope}\`, ${record.ts.slice(0, 10)}): ${record.decision} — *Why*: ${record.why} — *Cost if wrong*: ${record.costIfWrong}`;
  const progressPath = appendProgress(cwd, line);
  return { ok: true, record, progressPath, jsonlPath };
}

function createCheckpoint(cwd, opts = {}) {
  const { info, baseDir, worktreeDir } = getStateDir(cwd);
  initWorkspace(cwd);

  const statusRes = info.isGit ? runGit(['status', '--porcelain'], info.root) : { ok: false, stdout: '' };
  const statusLines = statusRes.ok ? statusRes.stdout.split('\n').filter(Boolean) : [];
  const staged = statusLines.filter(l => l[0] !== ' ' && l[0] !== '?').length;
  const unstaged = statusLines.filter(l => l[1] !== ' ' && l[0] !== '?').length;
  const untracked = statusLines.filter(l => l.startsWith('??')).length;

  const activeTask = readJson(path.join(worktreeDir, 'active-task.json'), null);
  const dirtyAcc = readJson(path.join(worktreeDir, 'dirty-files.json'), { files: [] });

  const rulingsPath = path.join(baseDir, 'rulings.jsonl');
  const recentRulings = [];
  if (fs.existsSync(rulingsPath)) {
    const raw = fs.readFileSync(rulingsPath, 'utf8').trim().split('\n').filter(Boolean);
    for (const line of raw.slice(-5)) {
      try { recentRulings.push(JSON.parse(line)); } catch {}
    }
  }

  const snapshot = {
    ts: isoNow(),
    root: info.root,
    worktreeId: info.worktreeId,
    branch: info.branch,
    head: info.head,
    isWorktree: info.isWorktree,
    isSubmodule: info.isSubmodule,
    gitCounts: { staged, unstaged, untracked },
    activeTask,
    accumulatedDirtyFiles: dirtyAcc.files || [],
    note: opts.note || '',
    nextSteps: opts.nextSteps || '',
    recentRulings,
  };

  const checkpointPath = path.join(worktreeDir, 'checkpoint.json');
  writeJson(checkpointPath, snapshot);

  const mdBlock = [
    `### [CHECKPOINT] ${snapshot.ts} (\`${info.branch}\` @ \`${info.head || 'none'}\`)`,
    `- **Git**: staged=${staged}, unstaged=${unstaged}, untracked=${untracked}`,
    activeTask ? `- **Active Task**: \`${activeTask.id}\` (${activeTask.status}) — ${activeTask.title}` : null,
    opts.note ? `- **Note**: ${opts.note}` : null,
    opts.nextSteps ? `- **Next**: ${opts.nextSteps}` : null,
  ].filter(Boolean).join('\n');

  appendProgress(cwd, mdBlock);
  return { ok: true, checkpointPath, snapshot };
}

function readCheckpoint(cwd = process.cwd()) {
  const { worktreeDir } = getStateDir(cwd);
  return readJson(path.join(worktreeDir, 'checkpoint.json'), null);
}

module.exports = {
  initWorkspace,
  planCheck,
  taskStart,
  taskDone,
  addRuling,
  createCheckpoint,
  readCheckpoint,
  incrementOpportunities,
};
