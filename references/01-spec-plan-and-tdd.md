# 01 — Spec, Architecture, Slicing & Iron-Law TDD

## 1. One-Way Doors vs. Two-Way Doors
Before designing or writing code, classify reversibility:
- **Two-Way Door (Reversible)**: Internal helper refactors, private UI styling, isolated unit tests, local variable/file renames. **Action**: Decide quickly, implement cleanly, verify with tests.
- **One-Way Door (Hard/Expensive to Reverse)**: Database schemas, public REST/GraphQL/RPC contracts, persisted wire/file formats, auth/permission models, cryptographic choices, third-party vendor lock-in, breaking CLI flags. **Action**: Mandatory `SPEC-<slug>.md` + `fc ruling` ADR entry + rollback/migration strategy before coding.

## 2. Three-Question Minimalism Gate
Before adding an abstraction, dependency, or new module, answer all three:
1. **YAGNI**: Does a concrete, current requirement fail without this? (No speculative plugin systems or "just in case" factories.)
2. **Existing Primitive**: Does the standard library or an existing module in the repo already solve 90% of this?
3. **Blast Radius**: What is the smallest diff that makes the invariant impossible to violate?

## 3. Delta Spec Format (`SPEC-<slug>.md`)
For Tier 2–3 work, write a concise delta spec (never a bloated PRD) containing these mandatory sections (validated deterministically by `fc plan-check <file>`):

```markdown
# SPEC-<slug>: <Title>

## Problem & Non-Goals
- What fails or is missing today (1–3 bullets).
- Explicit Non-Goals (what we will NOT touch).

## Acceptance Criteria
- [ ] Given <precondition>, when <action>, then <observable outcome>.
- [ ] Error/edge case: Given <invalid/failure condition>, then <safe behavior>.

## Interfaces & File Ownership
- `path/to/file.ts` — exact responsibility & exported signature change.

## Vertical Slices
1. Slice 1 (end-to-end thin tracer bullet) -> verify with `<command>`.
2. Slice 2 (edge cases + resilience) -> verify with `<command>`.

## Verification Commands
- Fast: `<unit/typecheck cmd>`
- Full: `<build + lint + test + integration cmd>`

## Failure Modes & Rollback Plan
- Failure mode & mitigation (timeouts, partial failure, backwards compat).
- Rollback: exact command/flag/migration reversal steps.
```

Rules enforced by `fc plan-check`:
- Zero vague placeholders (`TBD`, `TODO`, `FIXME`, `etc.`, `coming soon`).
- Concrete file paths and concrete runnable verification command(s).
- Explicit Acceptance Criteria and Rollback/Failure handling.

## 4. Vertical Slicing & Interface-First Planning
- **Never build horizontal layers in isolation** (e.g., all DB models, then all services, then all UI) without running anything end-to-end.
- **Tracer Bullet First**: Land Slice 1 as the thinnest end-to-end working vertical slice (input -> logic -> persistence/output -> test) and run `fc task-done --cmd "<verify>"`.
- **Check Interfaces Before Editing**: Inspect real caller/callee signatures before writing a plan—never invent function names or field shapes from memory.

## 5. Iron-Law TDD (`Red -> Green -> Refactor`)
1. **RED**: Write the smallest failing test for one specific requirement. Run it and **observe it fail for the exact expected assertion reason** (a syntax/import error is NOT a valid Red phase).
2. **GREEN**: Write the minimal production code needed to make that test pass. Do not gold-plate.
3. **REFACTOR**: Clean duplication, clarify names, tighten types while keeping all tests green.

### Boundary & Property Test Matrix
For any non-trivial logic, test across these equivalence classes—not just the happy path:
| Dimension | Cases to Probe |
| :--- | :--- |
| **Cardinality** | Empty (`""`, `[]`, `{}`), single item (`1`), boundary (`max`), overflow (`max + 1`) |
| **Numerics** | `0`, `-0`, `-1`, `NaN`, `Infinity`, `Number.MAX_SAFE_INTEGER`, float precision |
| **Strings & Locale** | Whitespace-only, multibyte Unicode/emoji, RTL/Arabic, SQL/shell/HTML metacharacters, path traversal (`../`) |
| **Time & Order** | UTC vs local timezone, DST shift, leap day, out-of-order/duplicate events, expired tokens |
| **Concurrency & Failure** | Duplicate submit (idempotency), partial failure mid-transaction, network timeout / `AbortError`, permission denied |

### Mental Mutation Check (Before Moving On)
For every branch (`if`, comparison `<` vs `<=`, boolean `&&` vs `||`, early `return`) you just wrote:
> *"If I inverted this condition or deleted this line right now, would at least one test fail?"*
If the answer is **no**, your test suite has a blind spot—add a targeted assertion before closing the slice.

## 6. Constraint Ratcheting (`CONSTRAINTS.md`)
Keep three tiered verification commands in your repo so speed never trades off against rigor:
- `check:fast` (<10s): targeted unit tests + incremental typecheck (run after every edit).
- `check:task` (<60s): affected tests + lint + `fc guard` (run on every `fc task-done`).
- `check:full` (pre-ship): full build + typecheck + lint + test suite + `fc audit` + `fc contract-diff`.
Never lower a passing bar—when fixing a class of bug, ratchet a new test or lint rule so it can never regress.
