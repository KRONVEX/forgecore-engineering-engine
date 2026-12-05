'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  toPosix,
  runShell,
  getStateDir,
  walkFiles,
} = require('./utils.cjs');
const { runGuard, runTriage, runContractDiff } = require('./guards.cjs');

const CODE_EXTS = new Set([
  '.js', '.cjs', '.mjs', '.jsx', '.ts', '.tsx', '.css', '.scss', '.html', '.py', '.go', '.sql',
]);
const JS_TS_EXTS = new Set(['.js', '.cjs', '.mjs', '.jsx', '.ts', '.tsx']);
const TS_EXTS = new Set(['.ts', '.tsx']);
const UI_EXTS = new Set(['.jsx', '.tsx', '.html', '.vue', '.svelte']);
const TEST_FILE_RE = /(^|\/)(__tests__|tests?|spec|e2e)\/|(\.(test|spec)\.[cm]?[jt]sx?|_test\.(go|py)|test_[^/]+\.py)$/i;

const SECRET_SCAN_RULES = [
  { id: 'SECRET_AWS_KEY', re: /\bAKIA[0-9A-Z]{16}\b/, message: 'Hardcoded AWS Access Key ID detected.' },
  { id: 'SECRET_PRIVATE_KEY', re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/, message: 'Private key material detected in source.' },
  { id: 'SECRET_GITHUB_TOKEN', re: /\bgh[pousr]_[A-Za-z0-9_]{30,}\b/, message: 'Hardcoded GitHub token detected.' },
  { id: 'SECRET_OPENAI_STRIPE', re: /\b(?:sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{24,}|sk_live_[A-Za-z0-9]{20,})\b/, message: 'Hardcoded API secret key detected.' },
  { id: 'SECRET_GOOGLE_API', re: /\bAIza[0-9A-Za-z_-]{35}\b/, message: 'Hardcoded Google API key detected.' },
];

function stripLineComment(line) {
  // Lightweight comment detector to avoid flagging pure comment lines
  const trimmed = line.trim();
  if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*') || trimmed.startsWith('#')) {
    return '';
  }
  return line;
}

function auditFileContent(relPath, content) {
  const findings = [];
  const ext = path.extname(relPath).toLowerCase();
  const isJsTs = JS_TS_EXTS.has(ext);
  const isTs = TS_EXTS.has(ext);
  const isUi = UI_EXTS.has(ext);
  const isCss = ext === '.css' || ext === '.scss';
  const isPy = ext === '.py';
  const isTest = TEST_FILE_RE.test(relPath);
  const lines = content.split(/\r?\n/);

  const push = (id, category, severity, line, message, fix) => {
    findings.push({ id, category, severity, file: relPath, line, message, fix });
  };

  // 1. Secret scan on all non-lock text files
  lines.forEach((raw, idx) => {
    for (const rule of SECRET_SCAN_RULES) {
      if (rule.re.test(raw)) {
        push(rule.id, 'security', 'P0', idx + 1, rule.message, 'Move secret to environment variable / secret manager and rotate exposed credential.');
      }
    }
  });

  // 2. Line-by-line & local-window checks
  let waterfallSkipUntil = -1;
  const awaitAssignRe = /^\s*(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*await\s+([^;]+);?\s*$/;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const code = stripLineComment(raw);
    if (!code) continue;
    const lineNo = i + 1;

    // --- Web & React Performance ---
    if (isJsTs && !isTest) {
      // Consecutive independent awaits (Async Waterfall) — grouped per contiguous chain
      if (i > waterfallSkipUntil) {
        const m1 = awaitAssignRe.exec(code);
        if (m1) {
          const chainVars = [m1[1]];
          let j = i + 1;
          while (j < lines.length) {
            const nextCode = stripLineComment(lines[j]);
            const mj = awaitAssignRe.exec(nextCode);
            if (!mj) break;
            const rhs = mj[2];
            const dependsOnChain = chainVars.some(v => new RegExp(`\\b${v}\\b`).test(rhs));
            if (dependsOnChain || chainVars.includes(mj[1])) break;
            chainVars.push(mj[1]);
            j++;
          }
          if (chainVars.length >= 2) {
            waterfallSkipUntil = j - 1;
            push(
              'ASYNC_WATERFALL',
              'web-perf',
              'P1',
              lineNo,
              `${chainVars.length} sequential independent awaits (${chainVars.map(v => `'${v}'`).join(', ')}) create an avoidable I/O waterfall.`,
              `Run in parallel with \`const [${chainVars.join(', ')}] = await Promise.all([...])\`.`
            );
          }
        }
      }

      // Barrel imports: from './components' or './utils/index' (excludes node:, package names, css/json)
      const barrelRe = /\bimport\s+\{[^}]+\}\s+from\s+['"](\.\.?\/(?:[^'"]*\/)?(?:index(?:\.[jt]sx?)?|components|utils|helpers|hooks|lib|shared|ui))['"]/;
      if (barrelRe.test(code)) {
        push(
          'BARREL_IMPORT',
          'web-perf',
          'P2',
          lineNo,
          'Named import from a barrel/index hub can defeat tree-shaking and inflate cold starts.',
          'Import directly from the concrete leaf module path.'
        );
      }

      // Unbounded fetch() without AbortSignal / timeout
      if (/\bfetch\s*\(/.test(code)) {
        const windowText = lines.slice(i, Math.min(lines.length, i + 6)).join(' ');
        if (!/\bsignal\b|\bAbortSignal\b|\bAbortController\b|\btimeout\b/i.test(windowText)) {
          push(
            'UNBOUNDED_FETCH',
            'reliability',
            'P1',
            lineNo,
            'Unbounded `fetch()` call without `AbortSignal.timeout()` or cancellation signal.',
            'Pass `{ signal: AbortSignal.timeout(10_000) }` (or compose via `AbortSignal.any`).'
          );
        }
      }

      // Swallowed catch block
      if (/\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/.test(code) || (/\bcatch\s*(?:\([^)]*\))?\s*\{\s*$/.test(code) && i + 1 < lines.length && /^\s*\}\s*$/.test(lines[i + 1]))) {
        push(
          'SWALLOWED_CATCH',
          'reliability',
          'P1',
          lineNo,
          'Empty `catch` block silently swallows failures.',
          'Log structured error context or rethrow a typed domain error.'
        );
      }

      // Insecure Math.random() near token/secret/auth/session
      if (/\bMath\.random\s*\(\s*\)/.test(code) && /(token|secret|key|password|session|nonce|salt|csrf|auth|otp|pin|id\b)/i.test(code)) {
        push(
          'INSECURE_RANDOM',
          'security',
          'P0',
          lineNo,
          '`Math.random()` is not cryptographically secure for tokens/IDs/secrets.',
          'Use `crypto.randomUUID()` or `crypto.randomBytes()`.'
        );
      }

      // eval / new Function
      if (/\beval\s*\(|\bnew\s+Function\s*\(/.test(code)) {
        push(
          'DYNAMIC_EVAL',
          'security',
          'P0',
          lineNo,
          'Dynamic code execution (`eval` / `new Function`) creates injection and CSP risks.',
          'Replace with a static dispatch table or safe parser.'
        );
      }

      // Derived state anti-pattern in React useEffect
      if (/\buseEffect\s*\(\s*\(\s*\)\s*=>\s*\{/.test(code)) {
        const body = lines.slice(i, Math.min(lines.length, i + 5)).join(' ');
        if (/\bset[A-Z][A-Za-z0-9_]*\s*\(/.test(body)
          && !/\b(fetch|axios|addEventListener|subscribe|setTimeout|setInterval|AbortController|async|await|window\.|document\.)\b/.test(body)) {
          push(
            'DERIVED_USE_EFFECT',
            'react-ts',
            'P2',
            lineNo,
            '`useEffect` appears to synchronize derived state synchronously via `setState`.',
            'Compute derived values directly during render instead of cascading an extra render pass.'
          );
        }
      }
    }

    // --- TypeScript Strictness ---
    if (isTs && !isTest) {
      if (/:\s*any\b|\bas\s+any\b|<any>/.test(code)) {
        push(
          'TS_EXPLICIT_ANY',
          'react-ts',
          'P1',
          lineNo,
          'Explicit `any` disables TypeScript type safety.',
          'Use `unknown` with a type guard or runtime schema validation.'
        );
      }
      if (/\bas\s+unknown\s+as\b/.test(code)) {
        push(
          'TS_DOUBLE_CAST',
          'react-ts',
          'P1',
          lineNo,
          'Unsafe double cast (`as unknown as T`) bypasses compiler verification.',
          'Narrow the type safely or validate with a boundary parser.'
        );
      }
    }

    // --- UI, LCP, Security & Native A11y ---
    if (isUi && !isTest) {
      if (/<img\b[^>]*loading\s*=\s*['"]lazy['"]/i.test(code) && /(hero|banner|lcp|above-fold|fetchpriority\s*=\s*['"]high['"])/i.test(code)) {
        push(
          'LAZY_LCP_IMAGE',
          'web-perf',
          'P1',
          lineNo,
          'Hero/LCP image uses `loading="lazy"`, directly delaying Largest Contentful Paint.',
          'Remove `loading="lazy"` and set `fetchpriority="high"` with explicit `width`/`height`.'
        );
      }
      if (/target\s*=\s*['"]_blank['"]/i.test(code) && !/noopener/i.test(code)) {
        push(
          'TARGET_BLANK_UNSAFE',
          'security',
          'P1',
          lineNo,
          '`target="_blank"` without `rel="noopener noreferrer"` exposes `window.opener`.',
          'Add `rel="noopener noreferrer"`.'
        );
      }
      if (/<(?:div|span)\b[^>]*onClick\s*=/i.test(code) && !/\b(role|onKeyDown|onKeyUp)\s*=/i.test(code)) {
        push(
          'NON_SEMANTIC_CLICKABLE',
          'a11y',
          'P1',
          lineNo,
          'Interactive `onClick` attached to non-semantic `<div>`/`<span>` without keyboard/role support.',
          'Use a native `<button type="button">` or add `role="button"`, `tabIndex={0}`, and keyboard handler.'
        );
      }
      if (/dangerouslySetInnerHTML|\binnerHTML\s*=/.test(code)) {
        push(
          'DANGEROUS_HTML',
          'security',
          'P1',
          lineNo,
          'Direct HTML injection sink (`dangerouslySetInnerHTML` / `innerHTML`).',
          'Render structured JSX/text or sanitize explicitly with a vetted sanitizer.'
        );
      }
    }

    // --- CSS Viewport Unit ---
    if ((isCss || isUi) && /\b100vh\b/.test(code) && !/100dvh|100svh/.test(code)) {
      push(
        'VIEWPORT_100VH',
        'web-perf',
        'P2',
        lineNo,
        '`100vh` can overflow behind mobile browser address bars.',
        'Prefer `100dvh` (or `100svh` for stable initial viewport).'
      );
    }

    // --- SQL Unbounded Query ---
    if (/\bSELECT\s+\*\s+FROM\b/i.test(code) && !/\b(LIMIT|TOP|WHERE|COUNT\()\b/i.test(code)) {
      push(
        'UNBOUNDED_SELECT_STAR',
        'reliability',
        'P1',
        lineNo,
        'Unbounded `SELECT * FROM ...` without `WHERE` or `LIMIT` risks memory/latency spikes.',
        'Select explicit columns and enforce pagination (`LIMIT`).'
      );
    }

    // --- Python Reliability ---
    if (isPy && !isTest) {
      if (/^\s*except(?:\s+[A-Za-z0-9_.,\s()]+)?\s*:\s*pass\s*$/.test(code)
        || (/^\s*except(?:\s+[A-Za-z0-9_.,\s()]+)?\s*:\s*$/.test(code) && i + 1 < lines.length && /^\s*pass\s*$/.test(lines[i + 1]))) {
        push(
          'SWALLOWED_EXCEPT_PASS',
          'reliability',
          'P1',
          lineNo,
          'Bare `except: pass` silently hides runtime failures.',
          'Catch a specific exception type and log or handle explicitly.'
        );
      }
    }

    // --- Test Hygiene & Playwright Anti-Flake Rules ---
    if (isTest) {
      if (/\bwaitForTimeout\s*\(|\btime\.sleep\s*\(/.test(code)) {
        push(
          'FLAKE_SLEEP_WAIT',
          'test-hygiene',
          'P0',
          lineNo,
          'Fixed sleep (`waitForTimeout` / `time.sleep`) causes slow, flaky tests.',
          'Await a deterministic web-first assertion (`expect(locator).toBeVisible()`) or real event.'
        );
      }
      if (/waitForLoadState\s*\(\s*['"]networkidle['"]\s*\)/.test(code)) {
        push(
          'FLAKE_NETWORKIDLE',
          'test-hygiene',
          'P1',
          lineNo,
          "`waitForLoadState('networkidle')` is discouraged and flakes on background polling/analytics.",
          'Wait for the specific UI landmark or network response instead.'
        );
      }
      if (/\.nth\s*\(\s*\d+\s*\)/.test(code)) {
        push(
          'FLAKE_BRITTLE_NTH',
          'test-hygiene',
          'P2',
          lineNo,
          'Positional `.nth()` locator breaks easily on minor layout changes.',
          'Prefer semantic `getByRole`, `getByLabel`, or scoped `filter({ hasText })`.'
        );
      }
    }
  }

  return findings;
}

function auditCode(cwd = process.cwd(), opts = {}) {
  const { info } = getStateDir(cwd);
  let targetFiles = [];
  if (opts.files && opts.files.length > 0) {
    targetFiles = opts.files.map(f => (path.isAbsolute(f) ? f : path.resolve(info.root, f)));
  } else {
    const scanRoot = opts.target ? path.resolve(cwd, opts.target) : info.root;
    targetFiles = walkFiles(scanRoot, { exts: CODE_EXTS, maxFiles: opts.maxFiles || 2000 });
  }

  const allFindings = [];
  let scannedCount = 0;

  for (const abs of targetFiles) {
    if (!fs.existsSync(abs)) continue;
    let stat;
    try { stat = fs.statSync(abs); } catch { continue; }
    if (!stat.isFile() || stat.size > 512 * 1024) continue;
    const rel = toPosix(path.relative(info.root, abs));
    const content = fs.readFileSync(abs, 'utf8');
    scannedCount++;
    const fileFindings = auditFileContent(rel, content);
    allFindings.push(...fileFindings);
  }

  const bySeverity = { P0: 0, P1: 0, P2: 0 };
  const byCategory = {};
  for (const f of allFindings) {
    bySeverity[f.severity] = (bySeverity[f.severity] || 0) + 1;
    byCategory[f.category] = (byCategory[f.category] || 0) + 1;
  }

  const penalty = bySeverity.P0 * 20 + bySeverity.P1 * 8 + bySeverity.P2 * 2;
  const score = Math.max(0, 100 - penalty);
  const blockingCount = bySeverity.P0 + (opts.strict ? bySeverity.P1 : 0);

  return {
    ok: blockingCount === 0,
    score,
    scannedFiles: scannedCount,
    totalFindings: allFindings.length,
    blockingCount,
    bySeverity,
    byCategory,
    findings: allFindings,
  };
}

function detectToolchain(root) {
  const pkgPath = path.join(root, 'package.json');
  const pkg = fs.existsSync(pkgPath) ? (() => { try { return JSON.parse(fs.readFileSync(pkgPath, 'utf8')); } catch { return null; } })() : null;
  const scripts = (pkg && pkg.scripts) || {};

  let pm = 'npm';
  if (fs.existsSync(path.join(root, 'pnpm-lock.yaml'))) pm = 'pnpm';
  else if (fs.existsSync(path.join(root, 'yarn.lock'))) pm = 'yarn';

  const pmRun = s => (pm === 'npm' ? `npm run ${s}` : `${pm} ${s}`);

  const phases = {
    build: null,
    types: null,
    lint: null,
    tests: null,
  };

  if (pkg) {
    if (scripts.build) phases.build = pmRun('build');
    if (scripts.typecheck) phases.types = pmRun('typecheck');
    else if (scripts['type-check']) phases.types = pmRun('type-check');
    else if (fs.existsSync(path.join(root, 'tsconfig.json')) && fs.existsSync(path.join(root, 'node_modules', '.bin', 'tsc'))) {
      phases.types = 'npx tsc --noEmit';
    }
    if (scripts.lint) phases.lint = pmRun('lint');
    if (scripts.test && !/no test specified/i.test(scripts.test)) {
      phases.tests = pm === 'npm' ? 'npm test' : `${pm} test`;
    }
  } else if (fs.existsSync(path.join(root, 'Cargo.toml'))) {
    phases.build = 'cargo check';
    phases.lint = 'cargo clippy -- -D warnings';
    phases.tests = 'cargo test';
  } else if (fs.existsSync(path.join(root, 'go.mod'))) {
    phases.build = 'go build ./...';
    phases.lint = 'go vet ./...';
    phases.tests = 'go test ./...';
  } else if (fs.existsSync(path.join(root, 'pyproject.toml')) || fs.existsSync(path.join(root, 'pytest.ini'))) {
    phases.tests = 'pytest';
  }

  return { pm, hasPackageJson: Boolean(pkg), phases };
}

function runVerify(cwd = process.cwd(), opts = {}) {
  const { info } = getStateDir(cwd);
  const toolchain = detectToolchain(info.root);
  const requested = opts.phases && opts.phases.length > 0
    ? new Set(opts.phases)
    : new Set(['build', 'types', 'lint', 'tests', 'guard', 'contracts']);

  const results = [];
  let failedPhases = 0;

  for (const phaseName of ['build', 'types', 'lint', 'tests']) {
    if (!requested.has(phaseName)) continue;
    const cmd = (opts.custom && opts.custom[phaseName]) || toolchain.phases[phaseName];
    if (!cmd) {
      results.push({ phase: phaseName, status: 'SKIPPED', reason: 'Not configured in project' });
      continue;
    }
    const r = runShell(cmd, info.root, opts.timeoutMs || 180000);
    const tail = (r.stdout + '\n' + r.stderr).trim().split('\n').slice(-10).join('\n');
    if (!r.ok) failedPhases++;
    results.push({
      phase: phaseName,
      status: r.ok ? 'PASS' : 'FAIL',
      cmd,
      code: r.code,
      durationMs: r.durationMs,
      outputTail: tail,
    });
  }

  if (requested.has('guard')) {
    const g = runGuard(info.root, { base: opts.base, strict: opts.strict });
    if (!g.ok) failedPhases++;
    results.push({
      phase: 'guard',
      status: g.ok ? 'PASS' : 'FAIL',
      blockingCount: g.blockingCount,
      totalFindings: g.totalFindings,
      findings: g.findings.slice(0, 10),
    });
  }

  if (requested.has('contracts')) {
    const triage = runTriage(info.root, { base: opts.base });
    const contracts = runContractDiff(info.root, { base: opts.base });
    const contractOk = contracts.breakingCount === 0;
    if (!contractOk) failedPhases++;
    results.push({
      phase: 'contracts',
      status: contractOk ? 'PASS' : 'FAIL',
      tier: triage.tierLabel,
      doorType: triage.doorType,
      breakingCount: contracts.breakingCount,
      breaking: contracts.breaking,
      indexDriftFiles: triage.indexDriftFiles,
    });
  }

  return {
    ok: failedPhases === 0,
    root: info.root,
    toolchain: toolchain.pm,
    failedPhases,
    results,
  };
}

module.exports = {
  auditFileContent,
  auditCode,
  detectToolchain,
  runVerify,
};
