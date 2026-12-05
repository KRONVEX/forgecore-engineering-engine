'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  toPosix,
  isoNow,
  atomicWrite,
  runGit,
  getStateDir,
  detectBaseRef,
} = require('./utils.cjs');

// Protected linter, formatter, typecheck, and CI gate config files
const PROTECTED_CONFIG_RES = [
  /(^|\/)\.eslintrc(\.[a-z0-9]+)?$/i,
  /(^|\/)eslint\.config\.[cm]?[jt]s$/i,
  /(^|\/)\.prettierrc(\.[a-z0-9]+)?$/i,
  /(^|\/)prettier\.config\.[cm]?[jt]s$/i,
  /(^|\/)biome\.jsonc?$/i,
  /(^|\/)\.?ruff\.toml$/i,
  /(^|\/)\.flake8$/i,
  /(^|\/)\.pylintrc$/i,
  /(^|\/)mypy\.ini$/i,
  /(^|\/)pyrightconfig\.json$/i,
  /(^|\/)tsconfig(\.[^/]+)?\.json$/i,
  /(^|\/)(jest|vitest)\.config\.[cm]?[jt]s$/i,
  /(^|\/)\.pre-commit-config\.ya?ml$/i,
  /(^|\/)\.editorconfig$/i,
];

function isProtectedConfigPath(filePath) {
  const norm = toPosix(filePath);
  return PROTECTED_CONFIG_RES.some(re => re.test(norm));
}

function checkConfigEdit(filePath, cwd = process.cwd()) {
  if (!filePath) return { allowed: true, reason: 'no file path' };
  const abs = path.isAbsolute(filePath) ? filePath : path.resolve(cwd, filePath);
  const rel = toPosix(path.relative(cwd, abs));
  if (!isProtectedConfigPath(rel) && !isProtectedConfigPath(abs)) {
    return { allowed: true, protected: false, file: rel };
  }
  const exists = fs.existsSync(abs);
  if (!exists) {
    return {
      allowed: true,
      protected: true,
      isNewFile: true,
      file: rel,
      reason: 'Creating a new config file in a greenfield/unconfigured repo is permitted.',
    };
  }
  if (process.env.FORGECORE_ALLOW_CONFIG_EDIT === '1') {
    return {
      allowed: true,
      protected: true,
      overridden: true,
      file: rel,
      reason: 'Explicitly allowed via FORGECORE_ALLOW_CONFIG_EDIT=1.',
    };
  }
  return {
    allowed: false,
    protected: true,
    isNewFile: false,
    file: rel,
    code: 'CONFIG_PROTECTION',
    reason: `Blocked modification of existing gate config '${rel}'. Fix the source code instead of relaxing linter/formatter/typecheck rules (set FORGECORE_ALLOW_CONFIG_EDIT=1 only when intentionally changing repo policy).`,
  };
}

function checkBashBypass(command) {
  const cmd = String(command || '');
  const violations = [];

  if (/(?:^|[\s;&|])git\s+[^;&|\n]*--no-verify(?:\s|$|[;&|])/i.test(cmd)) {
    violations.push({
      code: 'GIT_NO_VERIFY',
      message: 'Blocked `--no-verify`: never bypass git pre-commit/pre-push hooks.',
    });
  }
  // Match `git commit -n` or combined short flag like `-an`, `-mn` BEFORE `-m "..."` message text
  const strippedQuotes = cmd.replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""');
  if (/(?:^|[\s;&|])git\s+commit\b[^;&|\n]*\s-[a-z]*n[a-z]*(?:\s|$|[;&|])/i.test(strippedQuotes)) {
    violations.push({
      code: 'GIT_COMMIT_SHORT_N',
      message: 'Blocked `git commit -n`: shorthand for `--no-verify` bypasses verification hooks.',
    });
  }
  if (/git\s+config\b[^;&|\n]*core\.hooksPath/i.test(strippedQuotes)) {
    violations.push({
      code: 'GIT_HOOKSPATH_TAMPER',
      message: 'Blocked `git config core.hooksPath`: tampering with repository hook paths is forbidden.',
    });
  }
  if (/(?:^|[\s;&|])(HUSKY|LEFTHOOK|SKIP_HOOKS)\s*=\s*(0|false|1|true)\b/i.test(strippedQuotes)) {
    if (/(HUSKY|LEFTHOOK)\s*=\s*(0|false)/i.test(strippedQuotes) || /SKIP_HOOKS\s*=\s*(1|true)/i.test(strippedQuotes)) {
      violations.push({
        code: 'HOOK_ENV_BYPASS',
        message: 'Blocked environment hook bypass (HUSKY=0 / LEFTHOOK=0 / SKIP_HOOKS=1).',
      });
    }
  }
  if (/git\s+push\b[^;&|\n]*(--force(?!-with-lease)|\s-f(?:\s|$))[^;&|\n]*\b(main|master)\b/i.test(strippedQuotes)
    || /git\s+push\b[^;&|\n]*\b(main|master)\b[^;&|\n]*(--force(?!-with-lease)|\s-f(?:\s|$))/i.test(strippedQuotes)) {
    violations.push({
      code: 'FORCE_PUSH_PROTECTED_BRANCH',
      message: 'Blocked force-push to protected branch (`main`/`master`).',
    });
  }

  return {
    allowed: violations.length === 0,
    violations,
  };
}

// High-risk path patterns for Risk-Proportional Triage
const TIER2_PATH_RULES = [
  { name: 'auth-security', re: /(^|\/)(auth|oauth|jwt|session|rbac|acl|permission|security|crypto|cipher|secret|token|middleware)/i, oneWay: true },
  { name: 'db-schema-migration', re: /(^|\/)(migrat|schema|prisma|drizzle|alembic|flyway|liquibase|seeds?)\b|\.sql$/i, oneWay: true },
  { name: 'billing-payments', re: /(^|\/)(billing|payment|stripe|checkout|invoice|subscription|ledger|wallet)/i, oneWay: true },
  { name: 'concurrency-distributed', re: /(^|\/)(queue|worker|lock|mutex|cron|webhook|eventbus|kafka|pubsub|rate-?limit)/i, oneWay: true },
  { name: 'infra-ci-docker', re: /(^|\/)(\.github\/workflows|Dockerfile|docker-compose|terraform|k8s|helm|nginx|caddy)/i, oneWay: true },
  { name: 'public-api-contracts', re: /(^|\/)(openapi|swagger|graphql|proto|routes?|controllers?|api\/|trpc|rpc)/i, oneWay: true },
  { name: 'deps-and-config', re: /(^|\/)(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|Cargo\.toml|pyproject\.toml|go\.mod)$/i, oneWay: false },
];

const DOC_ONLY_RE = /\.(md|mdx|txt|rst|adoc|svg|png|jpg|gif)$/i;

function getChangedFilesInfo(cwd, opts = {}) {
  const { info } = getStateDir(cwd);
  if (opts.files && opts.files.length > 0) {
    return {
      isGit: info.isGit,
      baseInfo: null,
      files: opts.files.map(f => toPosix(path.isAbsolute(f) ? path.relative(info.root, f) : f)),
      addedLoc: 0,
      deletedLoc: 0,
      diffText: '',
      indexDriftFiles: [],
    };
  }
  if (!info.isGit) {
    return {
      isGit: false,
      baseInfo: null,
      files: [],
      addedLoc: 0,
      deletedLoc: 0,
      diffText: '',
      indexDriftFiles: [],
    };
  }

  const baseInfo = detectBaseRef(info.root, opts.base);
  const stagedNames = new Set(
    runGit(['diff', '--cached', '--name-only'], info.root).stdout.split('\n').filter(Boolean)
  );
  const unstagedNames = new Set(
    runGit(['diff', '--name-only'], info.root).stdout.split('\n').filter(Boolean)
  );
  const untrackedNames = runGit(['ls-files', '--others', '--exclude-standard'], info.root)
    .stdout.split('\n').filter(Boolean);

  // INDEX-only drift: file has BOTH staged changes and further unstaged working-tree edits
  const indexDriftFiles = [...stagedNames].filter(f => unstagedNames.has(f));

  let diffArgs;
  if (opts.staged) {
    diffArgs = ['diff', '--cached', '-U3'];
  } else if (baseInfo.valid && baseInfo.mergeBase && baseInfo.mergeBase !== 'HEAD') {
    diffArgs = ['diff', '-U3', baseInfo.mergeBase];
  } else if (baseInfo.valid) {
    diffArgs = ['diff', '-U3', 'HEAD'];
  } else {
    diffArgs = ['diff', '-U3'];
  }

  const diffRes = runGit(diffArgs, info.root);
  const numstatArgs = diffArgs.filter(a => a !== '-U3').concat('--numstat');
  const numstatRes = runGit(numstatArgs, info.root);

  const fileSet = new Set([...stagedNames, ...unstagedNames, ...untrackedNames]);
  let addedLoc = 0;
  let deletedLoc = 0;
  if (numstatRes.ok) {
    for (const line of numstatRes.stdout.split('\n').filter(Boolean)) {
      const parts = line.split('\t');
      if (parts.length >= 3) {
        const a = parseInt(parts[0], 10);
        const d = parseInt(parts[1], 10);
        if (!Number.isNaN(a)) addedLoc += a;
        if (!Number.isNaN(d)) deletedLoc += d;
        fileSet.add(toPosix(parts[2]));
      }
    }
  }

  // Also count lines of untracked files
  for (const uf of untrackedNames) {
    try {
      const full = path.join(info.root, uf);
      const stat = fs.statSync(full);
      if (stat.isFile() && stat.size < 256 * 1024) {
        addedLoc += fs.readFileSync(full, 'utf8').split('\n').length;
      }
    } catch {}
  }

  return {
    isGit: true,
    baseInfo,
    files: [...fileSet].sort(),
    stagedFiles: [...stagedNames].sort(),
    unstagedFiles: [...unstagedNames].sort(),
    untrackedFiles: untrackedNames.sort(),
    indexDriftFiles: indexDriftFiles.sort(),
    addedLoc,
    deletedLoc,
    diffText: diffRes.ok ? diffRes.stdout : '',
  };
}

function runTriage(cwd = process.cwd(), opts = {}) {
  const changed = getChangedFilesInfo(cwd, opts);
  const files = changed.files;
  const totalChurn = changed.addedLoc + changed.deletedLoc;

  const matchedRisks = [];
  let oneWayDoor = false;
  let touchesProtectedConfig = false;

  for (const f of files) {
    if (isProtectedConfigPath(f)) {
      touchesProtectedConfig = true;
      matchedRisks.push({ file: f, category: 'protected-config', oneWay: false });
    }
    for (const rule of TIER2_PATH_RULES) {
      if (rule.re.test(f)) {
        matchedRisks.push({ file: f, category: rule.name, oneWay: rule.oneWay });
        if (rule.oneWay) oneWayDoor = true;
      }
    }
  }

  const allDocsOnly = files.length > 0 && files.every(f => DOC_ONLY_RE.test(f));

  let tier = 1;
  let tierLabel = 'Tier 1 — Standard';
  if (files.length === 0) {
    tier = 0;
    tierLabel = 'Tier 0 — Clean Working Tree';
  } else if (allDocsOnly || (files.length === 1 && totalChurn <= 20 && matchedRisks.length === 0)) {
    tier = 0;
    tierLabel = 'Tier 0 — Trivial (Fast-Track)';
  } else if (
    (oneWayDoor && files.length >= 6)
    || files.length >= 12
    || totalChurn >= 600
    || new Set(matchedRisks.map(r => r.category)).size >= 3
  ) {
    tier = 3;
    tierLabel = 'Tier 3 — Architectural / Multi-Subsystem';
  } else if (oneWayDoor || touchesProtectedConfig || files.length >= 5 || totalChurn >= 200) {
    tier = 2;
    tierLabel = 'Tier 2 — High-Risk (One-Way Door)';
  }

  const requiredGatesByTier = {
    0: ['Run closest verification command', 'Report fresh command output'],
    1: ['Red->Green->Refactor TDD', 'fc guard', 'fc verify'],
    2: ['SPEC-<slug>.md + fc plan-check', 'Vertical Slices (task-start/task-done)', 'fc contract-diff', 'fc guard + fc audit + fc verify', 'fc review-pack + Rollback Plan'],
    3: ['Isolate in git worktree', 'SPEC-<slug>.md + Ruling: ADRs', 'Vertical Slices + Checkpoints', 'fc contract-diff + fc guard + fc audit + fc verify', 'Parallel Review Fan-Out (Correctness + Security + Tests) + Rollback Plan'],
  };

  return {
    ok: true,
    tier,
    tierLabel,
    doorType: oneWayDoor ? 'One-Way Door' : 'Two-Way Door',
    fileCount: files.length,
    addedLoc: changed.addedLoc,
    deletedLoc: changed.deletedLoc,
    indexDriftFiles: changed.indexDriftFiles || [],
    riskSignals: matchedRisks,
    requiredGates: requiredGatesByTier[tier],
    files,
  };
}

// Guard patterns scanned on added diff lines (or full files when --files is passed)
const GUARD_RULES = [
  { id: 'TEST_SKIP', severity: 'P0', re: /\b(it|test|describe|suite)\.(skip|only)\s*\(|\b(xit|xdescribe|xtest|fit|fdescribe)\s*\(|@(?:pytest\.mark\.skip|unittest\.skip)\b|\bt\.Skip\s*\(/, message: 'Skipped or `.only`-focused test weakens verification coverage.' },
  { id: 'TS_SUPPRESS', severity: 'P0', re: /\/\/\s*@ts-(ignore|nocheck)\b|\/\*\s*@ts-(ignore|nocheck)\b/, message: 'TypeScript suppression (`@ts-ignore` / `@ts-nocheck`) hides real type errors.' },
  { id: 'LINT_SUPPRESS', severity: 'P1', re: /(?:\/\/|\/\*|#)\s*(eslint-disable(?:-next-line|-line)?|biome-ignore|noqa\b|type:\s*ignore|pragma:\s*no\s*cover|nolint\b)|#\[allow\(/i, message: 'Linter/type/coverage suppression weakens quality gate.' },
  { id: 'WEAK_ASSERTION', severity: 'P0', re: /\bexpect\s*\(\s*(true|1|'ok'|"ok")\s*\)\s*\.\s*to(Be|Equal)\s*\(\s*(true|1|'ok'|"ok")\s*\)|\bassert\s+True\b/, message: 'Tautological test assertion (`expect(true).toBe(true)` / `assert True`).' },
  { id: 'DEBUGGER_LEAK', severity: 'P1', re: /^\s*debugger\s*;?\s*$|\b(breakpoint\(\)|pdb\.set_trace\(\)|binding\.pry)\b/, message: 'Debugger statement left in source code.' },
  { id: 'STUB_NOT_IMPL', severity: 'P1', re: /throw\s+new\s+Error\s*\(\s*['"`](?:not\s+implemented|todo|stub)['"`]\s*\)|\braise\s+NotImplementedError\b/i, message: 'Unimplemented stub (`NotImplementedError` / `not implemented`) found.' },
  { id: 'TODO_STUB', severity: 'P2', re: /(?:\/\/|#|\/\*)\s*\b(TODO|FIXME|XXX|HACK)\b/, message: 'Unresolved TODO/FIXME/HACK marker introduced.' },
];

const TEST_FILE_RE = /(^|\/)(__tests__|tests?|spec)\/|(\.(test|spec)\.[cm]?[jt]sx?|_test\.(go|py)|test_[^/]+\.py)$/i;
const TEST_DECL_RE = /\b(it|test|describe)\s*\(|\bdef\s+test_|\bfunc\s+Test|\bexpect\s*\(|\bassert[\s.(]/;

function parseUnifiedDiffAddedLines(diffText) {
  const items = []; // { file, line, text, kind: '+'|'-' }
  let currentFile = null;
  let newLineNo = 0;
  let oldLineNo = 0;

  for (const rawLine of diffText.split('\n')) {
    if (rawLine.startsWith('+++ b/')) {
      currentFile = toPosix(rawLine.slice(6).trim());
      continue;
    }
    if (rawLine.startsWith('--- ')) continue;
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(rawLine);
    if (hunk) {
      oldLineNo = parseInt(hunk[1], 10);
      newLineNo = parseInt(hunk[2], 10);
      continue;
    }
    if (!currentFile) continue;
    if (rawLine.startsWith('+') && !rawLine.startsWith('+++')) {
      items.push({ file: currentFile, line: newLineNo, text: rawLine.slice(1), kind: '+' });
      newLineNo++;
    } else if (rawLine.startsWith('-') && !rawLine.startsWith('---')) {
      items.push({ file: currentFile, line: oldLineNo, text: rawLine.slice(1), kind: '-' });
      oldLineNo++;
    } else if (!rawLine.startsWith('\\')) {
      oldLineNo++;
      newLineNo++;
    }
  }
  return items;
}

function runGuard(cwd = process.cwd(), opts = {}) {
  const { info } = getStateDir(cwd);
  const findings = [];
  const strict = Boolean(opts.strict);
  const scanLines = [];
  const testDeltaByFile = new Map();

  if (opts.files && opts.files.length > 0) {
    for (const f of opts.files) {
      const abs = path.isAbsolute(f) ? f : path.resolve(info.root, f);
      const rel = toPosix(path.relative(info.root, abs));
      if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) continue;
      if (isProtectedConfigPath(rel)) {
        findings.push({
          id: 'PROTECTED_CONFIG_TOUCHED',
          severity: 'P1',
          file: rel,
          line: 1,
          message: `Protected gate configuration file '${rel}' was modified.`,
        });
      }
      const lines = fs.readFileSync(abs, 'utf8').split(/\r?\n/);
      lines.forEach((text, i) => scanLines.push({ file: rel, line: i + 1, text, kind: '+' }));
    }
  } else {
    const changed = getChangedFilesInfo(cwd, opts);
    // Check modified protected config files (only existing ones in git)
    for (const f of changed.files) {
      if (isProtectedConfigPath(f) && !(changed.untrackedFiles || []).includes(f)) {
        findings.push({
          id: 'PROTECTED_CONFIG_MODIFIED',
          severity: 'P1',
          file: f,
          line: 1,
          message: `Existing gate configuration '${f}' modified—verify you are not relaxing rules to pass checks.`,
        });
      }
    }

    const parsed = parseUnifiedDiffAddedLines(changed.diffText);
    for (const item of parsed) {
      if (item.kind === '+') {
        scanLines.push(item);
      }
      if (TEST_FILE_RE.test(item.file) && TEST_DECL_RE.test(item.text)) {
        const entry = testDeltaByFile.get(item.file) || { added: 0, removed: 0 };
        if (item.kind === '+') entry.added++;
        else entry.removed++;
        testDeltaByFile.set(item.file, entry);
      }
    }

    // Also scan untracked source files
    for (const uf of changed.untrackedFiles || []) {
      const abs = path.join(info.root, uf);
      try {
        const stat = fs.statSync(abs);
        if (!stat.isFile() || stat.size > 256 * 1024) continue;
        const lines = fs.readFileSync(abs, 'utf8').split(/\r?\n/);
        lines.forEach((text, i) => scanLines.push({ file: uf, line: i + 1, text, kind: '+' }));
      } catch {}
    }

    // Detect net deletion of test cases or assertions in test files
    for (const [file, counts] of testDeltaByFile.entries()) {
      if (counts.removed > counts.added) {
        findings.push({
          id: 'TEST_ASSERTION_DELETED',
          severity: 'P0',
          file,
          line: 1,
          message: `Net removal of ${counts.removed - counts.added} test/assertion line(s) in '${file}' (+${counts.added} / -${counts.removed}). Verify tests were not silently weakened.`,
        });
      }
    }
  }

  for (const item of scanLines) {
    // Skip ForgeCore's own engine/doc files if scanning ForgeCore itself unless explicitly targeted
    for (const rule of GUARD_RULES) {
      if (rule.id === 'TODO_STUB' && !strict && DOC_ONLY_RE.test(item.file)) continue;
      if (rule.re.test(item.text)) {
        findings.push({
          id: rule.id,
          severity: rule.severity,
          file: item.file,
          line: item.line,
          message: rule.message,
          snippet: item.text.trim().slice(0, 120),
        });
      }
    }
  }

  const blocking = findings.filter(f => f.severity === 'P0' || f.severity === 'P1' || (strict && f.severity === 'P2'));
  return {
    ok: blocking.length === 0,
    strict,
    totalFindings: findings.length,
    blockingCount: blocking.length,
    findings,
  };
}

// Deterministic exported API / route / env contract extractor
function extractContractsFromSource(filePath, content) {
  const symbols = new Map(); // key -> signature
  const ext = path.extname(filePath).toLowerCase();
  const base = path.basename(filePath).toLowerCase();

  if (base === 'package.json') {
    try {
      const pkg = JSON.parse(content);
      if (pkg.main) symbols.set('pkg:main', String(pkg.main));
      if (pkg.engines) symbols.set('pkg:engines', JSON.stringify(pkg.engines));
      if (pkg.bin && typeof pkg.bin === 'object') {
        for (const [k, v] of Object.entries(pkg.bin)) symbols.set(`pkg:bin:${k}`, String(v));
      }
      if (pkg.exports && typeof pkg.exports === 'object') {
        for (const [k, v] of Object.entries(pkg.exports)) symbols.set(`pkg:export:${k}`, JSON.stringify(v));
      }
    } catch {}
    return symbols;
  }

  if (base.startsWith('.env')) {
    for (const line of content.split(/\r?\n/)) {
      const m = /^\s*([A-Z][A-Z0-9_]{1,})\s*=/.exec(line);
      if (m) symbols.set(`env:${m[1]}`, m[1]);
    }
    return symbols;
  }

  if (['.js', '.cjs', '.mjs', '.ts', '.tsx', '.jsx'].includes(ext)) {
    const lines = content.split(/\r?\n/);
    for (const line of lines) {
      let m;
      if ((m = /^\s*export\s+(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*(\([^)]*\))/.exec(line))) {
        symbols.set(`fn:${m[1]}`, `function ${m[1]}${m[2].replace(/\s+/g, ' ')}`);
      } else if ((m = /^\s*export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/.exec(line))) {
        symbols.set(`val:${m[1]}`, line.trim().slice(0, 90));
      } else if ((m = /^\s*export\s+(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/.exec(line))) {
        symbols.set(`class:${m[1]}`, `class ${m[1]}`);
      } else if ((m = /^\s*export\s+(?:interface|type|enum)\s+([A-Za-z_$][\w$]*)/.exec(line))) {
        symbols.set(`type:${m[1]}`, line.trim().slice(0, 90));
      } else if ((m = /^\s*exports\.([A-Za-z_$][\w$]*)\s*=/.exec(line))) {
        symbols.set(`cjs:${m[1]}`, `exports.${m[1]}`);
      } else if ((m = /\b(?:app|router)\.(get|post|put|patch|delete)\s*\(\s*['"`]([^'"`]+)['"`]/i.exec(line))) {
        symbols.set(`route:${m[1].toUpperCase()} ${m[2]}`, `${m[1].toUpperCase()} ${m[2]}`);
      }
    }
    // Extract module.exports = { a, b, c }
    const cjsBlock = /module\.exports\s*=\s*\{([\s\S]*?)\}/m.exec(content);
    if (cjsBlock) {
      const keys = cjsBlock[1].match(/\b([A-Za-z_$][\w$]*)\s*(?:[:,]|$)/g) || [];
      for (const raw of keys) {
        const name = raw.replace(/[:,]/g, '').trim();
        if (name) symbols.set(`cjs:${name}`, `module.exports.${name}`);
      }
    }
    return symbols;
  }

  if (ext === '.py') {
    for (const line of content.split(/\r?\n/)) {
      let m;
      if ((m = /^(?:async\s+)?def\s+([A-Za-z][A-Za-z0-9_]*)\s*(\([^)]*\))/.exec(line))) {
        symbols.set(`pyfn:${m[1]}`, `def ${m[1]}${m[2].replace(/\s+/g, ' ')}`);
      } else if ((m = /^class\s+([A-Za-z][A-Za-z0-9_]*)/.exec(line))) {
        symbols.set(`pyclass:${m[1]}`, `class ${m[1]}`);
      } else if ((m = /@(?:app|router)\.(get|post|put|patch|delete|route)\s*\(\s*['"]([^'"]+)['"]/.exec(line))) {
        symbols.set(`route:${m[1].toUpperCase()} ${m[2]}`, `${m[1].toUpperCase()} ${m[2]}`);
      }
    }
  }

  return symbols;
}

function runContractDiff(cwd = process.cwd(), opts = {}) {
  const { info } = getStateDir(cwd);
  if (!info.isGit) {
    return { ok: true, isGit: false, breaking: [], changed: [], added: [], message: 'Not a git repository.' };
  }
  const baseInfo = detectBaseRef(info.root, opts.base);
  const changedInfo = getChangedFilesInfo(cwd, opts);
  const refToCompare = (baseInfo.valid && baseInfo.mergeBase) ? baseInfo.mergeBase : 'HEAD';

  const breaking = [];
  const signatureChanged = [];
  const added = [];

  for (const rel of changedInfo.files) {
    const oldRes = runGit(['show', `${refToCompare}:${rel}`], info.root);
    const oldText = oldRes.ok ? oldRes.stdout : '';
    const abs = path.join(info.root, rel);
    const newText = fs.existsSync(abs) && fs.statSync(abs).isFile() ? fs.readFileSync(abs, 'utf8') : '';

    const oldMap = extractContractsFromSource(rel, oldText);
    const newMap = extractContractsFromSource(rel, newText);

    for (const [key, oldSig] of oldMap.entries()) {
      if (!newMap.has(key)) {
        breaking.push({ file: rel, symbol: key, previous: oldSig, reason: 'Exported symbol/route/env removed' });
      } else if (newMap.get(key) !== oldSig && (key.startsWith('fn:') || key.startsWith('pyfn:') || key.startsWith('pkg:'))) {
        signatureChanged.push({ file: rel, symbol: key, previous: oldSig, current: newMap.get(key) });
      }
    }
    for (const [key, newSig] of newMap.entries()) {
      if (!oldMap.has(key)) {
        added.push({ file: rel, symbol: key, current: newSig });
      }
    }
  }

  return {
    ok: breaking.length === 0,
    baseRef: refToCompare,
    breakingCount: breaking.length,
    signatureChangedCount: signatureChanged.length,
    addedCount: added.length,
    breaking,
    signatureChanged,
    added,
  };
}

function generateReviewPack(cwd = process.cwd(), opts = {}) {
  const { info, worktreeDir } = getStateDir(cwd);
  const changed = getChangedFilesInfo(cwd, opts);
  const triage = runTriage(cwd, opts);
  const guard = runGuard(cwd, opts);
  const contracts = runContractDiff(cwd, opts);

  const driftWarning = changed.indexDriftFiles && changed.indexDriftFiles.length > 0;
  const behindBaseWarning = changed.baseInfo && changed.baseInfo.valid && !changed.baseInfo.isAncestor;

  const lines = [
    `# ForgeCore Review Pack`,
    '',
    `- **Generated**: ${isoNow()}`,
    `- **Branch**: \`${info.branch}\` (\`${info.head || 'none'}\`) | **Worktree**: \`${info.worktreeId}\` (linked: \`${info.isWorktree}\`)`,
    `- **Base Ref**: \`${changed.baseInfo ? changed.baseInfo.ref : 'none'}\` (merge-base: \`${changed.baseInfo ? changed.baseInfo.mergeBase : 'none'}\`)`,
    `- **Risk Triage**: **${triage.tierLabel}** (${triage.doorType}) — ${triage.fileCount} files (+${triage.addedLoc} / -${triage.deletedLoc} LOC)`,
    `- **Guard Gate**: ${guard.ok ? 'PASS' : `FAIL (${guard.blockingCount} blocking finding(s))`}`,
    `- **Breaking Contract Surface**: ${contracts.breakingCount === 0 ? 'NONE' : `${contracts.breakingCount} BREAKING removal(s)`}`,
    '',
  ];

  if (behindBaseWarning) {
    lines.push(`> [!WARNING] Branch is behind \`${changed.baseInfo.ref}\` (\`merge-base --is-ancestor\` failed). Diff was anchored safely to merge-base \`${changed.baseInfo.mergeBase}\`.`, '');
  }
  if (driftWarning) {
    lines.push(`> [!CAUTION] **INDEX-ONLY STAGING DRIFT DETECTED**: The following files have BOTH staged changes and unstaged working-tree edits: ${changed.indexDriftFiles.map(f => `\`${f}\``).join(', ')}. Reconcile staging before committing or reviewing!`, '');
  }

  lines.push('## Required Gates for This Tier');
  for (const g of triage.requiredGates) lines.push(`- [ ] ${g}`);
  lines.push('');

  if (guard.findings.length > 0) {
    lines.push('## Guard Findings');
    for (const f of guard.findings) {
      lines.push(`- **[${f.severity}] ${f.id}** \`${f.file}:${f.line}\` — ${f.message}`);
    }
    lines.push('');
  }

  if (contracts.breaking.length > 0 || contracts.signatureChanged.length > 0) {
    lines.push('## Contract Surface Changes');
    for (const b of contracts.breaking) {
      lines.push(`- **[BREAKING] ${b.symbol}** removed in \`${b.file}\` (was: \`${b.previous}\`)`);
    }
    for (const s of contracts.signatureChanged) {
      lines.push(`- **[SIGNATURE] ${s.symbol}** changed in \`${s.file}\`: \`${s.previous}\` -> \`${s.current}\``);
    }
    lines.push('');
  }

  lines.push('## Changed Files');
  for (const f of changed.files) lines.push(`- \`${f}\``);
  lines.push('');

  const cappedDiff = changed.diffText.length > 60000
    ? changed.diffText.slice(0, 60000) + '\n... [diff truncated at 60KB; run git diff <file> for full detail]\n'
    : changed.diffText;

  lines.push('## Unified Diff', '```diff', cappedDiff || '(no tracked diff)', '```', '');

  const outPath = opts.outFile
    ? path.resolve(cwd, opts.outFile)
    : path.join(worktreeDir, 'review-pack.md');
  atomicWrite(outPath, lines.join('\n'));

  return {
    ok: guard.ok && !driftWarning && contracts.breakingCount === 0,
    outPath: toPosix(outPath),
    triage,
    guard,
    contracts,
    indexDriftFiles: changed.indexDriftFiles || [],
    behindBaseWarning: Boolean(behindBaseWarning),
  };
}

module.exports = {
  isProtectedConfigPath,
  checkConfigEdit,
  checkBashBypass,
  runTriage,
  runGuard,
  runContractDiff,
  generateReviewPack,
  getChangedFilesInfo,
};
