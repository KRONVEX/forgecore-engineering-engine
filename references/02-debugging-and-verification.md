# 02 — Systematic Debugging, Circuit Breakers & Verification Gate

## 1. Four-Phase Root-Cause Debugging
Never apply a speculative fix ("let me try adding a null check here and see"). Follow all four phases:

1. **Phase 1 — Reproduce Reliably**:
   - Capture exact command, inputs, environment, stack trace, and exit code.
   - Shrink to the smallest deterministic reproduction (prefer a failing unit test over manual clicking).
   - If the bug is a regression in git history, use `git bisect` rather than guessing commits.
2. **Phase 2 — Trace Backwards from Symptom to Origin**:
   - Follow bad data backwards: `crash site -> caller -> state mutation -> boundary/input`.
   - Compare working vs. failing execution paths (inputs, env vars, timing, encoding, platform separators).
   - Check recent changes (`git diff`, `git log -n 10 --stat`) and config/dependency drift.
3. **Phase 3 — Form a Single Falsifiable Hypothesis**:
   - State explicitly: *"The failure happens because X causes Y at `file:line`; if I observe/test Z, I will see W."*
   - Test **one** variable at a time. Do not mix refactors with bug fixes.
4. **Phase 4 — Minimal Root Fix + Regression Test**:
   - Lock the bug in a failing regression test first (`RED`).
   - Fix the underlying invariant—not merely the crash symptom (`GREEN`).
   - Run the full affected test suite to verify zero collateral breakage.

## 2. The 3-Fix Architectural Circuit Breaker
Track attempts on the same bug:
- **Attempt 1 fails**: Re-read the error and evidence; refine hypothesis.
- **Attempt 2 fails**: Stop guessing—add instrumentation or write a minimal isolated repro script to verify your mental model of the system.
- **Attempt 3 fails -> CIRCUIT BREAKER TRIPS**:
  - **STOP PATCHING.** Three failed fixes are strong statistical evidence that your assumption about the architecture, data lifecycle, or boundary contract is wrong.
  - Step back, record what was disproven in `.forgecore/progress.md` (`fc ruling`), inspect the upstream/downstream design, and propose a clean structural solution or ask the user before making a 4th edit.

## 3. Five-Step Fresh Evidence Verification Gate
Before making ANY completion claim ("fixed", "tests pass", "ready to merge", "zero warnings"):
1. **Identify** the exact command(s) that prove the claim (not a weaker proxy).
2. **Run** the command completely **after your final edit** (stale output from before a 1-line tweak is invalid).
3. **Read** the full output, including exit code, skipped test count, and warnings.
4. **Verify** that the passing tests actually exercised the modified code (not 0 tests matched, not mocked out, not `.skip()`ed).
5. **Report** the exact command, exit code, and factual summary (e.g., `42 passed, 0 failed, 0 skipped`).

## 4. Anti-Rationalization Table
| Excuse / Temptation | Why It Fails | Required Action |
| :--- | :--- | :--- |
| *"It's a trivial 1-line change, no need to re-run tests."* | 1-line typos break builds, types, and edge cases constantly. | Re-run the closest check after the final edit. |
| *"That failing test looks unrelated to my diff."* | Unproven assumption; shared fixtures and imports hide coupling. | Prove it on `BASE` or diagnose the failure explicitly; never silence it. |
| *"I'll add `@ts-ignore` / `.skip` / `eslint-disable` for now."* | Permanently lowers quality bar and hides real defects. | Fix the underlying type/test/lint issue (`fc guard` blocks suppressions). |
| *"The command passed earlier; I only formatted / renamed."* | Formatting/renaming breaks imports, snapshots, and line-sensitive hooks. | Re-run after the final edit. |
| *"Tests passed, so the feature works in production."* | Mocked unit tests hide wiring, auth, persistence, and UI bugs. | Run at least one integration/behavior probe on Tier 1–3 changes. |
| *"I'll widen the timeout / add `sleep(2000)` to stop flakiness."* | Masks race conditions and turns CI into a slow lottery. | Await the real condition/event or use deterministic fake clocks. |

## 5. Source-Blind Behavior Validation (Anti-Cheat Probes)
When validating a feature or reviewing another agent's work, test **from the outside** against the spec—do not trust unit tests that mirror implementation details:
1. **Input Variation**: Test with inputs different from the examples hardcoded in the spec/tests (catches hardcoded stubs).
2. **Persistence / Reload**: Create or mutate state, restart/reload, and verify state survives cleanly.
3. **Negative & Auth Paths**: Send malformed JSON, missing required fields, wrong types, duplicate requests, and unauthorized credentials—verify clean `4xx` / structured error responses (no `500` stack leaks).
4. **Empty & Boundary States**: Verify empty lists, zero records, long strings, and special characters render/serialize without crashing.
5. **No Mock Leakage**: Confirm production code paths contain zero `TODO`, `FIXME`, hardcoded dummy arrays, or bypassed validation branches (`fc guard`).
