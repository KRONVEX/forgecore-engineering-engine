# 05 — Single-Door Hooks, Config Protection & Safe Self-Learning (`stage -> promote`)

## 1. Single-Door In-Process Hook Architecture
Do not scatter dozens of ad-hoc shell scripts or inline `node -e` blobs across `hooks.json`. Route every lifecycle event through **one** cross-platform Node.js entrypoint (`scripts/cli.cjs hook <event>`):
- **`SessionStart`**: Prints active worktree, latest checkpoint summary, and open `Ruling:` entries so context resumes cleanly.
- **`PreToolUse` (Deterministic Blockers)**:
  - **Config Protection**: Blocks edits to *existing* linter/formatter/typecheck configs (`.eslintrc*`, `eslint.config.*`, `.prettierrc*`, `biome.json`, `ruff.toml`, `pyproject.toml` lint tables, `tsconfig.json`, `.flake8`) when an agent attempts to weaken rules instead of fixing code. Creating a brand-new config file in a greenfield repo is allowed.
  - **Hook/Gate Bypass Blocker**: Blocks shell commands containing `--no-verify`, `-n` on `git commit`, `git config core.hooksPath`, `HUSKY=0`, `LEFTHOOK=0`, or destructive `git push --force` to `main`/`master`.
- **`PostToolUse` (Accumulator)**: Records edited file paths into `.forgecore/state/<worktree-hash>/dirty-files.json` in <5ms—never runs slow formatters/typecheckers on every single edit!
- **`Stop` (Batched Verification)**: Reads the accumulated dirty files, runs at most **one** scoped check (`fc guard --files ...` + `fc audit --files ...`), clears the accumulator on success, and reports only diagnostics belonging to touched files.
- **`PreCompact`**: Automatically snapshots current git branch, dirty files, and active task state into `.forgecore/progress.md` so context compaction never loses progress.

### Profiles & Safety Controls
- `FORGECORE_PROFILE=minimal | standard | strict` (default: `standard`):
  - `minimal`: Only `--no-verify` / force-push blocker + `PreCompact` snapshot.
  - `standard`: Adds Config Protection + PostToolUse accumulator + Stop-batched `guard`.
  - `strict`: Adds Stop-batched `audit` + blocks `TODO`/`FIXME` stubs on Stop.
- `FORGECORE_DISABLED_HOOKS=config-guard,stop-audit` — granular opt-out per rule.
- `--dry-run` — evaluates hook logic and prints JSON decision without blocking or writing state.
- **Fail-Open Design**: Malformed stdin, missing git binary, or unexpected I/O errors exit `0` with a diagnostic warning—the harness must never wedge the user's editor.

## 2. K8s-Style Validating Admission Controller (`stage -> promote`)
Agents that auto-edit their own rules/skills silently introduce prompt injection, secrets, personal file paths, and bloated instructions. ForgeCore enforces a strict two-phase admission pipeline:

1. **Stage (`fc stage --name <id> --kind rule|playbook --file <draft.md> --evidence "<cmd/incident>"`)**:
   - Copies the candidate into `.forgecore/staging/<id>.md` with a SHA-256 content digest and links content-addressed evidence.
   - Staging never activates a rule.
2. **Validate & Promote (`fc promote <id>`)**:
   - Runs **deterministic, zero-LLM admission gates** in memory before atomic write:
     - **Secret & Credential Scan**: Rejects API keys, tokens, private key headers, high-entropy secrets.
     - **Host / Personal Path Hygiene**: Rejects absolute host paths (`C:\Users\...`, `/Users/...`, `/home/...`) so promoted knowledge stays portable.
     - **Prompt-Injection / Safety Scan**: Rejects invisible Unicode tag characters, BiDi overrides, and instruction-hijack phrases (`ignore previous instructions`, `disable all checks`, `--no-verify`).
     - **Size & Structure Caps**: Enforces concise line/byte caps (`<= 120` lines / `<= 6 KB` per rule) and requires explicit trigger cues (`When` / `Use when` / `Always` / `Never`) + evidence reference.
   - On **PASS**: Atomically promotes to `.forgecore/rules/<id>.md`, appends an immutable audit record to `.forgecore/admission.ledger.jsonl`, and initializes lifecycle telemetry (`probation`).
   - On **REJECT**: Leaves `.forgecore/rules/` untouched and prints exact deterministic violation codes.

## 3. Opportunity-Relative Lifecycle (Never Hard-Delete)
Measure rule usefulness by **opportunities (tasks/requests observed)** rather than wall-clock days (an inactive repo shouldn't lose rules over a weekend):
- **`probation` -> `graduated`**: After a rule is actually applied/matched (`uses >= 2`) without causing reverts, `fc lifecycle` graduates it.
- **`stale` -> `.archive/`**: If a rule sees `>= 20` observed tasks with `0` uses (or repeated negative feedback), `fc lifecycle --prune` moves it safely into `.forgecore/.archive/<id>.md` (fully reversible via `fc lifecycle --restore <id>`). Never hard-delete institutional memory.
