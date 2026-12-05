# 03 — Code Review, Worktrees, Zero-Downtime Migrations & Shipping

## 1. Anti-Sycophancy Review Reception Protocol
When receiving review comments (from humans, PR bots, or peer agents), never reply with *"You're absolutely right!"* and blindly apply changes. Execute this 4-step protocol:
1. **READ**: Parse the exact technical claim and the file/lines it references.
2. **VERIFY**: Open the code, check callers, run tests/types to confirm whether the issue actually exists.
3. **YAGNI CHECK**: Grep usage (`rg`/`git grep`). If the suggestion adds speculative abstraction or unused configurability, flag it.
4. **DECIDE**:
   - **Confirmed defect / genuine improvement**: Fix cleanly, add/update test, report factual diff.
   - **False positive / out-of-scope / worse trade-off**: Push back concisely with exact file/line evidence, benchmark, or test output.

## 2. Severity Taxonomy (When You Are Reviewing)
- **`P0` — Blocker (Must Fix)**: Security vulnerability, data corruption/loss, crash, race condition, broken auth, silent wrong result, failing build/test.
- **`P1` — High (Fix Before Ship)**: Breaking API/schema contract without migration, unhandled error path, unbounded query/memory leak, missing test for critical branch, `fc guard` violation.
- **`P2` — Medium**: Maintainability hazard, unnecessary O(N^2) loop on hot path, unclear naming/ownership, missing observability on failure path.
- **`Nit` — Optional**: Style preferences already covered (or not worth blocking) by formatter/linter. Never block a merge on nits.

## 3. Safe Diff Packaging & Staging-Drift Detection
Always package diffs deterministically using `fc review-pack --base <ref>`:
- **Ancestor Guard**: Verifies `git merge-base --is-ancestor <base> HEAD` before diffing `BASE..HEAD` (prevents polluted diffs when a branch is behind `main`).
- **`INDEX-only` Drift Detection**: Explicitly compares staged index (`git diff --cached`) against working tree (`git diff`). If a file is partially staged or modified after staging, review **MUST flag the drift**—otherwise reviewers inspect code different from what will actually be committed!
- **Bounded Fix-Loop Breaker**: Limit automated review -> fix -> re-review cycles to **max 3 rounds**. If findings persist after Round 3, stop looping, summarize the remaining contention, and escalate to a human or higher-level architectural review.

## 4. Parallel `/ship` Fan-Out & Rollback Plan
For Tier 2–3 changes before merging or deploying, run three independent verification lenses (either sequentially with clear separation or via parallel subagents):
1. **Correctness & Contract Lens**: Spec compliance, edge cases, `fc contract-diff`, `fc verify`.
2. **Security & Reliability Lens**: Auth/authz checks, injection/SSRF/secret hygiene, timeouts, idempotency, `fc guard`, `fc audit`.
3. **Test & Operations Lens**: Mutation check on changed branches, no flaky timing, observability logs/metrics, and verified **Rollback Plan**.

### Mandatory Rollback Plan (Every Tier 2–3 Ship)
Document before shipping:
- **Trigger**: What metric/error rate/alarm tells us to roll back?
- **Mechanism**: Feature flag off, previous image/release deploy, or reversible migration?
- **Data Safety**: What happens to data written between deploy and rollback?

## 5. Zero-Downtime Migrations (Expand -> Backfill -> Switch -> Contract)
Never execute a destructive column rename, drop, type narrowing, or `NOT NULL` constraint in a single release while old application instances are still running:
1. **Expand**: Add the new nullable column/table/endpoint alongside the old one. Deploy.
2. **Dual-Write & Backfill**: Write to both old and new fields; backfill historical rows in bounded idempotent batches (throttled to avoid lock contention).
3. **Switch Reads**: Move readers behind a feature flag to the new field/endpoint; monitor errors/latency.
4. **Contract**: Only after old code is 100% retired and rollback window has passed, remove dual-writes and drop the legacy column/endpoint in a separate PR.

## 6. Git Worktree & Submodule Isolation
For Tier 3 work, risky experiments, or parallel feature branches:
- Isolate in a sibling worktree (`git worktree add ../<repo>-<slug> -b feat/<slug>`) so your primary checkout stays clean.
- Always resolve real paths (`fs.realpathSync(cwd)`) and distinguish `git rev-parse --git-dir` vs `--git-common-dir` and `--show-superproject-working-tree` so checkpoints and hooks stay scoped to the active worktree and never clobber sibling worktrees or parent repos.
- Never commit directly onto `main`/`master` for Tier 2–3 changes; never run `git push --force` to shared branches; never bypass hooks with `--no-verify`.
