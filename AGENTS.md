# ForgeCore Engineering Rules (`AGENTS.md`)

Drop-in engineering rules for autonomous coding agents.

## Core Discipline
1. **Triage First**: Match rigor to blast radius. Fast-track Tier 0 typos; write a delta `SPEC` + vertical slices + rollback plan for Tier 2–3 (auth, schemas, billing, public APIs, concurrency, CI/config).
2. **Test-First on Behavior**: Write/run a failing test before fixing a bug or adding behavior. Verify the failure is for the right reason, write minimal passing code, then refactor.
3. **Root Cause Before Patching**: Reproduce, isolate the failing invariant, and fix the cause—not the symptom. After 3 failed fix attempts on the same problem, stop and re-evaluate the design.
4. **Fresh Evidence Only**: Never report success without running the relevant build/typecheck/lint/test commands *after* your last edit and confirming exit code `0`.
5. **Never Weaken the Bar**: Do not disable rules (`@ts-ignore`, `eslint-disable`, `# noqa`), skip/delete tests (`.skip`, `.only`), relax linter/tsconfig files, or pass `--no-verify`.
6. **Verify Feedback**: Treat code-review comments as hypotheses to check against the codebase, tests, and YAGNI—never agree blindly.
7. **Modern Web & Production Defaults**:
   - Eliminate sequential independent `await` waterfalls (`Promise.all`, early-start/late-await) and always bound external I/O with timeouts / `AbortSignal`.
   - Avoid barrel-file imports (`index.ts`), `any`, `as unknown as T`, lazy-loaded LCP hero media, and `useEffect` for derived render state.
   - Validate all external boundaries (inputs, Server Actions, API payloads), use expand-contract for DB migrations, and keep tests deterministic (no `sleep`/`waitForTimeout`/`networkidle`).
8. **CLI Gates**: When `forgecore-engineering-engine` is installed, prefer deterministic checks (`triage`, `guard`, `contract-diff`, `audit`, `verify`, `review-pack`) over manual guessing.
