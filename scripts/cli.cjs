#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { getWorktreeInfo, toPosix, runGit } = require('../engine/utils.cjs');
const {
  initWorkspace,
  planCheck,
  taskStart,
  taskDone,
  addRuling,
  createCheckpoint,
  readCheckpoint,
} = require('../engine/ledger.cjs');
const {
  runTriage,
  runGuard,
  runContractDiff,
  generateReviewPack,
} = require('../engine/guards.cjs');
const {
  auditCode,
  detectToolchain,
  runVerify,
} = require('../engine/verify-audit.cjs');
const {
  stageCandidate,
  promoteCandidate,
  recordRuleEvent,
  runLifecycle,
} = require('../engine/admission.cjs');
const {
  getProfile,
  handleHook,
  generateHooksConfig,
} = require('../engine/fc-hooks.cjs');

const VERSION = '1.0.0';

function parseArgs(argv) {
  const args = argv.slice(2);
  const cmd = args[0] && !args[0].startsWith('-') ? args[0] : 'help';
  const rest = cmd === 'help' && args[0] && args[0].startsWith('-') ? args : args.slice(1);
  const flags = {};
  const positionals = [];

  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (token.startsWith('--')) {
      const eq = token.indexOf('=');
      if (eq !== -1) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = rest[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (token === '-h') {
      flags.help = true;
    } else if (token === '-v') {
      flags.version = true;
    } else {
      positionals.push(token);
    }
  }
  return { cmd, flags, positionals };
}

function readStdinSafe() {
  if (process.stdin.isTTY) return '';
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function printOut(obj, asJson, humanFn) {
  if (asJson) {
    process.stdout.write(JSON.stringify(obj, null, 2) + '\n');
  } else if (humanFn) {
    humanFn(obj);
  } else {
    process.stdout.write(JSON.stringify(obj, null, 2) + '\n');
  }
}

function showHelp() {
  const help = `
ForgeCore v${VERSION} — Zero-Dependency Principal Engineering & Agent Harness CLI

Usage: node scripts/cli.cjs <command> [options]

Workspace & Ledger:
  init                       Initialize .forgecore/ ledger, constraints & worktree state
  doctor                     Verify Node, Git, worktree isolation, toolchain & skill health
  plan-check <SPEC.md>       Validate spec/plan completeness, verification cmd, rollback & 0 TBDs
  task-start --title "..."   Start a tracked vertical slice [--id T-1] [--tier "Tier 2"] [--files a,b]
  task-done --cmd "..."      Require fresh exit-0 verification before closing slice [--summary "..."]
  ruling --decision "..." --why "..." [--cost "..."] [--scope "..."]
  checkpoint [--note "..."] [--next "..."]  Write compaction-proof worktree-scoped snapshot

Risk, Guards & Verification:
  triage [--base REF]        Classify diff into Tier 0-3 (One-Way vs Two-Way Door + required gates)
  guard [--base REF] [--files a,b] [--strict]
                             Detect .skip/.only, deleted tests, @ts-ignore/eslint-disable, config tampering
  contract-diff [--base REF] Detect breaking removals/changes in exports, routes, package.json & .env
  audit [path] [--files a,b] [--strict]
                             Static linter: async waterfalls, barrels, any, LCP/A11y, backend leaks & flakes
  verify [--phase build,types,lint,tests,guard,contracts] [--base REF] [--strict]
                             Auto-detecting 6-phase verification runner
  review-pack [--base REF] [--out file.md]
                             Package safe BASE..HEAD diff + INDEX-only drift + triage + guard + contracts

Self-Learning Admission Controller:
  stage --name <slug> --file <draft.md> --evidence "<proof>" [--kind rule|playbook]
  promote <slug>             Run deterministic K8s-style admission checks & atomically activate rule
  rule-event <slug> --event use|revert
  lifecycle [--prune] [--restore <slug>] [--stale-window 20]

Single-Door Hooks:
  hook <SessionStart|PreToolUse|PostToolUse|Stop|PreCompact> [--payload '{...}'] [--dry-run] [--profile minimal|standard|strict]
  hooks-config               Print drop-in single-door hooks.json snippet

Global flags: --cwd <dir>  --json  --help  --version
`.trim();
  process.stdout.write(help + '\n');
}

function main() {
  const { cmd, flags, positionals } = parseArgs(process.argv);
  if (flags.version || cmd === 'version') {
    process.stdout.write(`forgecore-engineering-engine v${VERSION}\n`);
    return;
  }
  if (flags.help || cmd === 'help') {
    showHelp();
    return;
  }

  const cwd = flags.cwd ? path.resolve(String(flags.cwd)) : process.cwd();
  const asJson = Boolean(flags.json);
  const filesArg = flags.files ? String(flags.files).split(',').map(s => s.trim()).filter(Boolean) : undefined;

  switch (cmd) {
    case 'init': {
      const res = initWorkspace(cwd);
      printOut(res, asJson, r => {
        console.log(`[ForgeCore] Initialized workspace at ${toPosix(r.root)}`);
        console.log(`  Branch: ${r.worktree.branch} | Worktree: ${r.worktree.worktreeId} (linked=${r.worktree.isWorktree}, submodule=${r.worktree.isSubmodule})`);
        console.log(`  Created: ${r.created.length ? r.created.join(', ') : '(already initialized)'}`);
      });
      return;
    }

    case 'doctor': {
      const info = getWorktreeInfo(cwd);
      const gitVer = runGit(['--version'], cwd);
      const tc = detectToolchain(info.root);
      const cp = readCheckpoint(cwd);
      const res = {
        ok: true,
        version: VERSION,
        node: process.version,
        platform: process.platform,
        git: gitVer.ok ? gitVer.stdout.trim() : 'unavailable',
        worktree: info,
        toolchain: tc,
        hookProfile: getProfile(),
        hasCheckpoint: Boolean(cp),
      };
      printOut(res, asJson, r => {
        console.log(`[ForgeCore v${r.version} Doctor]`);
        console.log(`  Node: ${r.node} (${r.platform}) | Git: ${r.git}`);
        console.log(`  Root: ${toPosix(r.worktree.root)} | Branch: ${r.worktree.branch} | WorktreeID: ${r.worktree.worktreeId}`);
        console.log(`  Linked Worktree: ${r.worktree.isWorktree} | Submodule: ${r.worktree.isSubmodule}`);
        console.log(`  Package Manager: ${r.toolchain.pm} | Hook Profile: ${r.hookProfile}`);
        console.log(`  Detected Phases: ${Object.entries(r.toolchain.phases).map(([k, v]) => `${k}=${v || 'none'}`).join(', ')}`);
      });
      return;
    }

    case 'plan-check': {
      const target = positionals[0] || flags.file;
      if (!target) {
        console.error('Usage: fc plan-check <SPEC.md>');
        process.exit(1);
      }
      const res = planCheck(path.resolve(cwd, String(target)));
      printOut(res, asJson, r => {
        console.log(`[ForgeCore Plan-Check] ${r.ok ? 'PASS' : 'FAIL'} (Score: ${r.score}/100) — ${r.file}`);
        for (const e of r.errors) console.log(`  [ERROR] ${e}`);
        for (const w of r.warnings) console.log(`  [WARN]  ${w}`);
      });
      if (!res.ok) process.exit(1);
      return;
    }

    case 'task-start': {
      const res = taskStart(cwd, {
        id: flags.id ? String(flags.id) : undefined,
        title: flags.title ? String(flags.title) : positionals.join(' '),
        tier: flags.tier ? String(flags.tier) : 'Tier 1',
        files: filesArg || [],
      });
      printOut(res, asJson, r => {
        console.log(`[ForgeCore] Started ${r.task.id}: ${r.task.title} (${r.task.tier})`);
      });
      return;
    }

    case 'task-done': {
      const res = taskDone(cwd, {
        id: flags.id ? String(flags.id) : undefined,
        title: flags.title ? String(flags.title) : undefined,
        cmd: flags.cmd ? String(flags.cmd) : undefined,
        summary: flags.summary ? String(flags.summary) : undefined,
        skipVerify: Boolean(flags['skip-verify']),
      });
      printOut(res, asJson, r => {
        if (r.ok) {
          console.log(`[ForgeCore] DONE ${r.taskId}: ${r.title}${r.verification ? ` (EXIT 0 in ${r.verification.durationMs}ms)` : ' (--skip-verify)'}`);
        } else {
          console.error(`[ForgeCore] BLOCKED ${r.taskId}: ${r.reason}`);
          if (r.verification && r.verification.outputTail) {
            console.error(r.verification.outputTail);
          }
        }
      });
      if (!res.ok) process.exit(1);
      return;
    }

    case 'ruling': {
      const res = addRuling(cwd, {
        decision: flags.decision ? String(flags.decision) : undefined,
        why: flags.why ? String(flags.why) : undefined,
        costIfWrong: flags.cost ? String(flags.cost) : undefined,
        scope: flags.scope ? String(flags.scope) : 'architecture',
      });
      printOut(res, asJson, r => {
        if (r.ok) console.log(`[ForgeCore] Recorded Ruling (${r.record.scope}): ${r.record.decision}`);
        else console.error(`[ForgeCore] Error: ${r.error}`);
      });
      if (!res.ok) process.exit(1);
      return;
    }

    case 'checkpoint': {
      const res = createCheckpoint(cwd, {
        note: flags.note ? String(flags.note) : '',
        nextSteps: flags.next ? String(flags.next) : '',
      });
      printOut(res, asJson, r => {
        console.log(`[ForgeCore] Checkpoint saved -> ${toPosix(r.checkpointPath)}`);
        console.log(`  Branch: ${r.snapshot.branch} | Staged=${r.snapshot.gitCounts.staged}, Unstaged=${r.snapshot.gitCounts.unstaged}, Untracked=${r.snapshot.gitCounts.untracked}`);
      });
      return;
    }

    case 'triage': {
      const res = runTriage(cwd, { base: flags.base ? String(flags.base) : undefined, files: filesArg });
      printOut(res, asJson, r => {
        console.log(`[ForgeCore Triage] ${r.tierLabel} | ${r.doorType}`);
        console.log(`  Scope: ${r.fileCount} file(s), +${r.addedLoc} / -${r.deletedLoc} LOC`);
        if (r.indexDriftFiles.length) console.log(`  [WARN] INDEX-only drift: ${r.indexDriftFiles.join(', ')}`);
        if (r.riskSignals.length) {
          console.log(`  Risk Signals: ${r.riskSignals.map(s => `${s.category}(${s.file})`).join(', ')}`);
        }
        console.log('  Required Gates:');
        for (const g of r.requiredGates) console.log(`    - ${g}`);
      });
      return;
    }

    case 'guard': {
      const res = runGuard(cwd, {
        base: flags.base ? String(flags.base) : undefined,
        files: filesArg,
        staged: Boolean(flags.staged),
        strict: Boolean(flags.strict),
      });
      printOut(res, asJson, r => {
        console.log(`[ForgeCore Guard] ${r.ok ? 'PASS' : 'FAIL'} (${r.blockingCount} blocking / ${r.totalFindings} total)`);
        for (const f of r.findings) {
          console.log(`  [${f.severity}] ${f.id} ${f.file}:${f.line} — ${f.message}`);
        }
      });
      if (!res.ok) process.exit(1);
      return;
    }

    case 'contract-diff': {
      const res = runContractDiff(cwd, { base: flags.base ? String(flags.base) : undefined });
      printOut(res, asJson, r => {
        console.log(`[ForgeCore Contract-Diff] ${r.ok ? 'PASS' : 'BREAKING'} (base: ${r.baseRef || 'none'})`);
        console.log(`  Breaking removals: ${r.breakingCount} | Signature changes: ${r.signatureChangedCount} | Added: ${r.addedCount}`);
        for (const b of r.breaking) console.log(`  [BREAKING] ${b.file} — removed ${b.symbol} (${b.previous})`);
        for (const s of r.signatureChanged) console.log(`  [CHANGED]  ${s.file} — ${s.symbol}: ${s.previous} -> ${s.current}`);
      });
      if (!res.ok) process.exit(1);
      return;
    }

    case 'audit':
    case 'audit-web':
    case 'audit-code': {
      const target = positionals[0];
      const res = auditCode(cwd, {
        target,
        files: filesArg,
        strict: Boolean(flags.strict),
      });
      printOut(res, asJson, r => {
        console.log(`[ForgeCore Audit] ${r.ok ? 'PASS' : 'FAIL'} | Score: ${r.score}/100 | Scanned: ${r.scannedFiles} file(s) | P0=${r.bySeverity.P0} P1=${r.bySeverity.P1} P2=${r.bySeverity.P2}`);
        for (const f of r.findings) {
          console.log(`  [${f.severity}] (${f.category}) ${f.id} ${f.file}:${f.line} — ${f.message}`);
          console.log(`       Fix: ${f.fix}`);
        }
      });
      if (!res.ok) process.exit(1);
      return;
    }

    case 'verify': {
      const phases = flags.phase ? String(flags.phase).split(',').map(s => s.trim()).filter(Boolean) : undefined;
      const res = runVerify(cwd, {
        phases,
        base: flags.base ? String(flags.base) : undefined,
        strict: Boolean(flags.strict),
      });
      printOut(res, asJson, r => {
        console.log(`[ForgeCore Verify] ${r.ok ? 'PASS' : 'FAIL'} (${r.failedPhases} failed phase(s))`);
        for (const p of r.results) {
          const extra = p.durationMs !== undefined ? ` (${p.durationMs}ms)` : p.reason ? ` — ${p.reason}` : '';
          console.log(`  [${p.status.padEnd(7)}] ${p.phase}${extra}`);
          if (p.status === 'FAIL' && p.outputTail) console.log(p.outputTail);
        }
      });
      if (!res.ok) process.exit(1);
      return;
    }

    case 'review-pack': {
      const res = generateReviewPack(cwd, {
        base: flags.base ? String(flags.base) : undefined,
        outFile: flags.out ? String(flags.out) : undefined,
      });
      printOut(res, asJson, r => {
        console.log(`[ForgeCore Review-Pack] Written -> ${r.outPath}`);
        console.log(`  Triage: ${r.triage.tierLabel} | Guard: ${r.guard.ok ? 'PASS' : 'FAIL'} | Breaking: ${r.contracts.breakingCount} | Index Drift: ${r.indexDriftFiles.length}`);
      });
      return;
    }

    case 'stage': {
      const res = stageCandidate(cwd, {
        name: flags.name ? String(flags.name) : positionals[0],
        kind: flags.kind ? String(flags.kind) : 'rule',
        file: flags.file ? String(flags.file) : undefined,
        content: flags.content ? String(flags.content) : undefined,
        evidence: flags.evidence ? String(flags.evidence) : '',
      });
      printOut(res, asJson, r => {
        if (r.ok) {
          console.log(`[ForgeCore Stage] Staged '${r.meta.name}' -> ${r.stagedPath}`);
          console.log(`  Admission Preview: ${r.admissionPreview.ok ? 'READY TO PROMOTE' : `${r.admissionPreview.violations.length} violation(s)`}`);
          for (const v of r.admissionPreview.violations) console.log(`    - [${v.code}] ${v.message}`);
        } else {
          console.error(`[ForgeCore Stage] Error: ${r.error}`);
        }
      });
      if (!res.ok) process.exit(1);
      return;
    }

    case 'promote': {
      const name = positionals[0] || (flags.name ? String(flags.name) : '');
      const res = promoteCandidate(cwd, name);
      printOut(res, asJson, r => {
        if (r.ok) {
          console.log(`[ForgeCore Promote] ADMITTED '${r.name}' -> ${r.activePath} (status: ${r.status})`);
        } else if (r.violations) {
          console.error(`[ForgeCore Promote] REJECTED '${r.name}':`);
          for (const v of r.violations) console.error(`  - [${v.code}] ${v.message}`);
        } else {
          console.error(`[ForgeCore Promote] Error: ${r.error}`);
        }
      });
      if (!res.ok) process.exit(1);
      return;
    }

    case 'rule-event': {
      const name = positionals[0] || (flags.name ? String(flags.name) : '');
      const ev = flags.event ? String(flags.event) : 'use';
      const res = recordRuleEvent(cwd, name, ev);
      printOut(res, asJson, r => {
        if (r.ok) console.log(`[ForgeCore Rule] '${r.rule.name}' -> status=${r.rule.status}, uses=${r.rule.uses}, reverts=${r.rule.reverts}`);
        else console.error(`[ForgeCore Rule] Error: ${r.error}`);
      });
      if (!res.ok) process.exit(1);
      return;
    }

    case 'lifecycle': {
      const res = runLifecycle(cwd, {
        prune: Boolean(flags.prune),
        restore: flags.restore ? String(flags.restore) : undefined,
        staleWindow: flags['stale-window'] ? parseInt(String(flags['stale-window']), 10) : 20,
      });
      printOut(res, asJson, r => {
        if (!r.ok) {
          console.error(`[ForgeCore Lifecycle] Error: ${r.error}`);
          return;
        }
        if (r.action === 'restored') {
          console.log(`[ForgeCore Lifecycle] Restored '${r.name}' from .archive/ to probation.`);
          return;
        }
        console.log(`[ForgeCore Lifecycle] Total Opportunities: ${r.totalOpportunities} | Stale Window: ${r.staleWindow}`);
        if (r.archivedNow.length) console.log(`  Archived: ${r.archivedNow.join(', ')}`);
        for (const rule of r.rules) {
          console.log(`  - ${rule.name}: status=${rule.status}, uses=${rule.uses}, ops=${rule.opsObserved}${rule.staleCandidate ? ' [STALE]' : ''}`);
        }
      });
      if (!res.ok) process.exit(1);
      return;
    }

    case 'hook': {
      const eventName = positionals[0] || '';
      let rawPayload = flags.payload ? String(flags.payload) : readStdinSafe();
      let payload = {};
      if (rawPayload && rawPayload.trim()) {
        try { payload = JSON.parse(rawPayload); } catch { payload = {}; }
      }
      const res = handleHook(eventName, payload, {
        cwd,
        dryRun: Boolean(flags['dry-run']),
        profile: flags.profile ? String(flags.profile) : undefined,
      });
      process.stdout.write(JSON.stringify(res) + '\n');
      if (res.exitCode && res.exitCode !== 0) process.exit(res.exitCode);
      return;
    }

    case 'hooks-config': {
      const cfg = generateHooksConfig(path.resolve(__dirname, 'cli.cjs'));
      process.stdout.write(JSON.stringify(cfg, null, 2) + '\n');
      return;
    }

    default:
      console.error(`Unknown ForgeCore command: '${cmd}'. Run with --help for usage.`);
      process.exit(1);
  }
}

main();
