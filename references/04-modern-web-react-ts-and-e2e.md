# 04 — Modern Web, React/TypeScript, Backend Resilience & Playwright E2E

Prioritized strictly by real-world production impact (automated checks available via `fc audit`).

## 1. Critical — Async Waterfalls & Concurrency (Web & Backend)
- **Parallelize Independent I/O**: Never write consecutive `await a(); await b();` when `b` does not depend on `a`. Use `Promise.all([a(), b()])` or `Promise.allSettled(...)`.
- **Start Early, Await Late**: Kick off independent promises at the top of a handler/component before synchronous prep, and `await` only where the value is needed.
- **Bound Every External Call**: Never issue unbounded `fetch()` / `http` / DB / RPC calls. Always attach `signal: AbortSignal.timeout(ms)` (or compose caller cancellation via `AbortSignal.any([req.signal, AbortSignal.timeout(ms)])`).
- **No Floating Promises**: Every async call must be `await`ed, `return`ed, or explicitly handled with `.catch(...)`.
- **No Module-Global Request State**: Never store per-request user/session/tenant data in module-level variables in SSR/Node servers (causes cross-user data leaks under concurrency).

## 2. Critical — Bundle Size, Rendering & Core Web Vitals
- **Zero Barrel Imports**: Import directly from concrete leaf modules (`./Button/Button`) rather than re-export hubs (`./components` or `index.ts`) that defeat tree-shaking and bloat cold starts.
- **Dynamic Import Heavy Non-Critical UI**: Lazy-load charts, rich editors, PDF/canvas viewers, and modal-only code paths via `import()`.
- **LCP (Largest Contentful Paint)**: Never put `loading="lazy"` on above-the-fold hero images; set `fetchpriority="high"`, explicit `width`/`height` (prevents CLS), and modern formats (`avif`/`webp`).
- **INP (Interaction to Next Paint <= 50ms)**: Keep event handlers lightweight; break heavy loops with `await scheduler.yield()` (fallback `setTimeout(r, 0)`), defer non-urgent updates with `startTransition`, and use `content-visibility: auto; contain-intrinsic-size: ...` for long lists/offscreen sections.
- **Viewport Units**: Prefer `100dvh`/`100svh` over `100vh` so mobile browser chrome never clips bottom CTAs.

## 3. High — React & Strict TypeScript Discipline
- **Minimize `'use client'`**: Keep pages, data fetching, and layout shells as Server Components; push `'use client'` down to the smallest interactive leaf.
- **Derive During Render, Never `useEffect`**: Never mirror props/state into another `useState` via `useEffect`. Compute derived values inline (use `useMemo` only for provably expensive transforms).
- **Clean Effect Ownership**: Every `useEffect` that fetches or subscribes MUST wire an `AbortController` / cleanup function to prevent stale race overwrites and memory leaks.
- **Authenticate Every Server Action / Route Handler**: Never assume middleware or UI hiding protects an endpoint—re-verify session, authorization, and runtime input schema (e.g. Zod/Valibot) inside every mutation handler.
- **Zero Type Escape Hatches**: Ban `any`, `as unknown as T`, `@ts-ignore`, and unvalidated JSON casts. Use `unknown` + narrowing/schema parsing at boundaries.

## 4. High — Backend & Distributed Systems Production Hygiene
- **Bounded Queries**: Every list query (`SELECT`, ORM `.findMany`) must enforce an explicit `LIMIT`/pagination cap. Never `SELECT *` on wide tables in hot paths.
- **Idempotency & Retries**: Accept `Idempotency-Key` on payment/create/webhook mutations. Retry only transient errors (`429`, `502`, `503`, `504`, network resets) with **exponential backoff + full jitter + max attempts**.
- **Never Swallow Errors**: Ban empty `catch (e) {}` or silent `catch { return null }`. Log structured context (correlation ID, operation, error class) or propagate a typed domain error.
- **Atomic File Persistence**: Write local state/configs to `<path>.tmp.<pid>` and atomically `rename()` into place so crashes never leave half-written JSON.
- **Graceful Shutdown & Secrets**: Handle `SIGTERM`/`SIGINT` (drain in-flight requests, close pools); never use `Math.random()` for tokens/IDs (use `crypto.randomUUID()` / `crypto.randomBytes()`).

## 5. Medium — Native Accessibility Baseline
- Use native `<button>`, `<a href>`, `<label for>`, `<dialog>`, `<details>`—never attach `onClick` to a `<div>`/`<span>` without `role`, `tabIndex={0}`, and `Enter`/`Space` handling.
- Preserve visible keyboard focus via `:focus-visible`, keep interactive tap targets `>= 24x24px` (44px recommended on mobile), add `rel="noopener noreferrer"` on `target="_blank"`, and respect `@media (prefers-reduced-motion: reduce)`.

## 6. CLI-First Playwright E2E Lifecycle (`Plan -> Generate -> Heal`)
1. **Plan**: Map critical user journeys + seeded fixture preconditions (never depend on mutable shared prod/staging data).
2. **Generate**: Write focused specs using resilient **user-facing locators** (`getByRole`, `getByLabel`, `getByText`, `getByTestId` as last resort). Never brittle CSS/XPath chains or `.nth(3)`.
3. **Heal**: When a test fails, distinguish **locator/test drift** (update locator) from a **real product bug** (file defect and mark `test.fixme(true, '<bug-id>')`—never hide a bug by weakening assertions!).
- **Hard Bans in Tests**: Never use `page.waitForTimeout(...)`, `sleep()`, or `waitForLoadState('networkidle')` (use web-first assertions like `await expect(locator).toBeVisible()`). Never hit live third-party networks in unit tests.
- **6-Point Browser QA Proof Contract**: Before marking a UI flow verified, confirm: (1) zero console `error`s, (2) zero uncaught `pageerror`s, (3) zero unexpected `>=400` network responses, (4) primary user flow passes end-to-end, (5) reload/persistence holds, (6) keyboard navigation & desktop+mobile viewports show zero overflow/clipping.
