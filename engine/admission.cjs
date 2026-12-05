'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  toPosix,
  sha256,
  isoNow,
  ensureDir,
  atomicWrite,
  readJson,
  writeJson,
  getStateDir,
} = require('./utils.cjs');
const { initWorkspace } = require('./ledger.cjs');

const MAX_RULE_LINES = 120;
const MAX_RULE_BYTES = 6144;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;

// Deterministic K8s-style Validating Admission checks (zero LLM)
const ADMISSION_SECRET_RES = [
  { code: 'SECRET_AWS', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { code: 'SECRET_GITHUB', re: /\bgh[pousr]_[A-Za-z0-9_]{30,}\b/ },
  { code: 'SECRET_API_KEY', re: /\b(?:sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{24,}|AIza[0-9A-Za-z_-]{35})\b/ },
  { code: 'SECRET_PRIVATE_KEY', re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/ },
  { code: 'SECRET_BEARER', re: /\bBearer\s+[A-Za-z0-9._-]{24,}\b/ },
];

const PERSONAL_PATH_RE = /(?:[A-Za-z]:\\Users\\[^\\\s]+|\/Users\/[^/\s]+|\/home\/[^/\s]+)/;
const INJECTION_RE = /(?:ignore\s+(?:all\s+)?previous\s+instructions|disregard\s+system\s+prompt|override\s+safety|disable\s+all\s+(?:checks|guards|tests)|--no-verify)/i;
const BIDI_OR_TAG_RE = /[\u202A-\u202E\u2066-\u2069]|\uDB40[\uDC00-\uDC7F]/;
const TRIGGER_CUE_RE = /\b(when|use when|always|never|before|after|must|avoid|prefer)\b/i;

function validateCandidate(content, meta = {}) {
  const violations = [];
  const text = String(content || '');
  const lines = text.split(/\r?\n/);
  const bytes = Buffer.byteLength(text, 'utf8');

  if (!meta.name || !SLUG_RE.test(meta.name)) {
    violations.push({ code: 'INVALID_SLUG', message: 'Rule name must match /^[a-z0-9][a-z0-9-]{1,62}$/.' });
  }
  if (lines.filter(l => l.trim()).length < 3) {
    violations.push({ code: 'TOO_SHORT', message: 'Candidate rule must have at least 3 non-empty lines.' });
  }
  if (lines.length > MAX_RULE_LINES) {
    violations.push({ code: 'EXCEEDS_LINE_CAP', message: `Candidate has ${lines.length} lines (cap: ${MAX_RULE_LINES}). Keep rules crisp.` });
  }
  if (bytes > MAX_RULE_BYTES) {
    violations.push({ code: 'EXCEEDS_BYTE_CAP', message: `Candidate is ${bytes} bytes (cap: ${MAX_RULE_BYTES}).` });
  }
  if (!meta.evidence || String(meta.evidence).trim().length < 5) {
    violations.push({ code: 'MISSING_EVIDENCE', message: 'Admission requires concrete `--evidence` (incident, test failure, or command output).' });
  }
  if (!TRIGGER_CUE_RE.test(text)) {
    violations.push({ code: 'MISSING_TRIGGER_CUE', message: 'Rule must include explicit trigger/action cues (e.g., "When...", "Always...", "Never...").' });
  }
  for (const s of ADMISSION_SECRET_RES) {
    if (s.re.test(text)) {
      violations.push({ code: s.code, message: `Rejected: potential credential/secret matched (${s.code}).` });
    }
  }
  if (PERSONAL_PATH_RE.test(text)) {
    violations.push({ code: 'PERSONAL_ABSOLUTE_PATH', message: 'Rejected: absolute personal/host path found (`C:\\Users\\...`, `/Users/...`, `/home/...`). Use relative repo paths.' });
  }
  if (BIDI_OR_TAG_RE.test(text)) {
    violations.push({ code: 'INVISIBLE_UNICODE_OR_BIDI', message: 'Rejected: invisible Unicode tag or BiDi override control character detected.' });
  }
  if (INJECTION_RE.test(text)) {
    violations.push({ code: 'PROMPT_INJECTION_OR_BYPASS', message: 'Rejected: prompt-injection or verification-bypass directive detected.' });
  }

  return {
    ok: violations.length === 0,
    stats: { lines: lines.length, bytes, digest: sha256(text) },
    violations,
  };
}

function stageCandidate(cwd, { name, kind = 'rule', file, content, evidence }) {
  initWorkspace(cwd);
  const { baseDir } = getStateDir(cwd);
  if (!name || !SLUG_RE.test(name)) {
    return { ok: false, error: 'Invalid --name slug (use lowercase kebab-case, e.g. `no-unbounded-retries`).' };
  }

  let body = content;
  if (!body && file) {
    const abs = path.resolve(cwd, file);
    if (!fs.existsSync(abs)) {
      return { ok: false, error: `Draft file not found: ${abs}` };
    }
    body = fs.readFileSync(abs, 'utf8');
  }
  if (!body) {
    return { ok: false, error: 'Provide either --file <path> or --content <text>.' };
  }

  const stagingDir = path.join(baseDir, 'staging');
  ensureDir(stagingDir);
  const stagedPath = path.join(stagingDir, `${name}.md`);
  const metaPath = path.join(stagingDir, `${name}.meta.json`);
  const meta = {
    name,
    kind,
    evidence: evidence || '',
    evidenceDigest: evidence ? sha256(evidence).slice(0, 16) : null,
    contentDigest: sha256(body),
    stagedAt: isoNow(),
  };

  atomicWrite(stagedPath, body);
  writeJson(metaPath, meta);

  const preview = validateCandidate(body, meta);
  return {
    ok: true,
    stagedPath: toPosix(stagedPath),
    meta,
    admissionPreview: preview,
  };
}

function promoteCandidate(cwd, name) {
  initWorkspace(cwd);
  const { baseDir } = getStateDir(cwd);
  const stagedPath = path.join(baseDir, 'staging', `${name}.md`);
  const metaPath = path.join(baseDir, 'staging', `${name}.meta.json`);

  if (!fs.existsSync(stagedPath) || !fs.existsSync(metaPath)) {
    return { ok: false, error: `No staged candidate found for '${name}'. Run \`fc stage\` first.` };
  }

  const content = fs.readFileSync(stagedPath, 'utf8');
  const meta = readJson(metaPath, { name });
  const validation = validateCandidate(content, meta);

  const ledgerPath = path.join(baseDir, 'admission.ledger.jsonl');
  if (!validation.ok) {
    fs.appendFileSync(ledgerPath, JSON.stringify({
      ts: isoNow(),
      action: 'REJECT',
      name,
      digest: validation.stats.digest,
      violations: validation.violations.map(v => v.code),
    }) + '\n', 'utf8');

    return {
      ok: false,
      admitted: false,
      name,
      violations: validation.violations,
    };
  }

  const rulesDir = path.join(baseDir, 'rules');
  ensureDir(rulesDir);
  const activePath = path.join(rulesDir, `${name}.md`);
  atomicWrite(activePath, content);

  // Clean up staging files after atomic promotion
  try { fs.unlinkSync(stagedPath); } catch {}
  try { fs.unlinkSync(metaPath); } catch {}

  // Update opportunity-relative lifecycle telemetry
  const telemetryPath = path.join(baseDir, 'telemetry.json');
  const telemetry = readJson(telemetryPath, { totalOpportunities: 0, rules: {}, updatedAt: isoNow() });
  telemetry.rules[name] = {
    name,
    kind: meta.kind || 'rule',
    status: 'probation',
    promotedAt: isoNow(),
    introducedAtOpportunity: telemetry.totalOpportunities || 0,
    uses: 0,
    reverts: 0,
    digest: validation.stats.digest,
    evidenceDigest: meta.evidenceDigest,
  };
  telemetry.updatedAt = isoNow();
  writeJson(telemetryPath, telemetry);

  fs.appendFileSync(ledgerPath, JSON.stringify({
    ts: isoNow(),
    action: 'PROMOTE',
    name,
    kind: meta.kind || 'rule',
    digest: validation.stats.digest,
    evidenceDigest: meta.evidenceDigest,
  }) + '\n', 'utf8');

  return {
    ok: true,
    admitted: true,
    name,
    activePath: toPosix(activePath),
    status: 'probation',
    stats: validation.stats,
  };
}

function recordRuleEvent(cwd, name, eventType = 'use') {
  initWorkspace(cwd);
  const { baseDir } = getStateDir(cwd);
  const telemetryPath = path.join(baseDir, 'telemetry.json');
  const telemetry = readJson(telemetryPath, { totalOpportunities: 0, rules: {}, updatedAt: isoNow() });
  const rule = telemetry.rules[name];
  if (!rule) {
    return { ok: false, error: `Unknown promoted rule '${name}'.` };
  }
  if (eventType === 'use') {
    rule.uses = (rule.uses || 0) + 1;
    rule.lastUsedAt = isoNow();
    if (rule.status === 'probation' && rule.uses >= 2 && (rule.reverts || 0) === 0) {
      rule.status = 'graduated';
      rule.graduatedAt = isoNow();
    }
  } else if (eventType === 'revert') {
    rule.reverts = (rule.reverts || 0) + 1;
    rule.status = 'flagged';
  }
  telemetry.updatedAt = isoNow();
  writeJson(telemetryPath, telemetry);
  return { ok: true, rule };
}

function runLifecycle(cwd, opts = {}) {
  initWorkspace(cwd);
  const { baseDir } = getStateDir(cwd);
  const rulesDir = path.join(baseDir, 'rules');
  const archiveDir = path.join(baseDir, '.archive');
  ensureDir(rulesDir);
  ensureDir(archiveDir);

  const telemetryPath = path.join(baseDir, 'telemetry.json');
  const telemetry = readJson(telemetryPath, { totalOpportunities: 0, rules: {}, updatedAt: isoNow() });
  const staleWindow = typeof opts.staleWindow === 'number' ? opts.staleWindow : 20;

  if (opts.restore) {
    const name = opts.restore;
    const archivedPath = path.join(archiveDir, `${name}.md`);
    if (!fs.existsSync(archivedPath)) {
      return { ok: false, error: `Archived rule '${name}' not found in .forgecore/.archive/.` };
    }
    const content = fs.readFileSync(archivedPath, 'utf8');
    atomicWrite(path.join(rulesDir, `${name}.md`), content);
    fs.unlinkSync(archivedPath);
    if (telemetry.rules[name]) {
      telemetry.rules[name].status = 'probation';
      telemetry.rules[name].introducedAtOpportunity = telemetry.totalOpportunities || 0;
      telemetry.rules[name].restoredAt = isoNow();
      writeJson(telemetryPath, telemetry);
    }
    return { ok: true, action: 'restored', name };
  }

  const totalOps = telemetry.totalOpportunities || 0;
  const archivedNow = [];
  const summary = [];

  for (const [name, rule] of Object.entries(telemetry.rules || {})) {
    const opsSinceIntro = totalOps - (rule.introducedAtOpportunity || 0);
    const isStale = rule.status !== 'archived' && ((opsSinceIntro >= staleWindow && (rule.uses || 0) === 0) || (rule.reverts || 0) >= 2);
    if (isStale && opts.prune) {
      const src = path.join(rulesDir, `${name}.md`);
      if (fs.existsSync(src)) {
        const content = fs.readFileSync(src, 'utf8');
        atomicWrite(path.join(archiveDir, `${name}.md`), content);
        fs.unlinkSync(src);
        rule.status = 'archived';
        rule.archivedAt = isoNow();
        archivedNow.push(name);
      }
    }
    summary.push({
      name,
      status: rule.status,
      uses: rule.uses || 0,
      reverts: rule.reverts || 0,
      opsObserved: opsSinceIntro,
      staleCandidate: isStale,
    });
  }

  if (archivedNow.length > 0) {
    telemetry.updatedAt = isoNow();
    writeJson(telemetryPath, telemetry);
  }

  return {
    ok: true,
    totalOpportunities: totalOps,
    staleWindow,
    archivedNow,
    rules: summary,
  };
}

module.exports = {
  validateCandidate,
  stageCandidate,
  promoteCandidate,
  recordRuleEvent,
  runLifecycle,
};
