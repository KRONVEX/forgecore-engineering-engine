---
name: forgecore-engineering-engine
description: Use when building features, fixing bugs, refactoring, reviewing code, designing specs/plans, enforcing TDD or verification gates, auditing web/React/TypeScript/backend performance and reliability, running E2E browser checks, configuring agent hooks, or shipping production changes.
---

# ForgeCore v1.0 — Principal Engineering & Agent Harness Engine

Zero-dependency Pure Node.js (`>=18`) engineering discipline, deterministic CLI gates, and production guardrails.

## 1. Risk-Proportional Triage (First Action)
Classify scope before coding (or run `node <skill>/scripts/cli.cjs triage`):
- **Tier 0 — Trivial (Two-Way Door)**: Typo, docs, comment, 1-file isolated edit (<20 LOC, no logic/API/schema change) -> edit directly, run closest verification command, report evidence.
- **Tier 1 — Standard**: Bug fix or bounded feature (1–4 files, reversible) -> brief design/root-cause note, TDD (`Red -> Green -> Refactor`), run `fc verify` + `fc guard`.
- **Tier 2 — High-Risk (One-Way Door)**: Auth, security, DB schema/migration, billing, concurrency, public API contract, CI/config, or >4 files -> write `SPEC-<slug>.md`, run `fc plan-check`, execute in vertical slices with `fc task-start`/`fc task-done`, check `fc contract-diff` + `fc audit` + `fc review-pack`, include Rollback Plan.
- **Tier 3 — Architectural**: Multi-module rewrite or new system -> isolate in a `git worktree`, record `Ruling:` ADRs in `.forgecore/progress.md`, run parallel review fan-out (Correctness + Security + Tests) before shipping.

## 2. The Four Iron Laws
1. **Design Gate**: No Tier 2–3 production code before explicit acceptance criteria and failure/rollback path exist. Distinguish **One-Way Doors** (schemas, public contracts, auth, wire formats -> require `SPEC` + `Ruling:`) from **Two-Way Doors** (internal refactors -> move fast).
2. **TDD Gate**: For any behavioral change or bug fix, write/run a failing test first (`RED`), implement the smallest fix to pass (`GREEN`), refactor cleanly (`REFACTOR`), and verify mentally that inverting your new branch breaks the test.
3. **Debug Gate**: No speculative patch before reproducing and tracing the root cause (data flow -> state -> boundary). **3-Fix Circuit Breaker**: after 3 failed fix attempts on the same issue, STOP patching and question the architecture/assumptions.
4. **Verification Gate**: Never claim "done", "fixed", or "passes" without fresh exit-0 command output executed in the current turn after the final edit.

## 3. Hard Non-Negotiables
- **Never weaken the bar**: Never add `.skip`/`.only`, delete assertions, insert `@ts-ignore`/`eslint-disable`/`# noqa`, loosen linter/tsconfig/biome configs, or bypass hooks with `--no-verify`.
- **Anti-Sycophancy**: On review feedback, `READ -> VERIFY against code/tests -> YAGNI check -> ACCEPT with fix OR PUSH BACK with technical evidence`. Never blindly agree.
- **Delegation Contract**: Never claim completion while a spawned subagent or background task is still running; verify all outputs before reporting.
- **Compaction Survival**: On multi-step work, persist goal, completed slices, active step, and `Ruling:` entries via `fc checkpoint` / `.forgecore/progress.md`.

## 4. Progressive Playbooks (Read ONLY What Applies)
- Spec, slicing, TDD & mutation checks -> [references/01-spec-plan-and-tdd.md](references/01-spec-plan-and-tdd.md)
- Root-cause debugging, 3-fix breaker & anti-cheat validation -> [references/02-debugging-and-verification.md](references/02-debugging-and-verification.md)
- Code review, worktrees, expand-contract migrations & shipping -> [references/03-review-worktrees-and-ship.md](references/03-review-worktrees-and-ship.md)
- Modern Web/React/TS, backend resilience, A11y & Playwright CLI E2E -> [references/04-modern-web-react-ts-and-e2e.md](references/04-modern-web-react-ts-and-e2e.md)
- Single-door hooks, config protection & safe `stage->promote` learning -> [references/05-harness-hooks-and-self-learning.md](references/05-harness-hooks-and-self-learning.md)

## 5. Deterministic CLI (`node <skill>/scripts/cli.cjs <cmd>`)
| Command | Purpose |
| :--- | :--- |
| `init` / `doctor` | Initialize `.forgecore/` ledger + verify repo & toolchain health |
| `triage [--base REF]` | Classify diff into Tier 0–3 (One-Way vs Two-Way Door + required gates) |
| `plan-check <file>` | Validate `SPEC`/`PLAN` has scope, acceptance criteria, verify cmd, rollback, 0 TBDs |
| `task-start` / `task-done` / `ruling` | Compaction-proof ledger (`progress.md`) + `Ruling:` ADR log + exit-0 gate |
| `guard [--base REF]` | Detect test skipping/deletion, lint/TS suppressions, config tampering, TODO stubs |
| `contract-diff [--base REF]` | Detect breaking changes in exports, routes, `package.json`, and `.env` keys |
| `audit [path]` | Static linter for waterfalls, barrels, `any`, LCP/A11y, backend leaks & test flakes |
| `verify [--phase ...]` | Auto-detecting 6-phase runner (Build -> Types -> Lint -> Tests -> Secrets -> Diff) |
| `review-pack [--base REF]` | Package safe `BASE..HEAD` diff + `INDEX-only` drift + triage + guard + audit |
| `checkpoint` / `stage` / `promote` / `lifecycle` | Worktree-scoped handoff & K8s-style admission controller for learned rules |
| `hook <event>` / `hooks-config` | Single-door fail-open hook dispatcher (`minimal\|standard\|strict`) |
