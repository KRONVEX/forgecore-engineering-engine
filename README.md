<p align="center">
  <img src="./assets/forgecore-banner.svg" alt="ForgeCore v1.0 — Principal Software Engineering &amp; Agent Harness Engine" width="100%" />
</p>

<p align="center">
  <strong>Language:</strong>
  <a href="README.md"><strong>English</strong></a> |
  <a href="README.ar.md">العربية</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Version-1.0.0-f59e0b?style=for-the-badge" alt="Version 1.0.0" />
  <img src="https://img.shields.io/badge/Dependencies-0%20(Pure%20Node.js%20%3E%3D18)-10b981?style=for-the-badge" alt="Zero Dependencies" />
  <img src="https://img.shields.io/badge/LLM%20Cost-%240%20Deterministic-38bdf8?style=for-the-badge" alt="$0 LLM Cost" />
  <img src="https://img.shields.io/badge/E2E%20Verified-16%2F16%20Pass-10b981?style=for-the-badge" alt="16/16 E2E Verified" />
  <img src="https://img.shields.io/badge/License-MIT-6366f1?style=for-the-badge" alt="MIT License" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/-Node.js%2018+-339933?logo=nodedotjs&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/-TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/-React%20%26%20Next.js-149ECA?logo=react&logoColor=white" alt="React" />
  <img src="https://img.shields.io/badge/-Python-3776AB?logo=python&logoColor=white" alt="Python" />
  <img src="https://img.shields.io/badge/-Go-00ADD8?logo=go&logoColor=white" alt="Go" />
  <img src="https://img.shields.io/badge/-Playwright%20CLI-2EAD33?logo=playwright&logoColor=white" alt="Playwright" />
  <img src="https://img.shields.io/badge/-Git%20Worktrees-F05032?logo=git&logoColor=white" alt="Git" />
</p>

<p align="center">
  <a href="#-why-forgecore">Why ForgeCore</a> ·
  <a href="#%EF%B8%8F-architecture--live-preview">Architecture</a> ·
  <a href="#-quick-start--cli-cookbook">Quick Start</a> ·
  <a href="#-rule-catalog--real-catches">22+ Rules</a> ·
  <a href="#-single-door-hooks">Hooks</a> ·
  <a href="#-self-learning-admission">Admission</a> ·
  <a href="#-verified-1616-e2e-scorecard">E2E Proof</a> ·
  <a href="#-supported-platforms-16">16 Platforms</a>
</p>

<div align="center">

<table aria-label="ForgeCore Core Capabilities">
<tr>
<td width="33%" align="center">
  <img src="./assets/icon-triage.svg" width="46" height="46" alt="Risk Triage" /><br />
  <strong>Risk-Proportional Triage</strong><br />
  <sub>Auto-routes Tier 0–3 &amp; One-Way vs Two-Way Doors · <code>&lt;650</code> tok <code>SKILL.md</code></sub>
</td>
<td width="33%" align="center">
  <img src="./assets/icon-gates.svg" width="46" height="46" alt="Deterministic Gates" /><br />
  <strong>Anti-Cheat &amp; Contract Gates</strong><br />
  <sub><code>guard</code> · <code>contract-diff</code> · 22+ rule <code>audit</code> · 6-Phase <code>verify</code> · <code>INDEX</code> drift</sub>
</td>
<td width="33%" align="center">
  <img src="./assets/icon-hooks.svg" width="46" height="46" alt="Hooks and Admission" /><br />
  <strong>Single-Door Hooks &amp; Learning</strong><br />
  <sub>Config Protection · <code>--no-verify</code> blocker · K8s <code>stage → promote → .archive/</code></sub>
</td>
</tr>
</table>

</div>

> **Your agent already writes code fast. ForgeCore gives it Principal-Engineer judgment and deterministic guardrails.**
> ```text
> triage -> spec -> slice -> red-green-tdd -> guard -> contract-diff -> audit -> 6-phase verify -> ship -> safe learn
> ```

---

## 🔥 Why ForgeCore?

<p align="center">
  <img src="./assets/forgecore-vs-chaos.svg" alt="Without ForgeCore vs With ForgeCore v1.0 Comparison" width="100%" />
</p>

Prompt-only skills tell an agent *"be careful"* and hope for the best. Under pressure, agents still skip tests, disable linters, loop 8 times on a broken assumption, ship sequential `await` waterfalls, or break exported APIs.

**ForgeCore** replaces hope with **6 orthogonal, zero-dependency Pure Node.js engines** that work identically on **Windows, macOS, and Linux**:

| Pillar | Engine Module | What It Replaces | Deterministic Guarantee |
|---|---|---|---|
| **P1 — Risk Triage & Four Iron Laws** | [`engine/guards.cjs`](engine/guards.cjs) + [`SKILL.md`](SKILL.md) | Heavy ceremony on typos & YOLO edits on migrations | Classifies diffs into **Tier 0–3** & **One-Way vs. Two-Way Doors**; keeps `SKILL.md` under **`<650` tokens** with 5 on-demand playbooks. |
| **P2 — Compaction-Proof Ledger & 3-Fix Breaker** | [`engine/ledger.cjs`](engine/ledger.cjs) | Amnesia after context compaction & endless patch loops | Validates `SPEC-*.md` (`plan-check`), requires fresh **Exit 0** (`task-done`), trips the **3-Fix Architectural Circuit Breaker**, and isolates `Ruling:` ADRs per `git worktree`. |
| **P3 — Anti-Cheat, Contracts & Review Pack** | [`engine/guards.cjs`](engine/guards.cjs) | `.skip()` cheats, silent API breaks & stale staged diffs | Blocks `.skip`/`.only`, net deleted tests, `@ts-ignore`/`eslint-disable`/`# noqa`, config tampering, removed JS/TS/Py exports/routes/`.env` keys, and **`INDEX-only` staging drift**. |
| **P4 — 22+ Rule Static Auditor & 6-Phase Verify** | [`engine/verify-audit.cjs`](engine/verify-audit.cjs) | Prose-only Web/Backend checklists & manual QA | Catches grouped `ASYNC_WATERFALL`s (zero false positives on dependent `resp.json()`), barrels, `any`, lazy LCP, A11y, unbounded `fetch`/`SELECT *`, `Math.random` tokens & Playwright flakes in `<25ms`. |
| **P5 — Single-Door Fail-Open Hook Dispatcher** | [`engine/fc-hooks.cjs`](engine/fc-hooks.cjs) | 57 KB inline `hooks.json` blobs & slow per-edit checks | One Node entrypoint (`minimal \| standard \| strict`), Config Protection, `--no-verify` / force-push blocker, `<5ms` `PostToolUse` accumulator -> 1 batched `Stop` pass, auto `PreCompact` snapshot. |
| **P6 — K8s-Style Safe Self-Learning** | [`engine/admission.cjs`](engine/admission.cjs) | Prompt injection, leaked secrets & hard-deleted rules | Separates proposal (`stage`) from deterministic validation (`promote`: scans secrets, personal paths, BiDi/invisible Unicode, injection, line/byte caps) + opportunity-relative reversible `.archive/`. |

---

## 🏗️ Architecture & Live Preview

<p align="center">
  <img src="./assets/forgecore-architecture.svg" alt="ForgeCore 6-Pillar Deterministic Engineering Pipeline" width="100%" />
</p>

<p align="center">
  <img src="./assets/forgecore-terminal-preview.svg" alt="ForgeCore Live CLI Output Preview" width="100%" />
</p>

---

## ⚡ Quick Start & CLI Cookbook

> [!IMPORTANT]
> **Zero `npm install`. Zero Python. Zero Docker. Zero native binaries.**  
> ForgeCore runs on pure **Node.js 18+ stdlib** across Windows (PowerShell / cmd), macOS, and Linux.

### 1. Install Once Across All 16 AI Platforms

```bash
# Install globally into all 16 supported AI coding agent skill directories:
node scripts/forgecore-install.cjs --all

# Check live installation status across all 16 platforms:
node scripts/forgecore-install.cjs --status

# Run the complete 16-suite real-Git & worktree E2E verification harness:
node tests/e2e-test.cjs
```

### 2. Core Workflow Commands (`node scripts/cli.cjs <cmd>`)

```bash
# Step 0 — Initialize .forgecore/ ledger & inspect Git, worktree & toolchain health:
node scripts/cli.cjs init
node scripts/cli.cjs doctor

# Step 1 — Classify diff risk tier (Tier 0-3 · One-Way vs Two-Way Door + required gates):
node scripts/cli.cjs triage --base main

# Step 2 — Validate a Tier 2-3 Delta Spec before coding (0-100 score; rejects TBDs):
node scripts/cli.cjs plan-check ./SPEC-oauth-pkce.md

# Step 3 — Track vertical slices & enforce fresh Exit-0 verification + 3-Fix Breaker:
node scripts/cli.cjs task-start --id T-1 --title "Add PKCE verifier" --tier "Tier 2" --files src/auth/pkce.ts
node scripts/cli.cjs task-done  --id T-1 --cmd "npm test" --summary "Verified PKCE + 401 mismatch path"

# Step 4 — Record architectural Rulings (ADRs) & compaction-proof worktree checkpoints:
node scripts/cli.cjs ruling --scope db --decision "Expand-Contract user_id rename" --why "Zero-downtime deploy" --cost "Old pods fail on dropped col"
node scripts/cli.cjs checkpoint --note "Slice 1 verified" --next "Run contract-diff and review-pack"

# Step 5 — Run all deterministic quality gates before merge / ship:
node scripts/cli.cjs guard --base main --strict
node scripts/cli.cjs contract-diff --base main
node scripts/cli.cjs audit ./src
node scripts/cli.cjs verify --base main
node scripts/cli.cjs review-pack --base main --out ./review-pack.md
```

<details>
<summary><strong>📖 Full 19-Command CLI Reference (Click to expand)</strong></summary>

| Command | Flags | Exit Code Contract |
|---|---|---|
| `init` | `[--cwd <dir>] [--json]` | Creates `.forgecore/progress.md`, `CONSTRAINTS.md`, `telemetry.json`, `staging/`, `rules/`, `.archive/` |
| `doctor` | `[--cwd <dir>] [--json]` | Reports Node, Git, `worktreeId`, `isWorktree`, `isSubmodule`, detected package manager & verify phases |
| `triage` | `[--base REF] [--files a,b] [--json]` | Always `0`; emits Tier 0–3, `One-Way Door` / `Two-Way Door`, risk signals & required gates |
| `plan-check` | `<SPEC.md> [--json]` | `0` if all required sections exist & 0 TBDs; `1` otherwise |
| `task-start` | `--title "..." [--id T-1] [--tier "..."] [--files a,b]` | Records slice in worktree state & appends to `progress.md` |
| `task-done` | `--cmd "..." [--id T-1] [--summary "..."] [--skip-verify]` | `0` ONLY if `--cmd` exits `0`; tracks consecutive failures & trips **3-Fix Circuit Breaker** at `3` |
| `ruling` | `--decision "..." --why "..." [--cost "..."] [--scope "..."]` | Appends ADR to `.forgecore/rulings.jsonl` and `progress.md` |
| `checkpoint` | `[--note "..."] [--next "..."]` | Writes canonical `realpathSync`-isolated snapshot in `.forgecore/worktrees/<id>/checkpoint.json` |
| `guard` | `[--base REF] [--files a,b] [--staged] [--strict] [--json]` | `1` on any `P0`/`P1` bar-weakening cheat (or `P2` TODOs in `--strict`) |
| `contract-diff` | `[--base REF] [--json]` | `1` if any exported function/class/type/route/`package.json` entry/env key was removed |
| `audit` | `[path] [--files a,b] [--strict] [--json]` | `1` on `P0` findings (or `P1` in `--strict`); outputs 0–100 score + fix suggestions |
| `verify` | `[--phase build,types,lint,tests,guard,contracts] [--base REF] [--strict]` | `0` only if zero executed phases fail |
| `review-pack` | `[--base REF] [--out file.md] [--json]` | Emits single Markdown review bundle with `merge-base` check + `INDEX-only` staging drift alert |
| `stage` | `--name <slug> --file <md> --evidence "<proof>" [--kind rule\|playbook]` | Stages candidate + SHA-256 digest & prints admission preview |
| `promote` | `<slug>` | `0` if K8s-style admission passes & atomically promotes; `1` on rejection (logs to `.ledger.jsonl`) |
| `rule-event` | `<slug> --event use\|revert` | Tracks real usage; graduates `probation -> graduated` at `uses >= 2 && reverts === 0` |
| `lifecycle` | `[--prune] [--restore <slug>] [--stale-window 20]` | Moves unused stale rules reversibly to `.forgecore/.archive/` or restores them |
| `hook` | `<SessionStart\|PreToolUse\|PostToolUse\|Stop\|PreCompact> [--payload '{...}'] [--dry-run] [--profile ...]` | `2` on `PreToolUse` block (unless `--dry-run`); `0` fail-open otherwise |
| `hooks-config` | — | Prints drop-in `hooks.json` pointed at your local `scripts/cli.cjs` |

</details>

---

## 🎯 Rule Catalog & Real Catches

### What `fc audit` & `fc guard` Catch Automatically (`<25ms`)

| Category | Rule IDs | Severity | Example Bug Caught | Recommended Fix |
|---|---|---|---|---|
| **Web & React Perf** | `ASYNC_WATERFALL` *(contiguous chain grouping)* | `P1` | `const a = await f1(); const b = await f2();` | `const [a, b] = await Promise.all([f1(), f2()])` *(zero false positive on dependent `res.json()`)* |
| **Web & React Perf** | `BARREL_IMPORT`, `LAZY_LCP_IMAGE`, `VIEWPORT_100VH`, `DERIVED_USE_EFFECT` | `P1`–`P2` | `import { Btn } from './components'`; `<img className="hero" loading="lazy" />`; `100vh` | Import leaf module; `fetchpriority="high"`; `100dvh`; derive during render |
| **TypeScript & Security** | `SECRET_*` (AWS/GitHub/Stripe/OpenAI/Google/PrivateKey), `INSECURE_RANDOM`, `DYNAMIC_EVAL`, `DANGEROUS_HTML`, `TARGET_BLANK_UNSAFE`, `TS_EXPLICIT_ANY`, `TS_DOUBLE_CAST` | `P0`–`P1` | `const token = Math.random()`; `x as unknown as User`; `target="_blank"` | `crypto.randomUUID()`; `unknown` + schema guard; `rel="noopener noreferrer"` |
| **Backend Reliability** | `UNBOUNDED_FETCH`, `SWALLOWED_CATCH`, `SWALLOWED_EXCEPT_PASS`, `UNBOUNDED_SELECT_STAR` | `P1` | `fetch(url)` without signal; `catch (e) {}`; `SELECT * FROM orders` | `AbortSignal.timeout(10_000)`; structured error log/rethrow; explicit cols + `LIMIT` |
| **A11y & Test Flakes** | `NON_SEMANTIC_CLICKABLE`, `FLAKE_SLEEP_WAIT`, `FLAKE_NETWORKIDLE`, `FLAKE_BRITTLE_NTH` | `P0`–`P2` | `<div onClick={fn}>`; `page.waitForTimeout(1500)`; `waitForLoadState('networkidle')` | Native `<button>`; web-first `expect(loc).toBeVisible()`; `getByRole(...)` |
| **Anti-Cheat (`fc guard`)** | `TEST_SKIP`, `TEST_ASSERTION_DELETED`, `WEAK_ASSERTION`, `TS_SUPPRESS`, `LINT_SUPPRESS`, `PROTECTED_CONFIG_MODIFIED`, `DEBUGGER_LEAK`, `STUB_NOT_IMPL`, `TODO_STUB` | `P0`–`P2` | `test.skip(...)`, `@ts-ignore`, `eslint-disable`, editing `.eslintrc.json`, deleting test cases | Fix the real defect — never lower the verification bar |

<details>
<summary><strong>🛡️ Anti-Rationalization Cheat Sheet (Built into ForgeCore's 4 Iron Laws)</strong></summary>

| Agent Temptation / Excuse | Why ForgeCore Rejects It | Required Gate |
|---|---|---|
| *"It's a trivial 1-line tweak, no need to re-run tests."* | 1-line edits break imports, types, and edge cases constantly. | Fresh Exit-0 command *after* final edit (`fc task-done`). |
| *"That failing test looks unrelated to my change."* | Unproven assumption; shared fixtures hide coupling. | Prove on `BASE` or fix explicitly — never silence. |
| *"I'll add `@ts-ignore` / `.skip` / relax `.eslintrc` temporarily."* | Permanent quality erosion that hides real defects. | Blocked by `fc guard` + `PreToolUse` Config Protection. |
| *"Let me try one more quick patch (attempt #4)."* | 3 failed patches prove your mental model is wrong. | **3-Fix Circuit Breaker** forces architectural re-evaluation. |
| *"Let me add `waitForTimeout(2000)` to stop E2E flakiness."* | Turns CI into a slow probabilistic lottery. | Blocked by `FLAKE_SLEEP_WAIT`; use web-first assertions. |

</details>

---

## 🔌 Single-Door Hooks

All 5 agent lifecycle hooks run inside **one** lightweight, fail-open Node entrypoint (`scripts/cli.cjs hook <Event>`) controlled by environment profiles:

| Profile (`FORGECORE_PROFILE`) | `PreToolUse` (Exit `2` on Block) | `PostToolUse` (`<5ms`) | `Stop` (1 Batched Pass) | `PreCompact` / `SessionStart` |
|---|---|---|---|---|
| **`minimal`** | Blocks `--no-verify`, `git commit -n`, `core.hooksPath`, `HUSKY=0`, force-push to `main`/`master` | Off | Off | Auto-checkpoint + resume context |
| **`standard`** *(default)* | Above + **Config Protection** (blocks modifying *existing* `.eslintrc*`, `biome.json`, `tsconfig.json`, `ruff.toml`; permits creating new configs in greenfield repos) | Accumulates touched paths in worktree `dirty-files.json` | 1 scoped `fc guard` pass over touched files | Auto-checkpoint + resume context |
| **`strict`** | Above | Accumulates touched paths | 1 scoped `fc guard --strict` + `fc audit` pass | Auto-checkpoint + resume context |

> [!TIP]
> Need to disable a single rule without losing the rest of the harness? Set `FORGECORE_DISABLED_HOOKS=config-guard,stop-audit` or preview decisions safely with `--dry-run`.

<details>
<summary><strong>⚙️ Drop-in <code>hooks.json</code> Snippet (Generated by <code>node scripts/cli.cjs hooks-config</code>)</strong></summary>

```json
{
  "hooks": {
    "SessionStart": [
      { "hooks": [{ "type": "command", "command": "node \"<path>/scripts/cli.cjs\" hook SessionStart" }] }
    ],
    "PreToolUse": [
      { "matcher": "Edit|Write|MultiEdit|Bash", "hooks": [{ "type": "command", "command": "node \"<path>/scripts/cli.cjs\" hook PreToolUse" }] }
    ],
    "PostToolUse": [
      { "matcher": "Edit|Write|MultiEdit", "hooks": [{ "type": "command", "command": "node \"<path>/scripts/cli.cjs\" hook PostToolUse" }] }
    ],
    "Stop": [
      { "hooks": [{ "type": "command", "command": "node \"<path>/scripts/cli.cjs\" hook Stop" }] }
    ],
    "PreCompact": [
      { "hooks": [{ "type": "command", "command": "node \"<path>/scripts/cli.cjs\" hook PreCompact" }] }
    ]
  }
}
```

</details>

---

## 🧠 Self-Learning Admission (`stage -> promote -> .archive/`)

ForgeCore implements a **Kubernetes-style Validating Admission Controller** so learned project rules stay clean, secure, portable, and reversible:

```mermaid
flowchart LR
    Draft["Candidate Rule + Concrete Evidence"] --> Stage["fc stage<br/>(.forgecore/staging/ + SHA-256)"]
    Stage --> Validate{"Deterministic Gate<br/>Secrets · Host Paths · BiDi<br/>Injection · Line/Byte Cap"}
    Validate -->|Violation| Reject["REJECT<br/>Logged to admission.ledger.jsonl"]
    Validate -->|Pass| Active["PROMOTE -> .forgecore/rules/<br/>Status: probation"]
    Active -->|"uses >= 2, reverts = 0"| Grad["graduated"]
    Active -->|"unused >= 20 tasks"| Arch["Reversible .archive/<br/>(fc lifecycle --restore)"]
```

```bash
node scripts/cli.cjs stage --name bound-http-timeouts --file ./rule.md --evidence "incident-2026-04: worker hung 15m"
node scripts/cli.cjs promote bound-http-timeouts
node scripts/cli.cjs rule-event bound-http-timeouts --event use
node scripts/cli.cjs lifecycle --prune --stale-window 20
```

---

## 📊 Verified 16/16 E2E Scorecard

Every assertion below executes against real temporary Git repositories, real staging indexes, real linked `git worktree` checkouts, and real CLI subprocesses via `node tests/e2e-test.cjs`:

| # | Test Suite | Proven Behavior | Status |
|---:|---|---|---|
| 1 | `SKILL.md` Budget & Triggers | `<650` tokens (`<5,500` chars), trigger-only `Use when...` frontmatter, 5 playbooks present | **PASS** |
| 2 | `init` & `doctor` | Initializes `.forgecore/` ledger + detects real Git branch, worktree ID & toolchain | **PASS** |
| 3 | `plan-check` | Rejects `TBD`/missing rollback (`ok: false`), scores complete Delta Spec `100/100` | **PASS** |
| 4 | Exit-0 Gate & 3-Fix Breaker | Blocks `task-done` on Exit 1, trips **3-Fix Circuit Breaker** on 3rd failure, passes on Exit 0 | **PASS** |
| 5 | `ruling` & `checkpoint` | Persists `Ruling:` ADR to `rulings.jsonl` + `progress.md` and reloads worktree checkpoint | **PASS** |
| 6 | Risk-Proportional `triage` | Separates `README.md` (`Tier 0 / Two-Way Door`) from `auth/jwt.ts` + `migrations/*.sql` (`Tier 2 / One-Way`) | **PASS** |
| 7 | Anti-Cheat `guard` | Catches `.skip`, `@ts-ignore`, `eslint-disable`, tautology, net deleted tests, `debugger`, stub & `.eslintrc.json` tamper | **PASS** |
| 8 | Breaking `contract-diff` | Flags removed `legacyLogin` export & `JWT_SECRET` env key as `BREAKING` + detects signature changes | **PASS** |
| 9 | `review-pack` + `INDEX` Drift | Catches file staged AND re-edited in working tree (`INDEX-ONLY STAGING DRIFT DETECTED`) | **PASS** |
| 10 | 22+ Rule `audit` | Catches all 15 injected Web/TS/Backend/A11y/Flake defects, groups 3-step waterfall, 0 false positive on `resp.json()`, clean code `100/100` | **PASS** |
| 11 | 6-Phase `verify` | Auto-detects project scripts and passes `lint`, `tests`, `guard`, and `contracts` end-to-end | **PASS** |
| 12 | Admission Controller | Rejects `C:\Users\...`, `ghp_...` secret & prompt injection (logs `REJECT`); atomically promotes clean rule | **PASS** |
| 13 | Opportunity Lifecycle | Graduates rule at `uses >= 2`; prunes stale rule reversibly to `.archive/` and restores cleanly | **PASS** |
| 14 | Single-Door `fc-hooks` | Blocks existing `.eslintrc.json` (`exit 2`), allows new `biome.json`, blocks `--no-verify`/`-nm`/`HUSKY=0`/force-push `main`, ignores quoted `"-n"`, batches `Stop` & stays fail-open | **PASS** |
| 15 | Real `git worktree` Isolation | Creates linked worktree and proves `isWorktree === true` + distinct `worktreeId` | **PASS** |
| 16 | CLI Smoke & Self-Audit | `--version`, `--help`, valid `hooks-config` JSON & self-audit **`100/100`** (`P0=0 P1=0 P2=0`) | **PASS** |

---

## 🌐 Supported Platforms (16)

One command (`node scripts/forgecore-install.cjs --all`) installs ForgeCore natively into **16 AI coding platforms**:

<details>
<summary><strong>View all 16 installation targets &amp; paths</strong></summary>

| Platform | ID (`--platform`) | Global Skill Path |
|---|---|---|
| **Google Antigravity** | `antigravity` | `~/.gemini/config/skills/forgecore-engineering-engine` |
| **Gemini CLI** | `gemini-cli` | `~/.gemini/skills/forgecore-engineering-engine` |
| **Claude Code** | `claude-code` | `~/.claude/skills/forgecore-engineering-engine` |
| **OpenAI Codex** | `codex` | `~/.codex/skills/forgecore-engineering-engine` |
| **Cursor** | `cursor` | `~/.cursor/skills/forgecore-engineering-engine` |
| **Windsurf** | `windsurf` | `~/.codeium/windsurf/skills/forgecore-engineering-engine` |
| **Cline** | `cline` | `~/.cline/skills/forgecore-engineering-engine` |
| **Roo Code** | `roo-code` | `~/.roo/skills/forgecore-engineering-engine` |
| **GitHub Copilot** | `copilot` | `~/.copilot/skills/forgecore-engineering-engine` |
| **OpenCode** | `opencode` | `~/.config/opencode/skills/forgecore-engineering-engine` |
| **Kiro** | `kiro` | `~/.kiro/skills/forgecore-engineering-engine` |
| **Continue** | `continue` | `~/.continue/skills/forgecore-engineering-engine` |
| **Trae** | `trae` | `~/.trae/skills/forgecore-engineering-engine` |
| **Goose** | `goose` | `~/.config/goose/skills/forgecore-engineering-engine` |
| **Augment** | `augment` | `~/.augment/skills/forgecore-engineering-engine` |
| **Amp** | `amp` | `~/.config/agents/skills/forgecore-engineering-engine` |

</details>

---

## 📚 Progressive Playbooks (`references/`)

Loaded **only when needed** to keep baseline context razor-thin:

1. [`references/01-spec-plan-and-tdd.md`](references/01-spec-plan-and-tdd.md) — One-Way vs Two-Way Doors, Delta Specs, Vertical Slicing, Iron-Law TDD, Boundary Matrix & Mental Mutation Check
2. [`references/02-debugging-and-verification.md`](references/02-debugging-and-verification.md) — 4-Phase Root Cause, `git bisect`, 3-Fix Circuit Breaker, Fresh Evidence Gate & Source-Blind Anti-Cheat Probes
3. [`references/03-review-worktrees-and-ship.md`](references/03-review-worktrees-and-ship.md) — Anti-Sycophancy Review, `BASE..HEAD` & `INDEX-only` Drift, Parallel `/ship`, Expand-Contract Migrations & Rollback Plan
4. [`references/04-modern-web-react-ts-and-e2e.md`](references/04-modern-web-react-ts-and-e2e.md) — Async Waterfalls, Bundle/LCP/INP (`50ms`), Strict TS, Backend Resilience, Native A11y & Playwright CLI (`Plan -> Generate -> Heal`)
5. [`references/05-harness-hooks-and-self-learning.md`](references/05-harness-hooks-and-self-learning.md) — Single-Door Hooks, Config Protection, `--no-verify` Blocker & K8s-Style `stage -> promote -> .archive/`

---

## 📜 License

Released under the [MIT License](LICENSE).
