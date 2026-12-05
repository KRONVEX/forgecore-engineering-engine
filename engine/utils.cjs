'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  'out',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.turbo',
  '.forgecore',
  'coverage',
  'vendor',
  '.venv',
  'venv',
  '__pycache__',
  'target',
  '.cache',
]);

const BINARY_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.ico', '.bmp', '.pdf',
  '.zip', '.tar', '.gz', '.7z', '.rar', '.woff', '.woff2', '.ttf', '.eot',
  '.mp3', '.mp4', '.mov', '.avi', '.wasm', '.exe', '.dll', '.so', '.dylib',
  '.sqlite', '.db', '.pyc', '.class', '.jar',
]);

function toPosix(p) {
  return String(p || '').replace(/\\/g, '/');
}

function resolveRealPath(p) {
  const abs = path.resolve(p || process.cwd());
  try {
    return fs.realpathSync.native ? fs.realpathSync.native(abs) : fs.realpathSync(abs);
  } catch {
    return abs;
  }
}

function sha256(content) {
  return crypto.createHash('sha256').update(String(content)).digest('hex');
}

function isoNow() {
  return new Date().toISOString();
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function atomicWrite(filePath, content) {
  ensureDir(path.dirname(filePath));
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2, 8)}`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  try {
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    // Windows antivirus or indexer can briefly hold a handle during rename
    try {
      fs.copyFileSync(tmpPath, filePath);
      fs.unlinkSync(tmpPath);
    } catch {
      try { fs.unlinkSync(tmpPath); } catch {}
      throw err;
    }
  }
}

function readJson(filePath, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, obj) {
  atomicWrite(filePath, JSON.stringify(obj, null, 2) + '\n');
}

function runGit(args, cwd = process.cwd(), opts = {}) {
  const res = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: opts.maxBuffer || 16 * 1024 * 1024,
    timeout: opts.timeout || 30000,
  });
  return {
    ok: !res.error && res.status === 0,
    code: typeof res.status === 'number' ? res.status : 1,
    stdout: (res.stdout || '').replace(/\r\n/g, '\n'),
    stderr: (res.stderr || '').replace(/\r\n/g, '\n'),
    error: res.error ? res.error.message : null,
  };
}

function runShell(command, cwd = process.cwd(), timeoutMs = 180000) {
  const start = Date.now();
  const res = spawnSync(command, {
    cwd,
    shell: true,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
    timeout: timeoutMs,
  });
  const durationMs = Date.now() - start;
  return {
    ok: !res.error && res.status === 0,
    code: typeof res.status === 'number' ? res.status : 1,
    stdout: (res.stdout || '').replace(/\r\n/g, '\n'),
    stderr: (res.stderr || '').replace(/\r\n/g, '\n'),
    durationMs,
    timedOut: !!(res.error && res.error.code === 'ETIMEDOUT'),
    error: res.error ? res.error.message : null,
  };
}

function getWorktreeInfo(cwd = process.cwd()) {
  const realCwd = resolveRealPath(cwd);
  const top = runGit(['rev-parse', '--show-toplevel'], realCwd);
  if (!top.ok) {
    return {
      isGit: false,
      root: realCwd,
      branch: 'no-git',
      head: null,
      isWorktree: false,
      isSubmodule: false,
      superproject: null,
      worktreeId: sha256(toPosix(realCwd).toLowerCase()).slice(0, 12),
    };
  }
  const root = resolveRealPath(top.stdout.trim());
  const gitDirRes = runGit(['rev-parse', '--git-dir'], root);
  const commonDirRes = runGit(['rev-parse', '--git-common-dir'], root);
  const branchRes = runGit(['rev-parse', '--abbrev-ref', 'HEAD'], root);
  const headRes = runGit(['rev-parse', '--short', 'HEAD'], root);
  const superRes = runGit(['rev-parse', '--show-superproject-working-tree'], root);

  const gitDir = gitDirRes.ok ? resolveRealPath(path.resolve(root, gitDirRes.stdout.trim())) : null;
  const commonDir = commonDirRes.ok ? resolveRealPath(path.resolve(root, commonDirRes.stdout.trim())) : null;
  const superproject = superRes.ok && superRes.stdout.trim() ? resolveRealPath(superRes.stdout.trim()) : null;

  return {
    isGit: true,
    root,
    branch: branchRes.ok ? branchRes.stdout.trim() : 'detached',
    head: headRes.ok ? headRes.stdout.trim() : null,
    gitDir,
    commonDir,
    isWorktree: Boolean(gitDir && commonDir && gitDir !== commonDir),
    isSubmodule: Boolean(superproject),
    superproject,
    worktreeId: sha256(toPosix(root).toLowerCase()).slice(0, 12),
  };
}

function getStateDir(cwd = process.cwd()) {
  const info = getWorktreeInfo(cwd);
  return {
    info,
    baseDir: path.join(info.root, '.forgecore'),
    worktreeDir: path.join(info.root, '.forgecore', 'worktrees', info.worktreeId),
  };
}

function detectBaseRef(cwd, explicitBase) {
  if (explicitBase) {
    const check = runGit(['rev-parse', '--verify', explicitBase], cwd);
    if (check.ok) {
      const anc = runGit(['merge-base', '--is-ancestor', explicitBase, 'HEAD'], cwd);
      const mb = runGit(['merge-base', explicitBase, 'HEAD'], cwd);
      return {
        ref: explicitBase,
        valid: true,
        isAncestor: anc.ok,
        mergeBase: mb.ok ? mb.stdout.trim() : explicitBase,
      };
    }
    return { ref: explicitBase, valid: false, isAncestor: false, mergeBase: null };
  }

  const candidates = ['origin/main', 'main', 'origin/master', 'master', 'HEAD~1'];
  const currentBranch = runGit(['rev-parse', '--abbrev-ref', 'HEAD'], cwd).stdout.trim();
  for (const c of candidates) {
    if (c === currentBranch) continue;
    const v = runGit(['rev-parse', '--verify', c], cwd);
    if (v.ok) {
      const anc = runGit(['merge-base', '--is-ancestor', c, 'HEAD'], cwd);
      const mb = runGit(['merge-base', c, 'HEAD'], cwd);
      return {
        ref: c,
        valid: true,
        isAncestor: anc.ok,
        mergeBase: mb.ok ? mb.stdout.trim() : c,
      };
    }
  }
  const hasHead = runGit(['rev-parse', '--verify', 'HEAD'], cwd).ok;
  return {
    ref: hasHead ? 'HEAD' : null,
    valid: hasHead,
    isAncestor: true,
    mergeBase: hasHead ? 'HEAD' : null,
  };
}

function walkFiles(targetPath, opts = {}) {
  const maxFiles = opts.maxFiles || 5000;
  const maxBytes = opts.maxBytes || 512 * 1024;
  const exts = opts.exts || null;
  const results = [];

  function visit(p) {
    if (results.length >= maxFiles) return;
    let stat;
    try {
      stat = fs.lstatSync(p);
    } catch {
      return;
    }
    if (stat.isSymbolicLink()) return;
    if (stat.isDirectory()) {
      const base = path.basename(p);
      if (IGNORED_DIRS.has(base) && p !== targetPath) return;
      let entries;
      try {
        entries = fs.readdirSync(p);
      } catch {
        return;
      }
      entries.sort();
      for (const entry of entries) {
        visit(path.join(p, entry));
        if (results.length >= maxFiles) break;
      }
    } else if (stat.isFile()) {
      if (stat.size > maxBytes) return;
      const ext = path.extname(p).toLowerCase();
      if (BINARY_EXTS.has(ext)) return;
      if (exts && !exts.has(ext)) return;
      results.push(p);
    }
  }

  visit(path.resolve(targetPath));
  return results;
}

module.exports = {
  IGNORED_DIRS,
  BINARY_EXTS,
  toPosix,
  resolveRealPath,
  sha256,
  isoNow,
  ensureDir,
  atomicWrite,
  readJson,
  writeJson,
  runGit,
  runShell,
  getWorktreeInfo,
  getStateDir,
  detectBaseRef,
  walkFiles,
};
