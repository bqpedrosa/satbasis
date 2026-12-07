# Coding Standards and Guidelines

This guide covers the programming conventions, architectural boundaries, and practices the repository follows. Human contributors and automated agents alike are expected to follow it.

Every section that states a rule names its **oracle**: the thing that decides whether the rule is honoured. Where a command, Biome rule or Semgrep rule is named, it fails independently and the reviewer need not restate the finding. `review` means no tool can decide it, so a reviewer judges it against the diff. `process` means the rule governs how work is done and is not checked against a diff. Grouping sections (`§2`, and `§4`–`§9`) state no rule of their own and defer to their subsections.

Every rule here is this repository's own. The machinery that produces and judges work — the pipeline, its stages, the review, the agent roles — is [the factory](https://github.com/bqpedrosa/dark-factory)'s, and this file links it rather than describing it. A sentence in this file that would become false when the factory releases is a review finding (`review`), not a description to keep in sync; [docs/agents/README.md](docs/agents/README.md) states the test that decides which side of the split a fact falls on.

---

## 1. Branch Naming Convention

Oracle: process.

New branches follow `{type}/{description-in-kebab-case}`.

Allowed types: `feat`, `fix`, `chore`, `refactor`, `docs`, `test`, `perf`.

- **Valid:** `feat/exchange-order-routing`, `fix/cursor-drift-detection`
- **Invalid:** `feature/newOrder`, `fix_order_12`

---

## 2. Commits

### 2.1 Atomic Commits

Oracle: process.

- Commits are atomic: one logical responsibility each.
- Avoid committing code that breaks builds, type checks, or tests across any workspace package.

### 2.2 Commit Messages

Oracle: `node scripts/check-commits.mjs <base>..<head>`, run as `pnpm check:commits` before opening a pull request.

All commit messages follow the Conventional Commits specification:

```text
<type>[optional scope]: <description>

[optional body]

[optional footer(s)]
```

- **Type:** `feat`, `fix`, `chore`, `refactor`, `perf`, `test`, `docs`.
- **Scope:** Workspace or domain (e.g., `web`, `api`, `deps`, `orders`, `ui`).
- **Description:** Imperative, present tense, lowercase, no trailing period.
- **Body:** Line-wrapped at 72 characters. Focus on context and motivation.
- **Footer:** Optional; carries issue references or breaking-change notes. Never a co-author or generated-by trailer, including by amending a message after the fact.
- Type, scope, description and footer breaches fail the check; a body over 72 characters warns.

---

## 3. Landings

Oracle: process.

A change reaches `master` by one of two paths.

- **A run's delivery.** The factory's engine pushes the certified tree onto `master` as one commit, and the trunk guard reads that commit: `ci.yml`'s `guard` job, which checks out the tree, installs from the lockfile and runs `pnpm build`, and answers nothing else ([docs/design/adr/0064](docs/design/adr/0064-the-trunk-guard-answers-the-clean-environment-question.md)). Everything the delivery machine already answered — lint, typecheck, the unit suite, the scenario suite — ran in the run's own `pnpm verify`, so a push repeats none of it. A landing has no pull request, and a red guard is the landing run's to repair.
- **A pull request.** A change no run certified — a bot's, a person's, or a branch a delivery published — is opened as a pull request, which carries the full gate: `pnpm verify` and the integration tests in CI. §3.2's draft rules and §3.3's review rules are the pull request's; §3.1 is both paths'.

### 3.1 Title and Criteria — held by: `node scripts/check-pull-request.mjs`

Oracle: `node scripts/check-pull-request.mjs`, run as `pnpm check:pr` — in a run, by the engine as `commands.validate`, handed the run's id.

A landing's commit subject and a pull request's title match `<type>[optional scope]: <description>` (§2.2). Example: `feat(api): add hmac signing for exchange order gateway`.

The same check requires acceptance criteria whenever the change touches `apps/*/src`, `packages/*/src` or `scripts/`, and it requires them where the review reads them. A run's review is judged against `factory.toml`'s `commands.change`, which is `gh issue view {ticket}`, so **the ticket** is what must carry them: the check reads the ticket the run came from and the description the delivery publishes, and a ticket that states no criteria fails the delivery whatever the description says. A pull request has no ticket the review is handed, so its description carries them. Either way they go under `## Acceptance criteria` as `- [ ]` / `- [x]` task-list items, the shape `.github/pull_request_template.md` shows, because the check counts those items and reads no other form: a table of criteria counts as none — #395, whose eleven criteria were a table.

### 3.2 Work in Progress

Oracle: process.

- Open a draft pull request while a change is in progress, and mark it ready for review once `pnpm verify` passes on the commit. `pnpm verify` includes `pnpm build`, so a tree that does not build does not pass it, and after [docs/design/adr/0064](docs/design/adr/0064-the-trunk-guard-answers-the-clean-environment-question.md) a build failure that reaches `master` is a red trunk. `pnpm verify` reads the files on disk, not a git object, so it is evidence about the commit only when the tree is clean and `HEAD` is the ref you are pushing. A review judges the commits the branch delivers, so an uncommitted change is part of what nobody judges.
- Install the pre-push hook once per clone: `pnpm hooks:install`. It runs `pnpm verify` against `HEAD`, and skips with a message when the tree is dirty or the ref being pushed is not `HEAD`, because in either case the result would not be about the commit. It also runs `pnpm check:commits` against the commits actually being pushed — the range git hands it, or `origin/master..<local sha>` for a branch the remote does not have yet — so a message that breaches §2.2 is refused before it leaves the machine: no workflow reads a commit message any more. `git push --no-verify` bypasses both deliberately.
- CI runs `pnpm verify` and the integration tests on the pull request once it is no longer a draft. A push to `master` runs neither: it runs the guard, which is the setup action and `pnpm build`, because a delivery's commit already passed the rest (§3). While a pull request is a draft, `pnpm verify` is the gate; the checks are not a per-push service. The security pass runs weekly on the default branch: its local equivalent is `pnpm security`, the same dependency audit, semgrep and gitleaks checks, and no hook runs it for you. The changed-lines coverage rule in §8.5 is the factory run's gate: `pnpm verify`, CI's `checks` job and `.githooks/pre-push` do not run it, so no pull request, hook or draft gate fails a change on a line no unit test executes.
- **`pnpm security` is deliberately outside `pnpm verify`, and a person is who runs it.** The oracle is `.github/workflows/security.yml`, on the default branch every Monday and on dispatch ([docs/agents/adr/0003](docs/agents/adr/0003-consolidated-pull-request-checks.md)); `scripts/security.mjs` is the same three checks locally — `pnpm audit --audit-level=high`, semgrep over `.semgrep/rules` and the public packs, and `gitleaks git .` over the whole history. Run it before a release, and on any change to `pnpm-lock.yaml` or `.semgrep/rules/`. Three reasons it is not a gate: semgrep and gitleaks are binaries the harness does not guarantee, and a gate that cannot start is a gate people learn to skip; gitleaks reads the entire history, so its cost grows with the repository rather than with the diff; and the audit answers to the registry, not to the diff — an advisory published overnight turns every unrelated branch red, so it is a reason to file the advisory, not to stop the change. A workflow the repository's settings disable is not an oracle either, and `gh workflow list --all` is how to see it: [docs/agents/adr/0011](docs/agents/adr/0011-an-oracle-runs-or-is-withdrawn.md) records which are switched off as this is written, and enabling one is a maintainer's setting rather than a change. #253 is where the missing sentence was found.

### 3.3 Code Reviews and Merging

Oracle: process; the AI review gate.

- Use `git commit --fixup` during review iterations, and squash fixups before merging.
- A pull request merges once discussions are resolved and CI passes; a delivery has landed by the moment the guard reads it, so a red guard is not a change that never landed — it is the landing run's repair (§3), and the ticket stays open until the guard concludes green.
- Every pull request is reviewed, whoever opened it, and the review is of the diff the pull request delivers: a change to the branch after a review makes that review stale, and a stale review is a review again before the pull request leaves draft.
- A change is ready to land when no finding against it names a rule this file states, every acceptance criterion it or its ticket states is met, and every finding a review raised against it is disposed of. A finding is disposed of when it is repaired in the change, filed as an issue carrying acceptance criteria and a readiness marker ([docs/agents/triage-labels.md](docs/agents/triage-labels.md)), or named as a non-goal in the description the change publishes. A finding with none of the three is not ready ([docs/agents/adr/0013](docs/agents/adr/0013-a-finding-is-disposed-of-in-one-of-three-records.md)).

---

## 4. Code Standards & Best Practices

### 4.1 Types vs Interfaces

Oracle: Biome `style/useConsistentTypeDefinitions` (`style: "type"`).

Use `type` for object shapes, unions, primitives, intersections and React component props. Use `interface` only where declaration merging is genuinely required; nothing in the codebase needs it today.

### 4.2 Event Handler Naming

Oracle: review.

- **Props / Definitions:** Prefix with `on` (e.g., `onOrderSubmit`, `onWalletConnect`).
- **Implementations / Handlers:** Prefix with `handle` (e.g., `handleOrderSubmit`, `handleWalletConnect`).

### 4.3 Pagination Standards

Oracle: review.

#### Offset Pagination

Used for static administrative tables and catalogs where direct page jumping is required.

- **Request Query Parameters:** `page`: 1-based index (`number`). Default: `1`.
- `pageSize`: Items per page (`number`). Default: `20`, Max: `100`.

```typescript
type PaginatedResponse<T> = {
  data: T[];
  pagination: {
    page: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
};
```

#### Cursor Pagination

Mandatory for high-frequency or real-time event feeds (blocks, orders, transactions).

- **Request Query Parameters:** `cursor`: Opaque identifier or timestamp pointer (`string | null`).
- `limit`: Items per batch (`number`). Default: `20`, Max: `100`.
- `direction`: `"forward" | "backward"`. Default: `"forward"`.

```typescript
type CursorPaginatedResponse<T> = {
  data: T[];
  pagination: {
    nextCursor: string | null;
    prevCursor: string | null;
    hasNextPage: boolean;
  };
};
```

### 4.4 Naming Conventions

Oracle: Biome `style/useFilenamingConvention` for filenames and `scripts/check-constants.mjs`, run by `pnpm lint`, for module-scope constant declarations; review for the rest.

- **Files & Directories:** `kebab-case` (e.g., `exchange-client.ts`, `order-table/`).
- **React Components:** `PascalCase` (e.g., `OrderTable`).
- **Functions & Variables:** `camelCase` (e.g., `signPayload`, `activeBalance`).
- **Constants & Environment Variables:** `SCREAMING_SNAKE_CASE` (e.g., `MAX_RETRY_LIMIT`, `MOCK_HEALTH`). `scripts/check-constants.mjs` decides which module-scope `const` declarations this reaches, and `scripts/check-constants.test.mjs` pins the shapes it accepts and rejects. Its verdict is the finding: a review does not restate it or extend it. It treats an array, `as const`, `Object.freeze` or a primitive literal as a constant, and a computed or otherwise non-literal initializer, a multi-line annotation, a function, a Zod schema, a client and an app/router instance as `camelCase`.

### 4.5 Enums vs String Unions and Objects with `as const`

Oracle: Biome `style/noEnum`.

Do not use TypeScript `enum`. Use string literal unions for discrete type variants, and frozen objects (`as const`) when runtime mapping or iteration is needed:

```typescript
const ORDER_STATUS = {
  Pending: "pending",
  Filled: "filled",
  Cancelled: "cancelled",
} as const;

type OrderStatus = (typeof ORDER_STATUS)[keyof typeof ORDER_STATUS];
```

### 4.6 Named Exports vs Default Exports

Oracle: Biome `style/noDefaultExport`, with the allowlisted entry points in `biome.json` and §9.1's inline suppression where a framework's loader takes no named export.

Use named exports for components, functions, hooks, helpers and schemas. Declare them as `export const name = (...) => …` rather than a `function` declaration, which is fine where hoisting or recursion needs it.

A default export is allowed only where a framework requires one: the Next.js special files under `apps/web/src/app/` (`page`, `layout`, `route`, `error`, `global-error`, `loading`, `not-found`, `template`, `default`), `apps/web/src/i18n/request.ts`, and `*.config.*` files. `biome.json` allowlists exactly these; a component or helper colocated under `app/**/_components` or `app/**/_lib` keeps named exports. A pi extension's factory under `scripts/` is the one case `biome.json` does not list: pi's loader imports a module's default export and cannot take a named one, so the file carries §9.1's inline `// biome-ignore lint/style/noDefaultExport: <reason>` instead.

### 4.7 Standard API Response Envelope

Oracle: review. The types live in `apps/api/src/index.ts` and are exported from `@zk-sats/api`.

All non-paginated backend responses use `ApiResponse<T>` — `apiResponseSuccess(data)` or `apiResponseError(code, message, details)`. Do not declare a second envelope; import the type and the helpers.

### 4.8 Barrel Files

Oracle: `scripts/check-boundaries.mjs`, run by `pnpm lint`.

- A module exposes its public surface through an `index.ts` barrel, and consumers import from it (`@/components/ui`, `@zk-sats/core`) rather than an internal path (`@/components/ui/button`). This keeps import paths stable when files move or split.
- A test imports its subject by relative path, because it sits beside it (§8.1).
- Import a `"use client"` module by its own path instead of re-exporting it through a shared barrel, so the barrel stays safe for a server component to import. This is why `apps/web/src/components` has no wholesale barrel.
- Inside a module, import siblings relatively (`./button`) to keep the barrel acyclic.
- Package entry points must not run bootstrap work or acquire long-lived resources on import; that belongs in a runtime entry such as `apps/api/src/server.ts`. One-shot fail-fast config parsing (`envSchema.parse(process.env)`, §5.5) is fine at startup, but a types-only contract package such as `@zk-sats/api` should export types only, so `import type` stays erased.

### 4.9 Optional Chaining

Oracle: review. SonarQube reports this as `typescript:S6582`; Biome does not cover it.

Prefer an optional chain over a null check that only guards a dereference of the same value. Write `value?.length !== expected`, not `value === null || value.length !== expected`.

### 4.10 Comments

Oracle: review.

- **No comments in application or package source.** `apps/*/src` and `packages/*/src` say what they do; anything needing explanation belongs in the commit message, the pull request description, or a document under `docs/`. This binds the diff: do not add a comment, and remove one on a line you are already changing.
- **Build tooling, CI and shell scripts are the exception.** `scripts/`, `.github/` and `*.sh` keep a short comment where the reason for something non-obvious would otherwise be lost, such as why a step is skipped. A comment that restates the code is still not wanted.
- **Vendored output keeps what it ships with.** `apps/web/src/components/ui` is shadcn CLI output (§8.1), not ours to reformat.

### 4.11 Duplicated Blocks

Oracle: `node scripts/check-duplication.mjs` and `node scripts/check-arrange-blocks.mjs`, run by `pnpm lint` as `pnpm check:duplication` and `pnpm check:arrange-blocks`, and pinned by `scripts/check-duplication.test.mjs` and `scripts/check-arrange-blocks.test.mjs`.

In production source, a run of eight or more consecutive lines that appears twice is one seam wearing two names: extract the function, hook or component the copies agree on. Indentation and blank lines are normalised away before the comparison, so reformatting a copy does not hide it.

`check-duplication` reads production source — `apps/*/src` and `packages/*/src` — and leaves `.test.`, `.spec.`, `playwright/`, `mocks/`, `fixtures/` and the vendored primitives alone: a fixture is data written as literals a factory would obscure, and those paths stay its carve-out. A test file's repetition under `apps/` and `packages/` is `check-arrange-blocks`'s: a run of four or more normalised lines at its third copy, contributing three or more steps, where a helper already performs those steps, is one seam too — and a block of five or more steps is refused when the helper performs all but one of them. A run contributing fewer than three steps names no helper and passes, and a `scripts/**/*.test.mjs` file is outside the walk, so its repetition stays the review's. §8.4 states the threshold and the shapes the review keeps. The repetition no helper makes mechanical — no helper to point at, or the wrong abstraction — stays the review's. `MAX_BLOCKS` in the first script and the copy count each block declares in the second are the tree's debt, not a licence: they may only go down, and the change that fixes a block lowers the number it sits under. A change that adds a block fails at the count it reaches, and every block found is named with its sites.

---

## 5. Workspace Architecture & Boundaries

```text
apps/api          Hono HTTP backend (stateless relay: price provider, node bridge)
apps/web          Next.js frontend (UI, local persistence, wallet derivation)
packages/core     Pure domain logic (schemas, parsing, derivation, FIFO)
```

### 5.1 Workspace Layout

Oracle: `scripts/check-boundaries.mjs` enforces `packages/core` purity; review for the rest.

- `apps/api`: An independent, stateless service. Holds only server-side configuration such as relay and price-provider endpoints. No database, no persisted ledger, and it never receives the user's exchange key or wallet descriptor. Any valuation it computes is transient.
- `apps/web`: Owns the on-device experience: UI, local persistence and local address derivation, plus direct read-only exchange calls.
- `packages/core`: Pure domain logic. Framework-, DOM- and storage-agnostic. Declares the persistence port, and must not import from `apps/*`, from `dexie`, or from any browser or Node built-in.
- `apps/web/src/lib/db`: The only module permitted to import `dexie`. Browser-only, guarded with `import "client-only"` so it throws if it reaches a Server Component, and never imported by a domain module.
- UI component primitives reside directly inside `apps/web/src/components/ui`.

### 5.2 Workspace Imports

Oracle: Semgrep (`.semgrep/rules/zk-sats-boundaries.yaml`).

- Cross-app imports between `apps/web` and `apps/api` are restricted to TypeScript type definitions only (`import type { AppType } from "@zk-sats/api"`).
- Keep the `@zk-sats/api` entry types-only (§4.8) so this stays true even if a value import is introduced by mistake.
- Avoid reaching across app boundaries with relative paths (`../../apps/*`); import through the workspace package instead.

### 5.3 Component Placement Rules

Oracle: review.

- **`apps/web/src/components/ui`**: Vendored, presentational primitives generated via **shadcn/ui** on **Base UI**. The only home for shadcn CLI output; hand-written or composed components never go here.
- **`apps/web/src/components`**: Shared application layouts, navigation shells, and app-wide providers (for example the theme provider).
- **`apps/web/src/app/**/_components`**: Feature-specific components strictly bound to a single domain entity.

### 5.4 Secret Isolation

Oracle: Semgrep (`.semgrep/rules/zk-sats-secrets.yaml`) and review.

**Operator secrets.** Anything the deployment owns rather than the user: signing keys, backend database credentials, infrastructure tokens.

- Never exist, be imported, or be bundled within `apps/web`.
- `apps/web` never declares environment variables for them.
- Any call the operator makes to an exchange on its own behalf executes inside `apps/api`.

**User-owned credentials.** Secrets the user supplies that grant access only to that user's own data.

- **The user's exchange key never leaves the device.** A read-only exchange key is entered in `apps/web`, used from the browser, never sent to `apps/api`, persisted server-side, or logged, and transmitted only to the party that issued it.
- **The wallet descriptor is never transmitted at all.** Address derivation is local; only individual addresses are ever queried.
- **No spending secrets.** No seed phrase, no `xprv`, and no passphrase capable of authorising a transaction. Watch-only, always.
- `apps/api` holds only server-side configuration the browser cannot, and never persists a user's exchange key, ledger, address history or descriptor.
- Credentials are never rendered, logged, or placed in the TanStack Query cache (§7.6).
- Anything that leaves the browser as a backup is encrypted with a passphrase-derived key first.

### 5.5 Environment Variable Validation

Oracle: Semgrep (`zk-sats.no-raw-process-env`).

Raw `process.env` access without schema parsing is prohibited. Each application parses and validates environment variables at startup using a Zod schema. `apps/api/src/lib/env.ts` is the reference.

---

## 6. Backend Architecture (apps/api)

### 6.1 Framework & Runtime

Oracle: review. The backend is built with **Hono**, running on Node.js using web-standard `Fetch`, `Request`, and `Response` interfaces.

### 6.2 Input Validation with Zod

Oracle: review.

Every endpoint accepting query parameters, route parameters, or request bodies validates payloads using `@hono/zod-validator`.

Query parameters arrive as strings. Do not use `z.coerce.boolean()` to parse a boolean flag: it applies JavaScript `Boolean(...)`, so `Boolean("false")` is `true`. Use `z.stringbool()` (Zod 4) or an explicit enum with a transform.

### 6.3 End-to-End Type Safety (RPC)

Oracle: review.

The root Hono application chains route definitions and exports its composite application type for client consumption: `export type AppType = typeof app`. Breaking the chain, or wrapping handlers in an untracked helper, erases the client's inferred types.

### 6.4 Error Handling & HTTP Status Codes

Oracle: review.

- Return semantic HTTP status codes (`400` bad inputs, `401` unauthorized, `403` forbidden, `404` missing records, `429` rate limits, `500` internal failures).
- All error responses conform to the `ApiResponseError` schema (§4.7).

### 6.5 Feature & Endpoint Structure

Oracle: review.

Organise `apps/api` by feature (domain), not by technical layer. Each feature owns its schemas and its route. There are no global `controllers/`, `services/`, `dtos/` or `repositories/` folders.

**Schemas are the DTOs.** Define request and response payloads as Zod schemas and derive their types with `z.infer`; do not hand-write an interface or type that mirrors a schema. Name schemas `<name>QuerySchema`, `<name>RequestBodySchema`, `<name>ResponseSchema` and export the inferred types as `<Name>Query`, `<Name>RequestBody`, `<Name>Response`. The response schema is the single source of truth for the endpoint payload; annotate the handler payload with the inferred type so the compiler enforces it.

**Routes stay thin.** A route validates input, delegates, and returns the `ApiResponse` envelope (§4.7). Extract a `<name>.service.ts` into the feature folder when any of these is true: the logic is shared by two or more routes; it performs side effects (exchange calls, signing, database access); or it is too long to read at a glance. Do not create empty service files "for later", and add a repository layer only once the app owns a database.

**Centralise errors.** Schema-validation failures belong to `@hono/zod-validator`'s error hook, which returns the `ApiResponseError` envelope with a `400` (§6.2). When a route or service first needs to signal a domain failure, add `lib/errors.ts`: an `AppError` base plus subclasses that carry `code`, `status` and optional `details`. Routes and services `throw` these errors; `app.onError` maps an `AppError` to `apiResponseError(code, message, details)` with its status, and falls back to a `500 INTERNAL_SERVER_ERROR` for anything else. Do not hand-roll status codes or error envelopes for domain failures inside individual handlers (§6.4).

**Keep runtime schemas shared deliberately.** Endpoint DTOs and the §4.7 `ApiResponse` envelope live in `apps/api`; `apps/web` imports only inferred types from it (§5.2). Domain schemas live in `packages/core` (`@zk-sats/core`): `LedgerEvent`, `Source`, `Wallet`, `Address`, `Utxo`, the price and portfolio types, and the §4.3 cursor envelope — `CursorPaginatedResponse` and the `paginateByCursor` helper — because a persistence port declared in core returns it and core must not import from `apps/api` (ADR-0018). `apps/api` response schemas compose these rather than mirroring them, and `apps/web` may import the core runtime schemas. This is ADR-0006's exception to "runtime schemas live in `apps/api`", amended for the cursor envelope by ADR-0018. Move a runtime schema into `packages/core` when it is a domain concept or a port return type, not when a second consumer appears. Transport concerns stay in `apps/api`.

---

## 7. Frontend Architecture (apps/web)

### 7.1 Route Hierarchy & Domain Colocation

Oracle: review.

Folder structures inside `apps/web/src/app/` map directly to URLs. Colocate private components and domain helpers using folders prefixed with `_`. A route may exist as a placeholder before its screen lands; keep placeholders minimal and leave them un-abstracted.

### 7.2 UI System & Styling (shadcn/ui + Base UI + Tailwind)

Oracle: review.

Consult the guidance corpus with `pnpm -w mwg search "<2–5 word query>"` or `pnpm -w mwg retrieve "<comma-separated guide ids>"`; a guide too large to print is saved under the repository's `.factory/tmp`, whichever directory the command ran from, and that path is read with the file-reading tool.

- **Component Installation:** Add primitives using the shadcn CLI inside `apps/web`:

```bash
pnpm dlx shadcn@latest add <component-name>
```

- **Primitive Engine:** Driven by **Base UI** primitives with native CSS animations and clean React 19 support.
- **Design Preset:** Standardized on the **Nova** preset, utilizing **Lucide** icons and **Geist** typography.
- **Location:** All UI primitives live in `apps/web/src/components/ui` (§5.3).
- **Zero Runtime Overhead:** Do not introduce runtime CSS-in-JS solutions (such as Emotion or styled-components).
- **Class Merging:** Merge conditional classes with `cn()` from `@/lib/utils` (the alias re-exports the `cn` package, a drop-in for `clsx` + `tailwind-merge`).
- **React Imports:** Import the members you use by name (`import { useState, type ReactNode } from "react"`), rather than `import * as React` or `React.` in a component.
- **Read-only Props:** Declare props as `Readonly<Props>`, inline or as an intersection; components do not mutate them.
- **Generated Primitives:** Normalize shadcn CLI output to the rules above before committing it, and keep the file vendored and presentational. When a primitive needs behavior we own, compose it in `apps/web/src/components` instead of editing `components/ui`.
- **Separation of Concerns:** Components inside `components/ui/` stay presentational. Business logic, data fetching, and route states belong outside it.

### 7.3 Data Fetching via Hono RPC & TanStack Query

Oracle: review. The shared wrapper lives in `apps/web/src/lib/api-client.ts`; read it there rather than restating it here.

Network calls use Hono's RPC client (`hc`) integrated with **TanStack Query**. All RPC calls go through the shared utility that evaluates the HTTP status, parses the standard `ApiResponse` envelope, and throws a typed `ApiError` on failure.

#### 7.3.1 Shared Client and Error Wrapper

Oracle: review.

`apiClient` is `hc<AppType>(env.NEXT_PUBLIC_API_URL)`; `unwrapApi` unwraps an RPC response to its payload or throws. The one subtle rule: `unwrapApi` types its request argument as `Promise<{ json: () => Promise<ApiResponse<T>> }>`, which is what lets `T` infer from the RPC response. Never type `json` as `Promise<unknown>` (it forces `T` to `unknown`) and never pass an explicit type argument at the call site. Import the wrapper from the `@/lib` barrel, never the internal file path (§4.8).

#### 7.3.2 Component Consumption

Oracle: review.

A query passes `unwrapApi(apiClient.api.v1.orders.$get())` to `queryFn`, so the endpoint payload type flows through without naming it by hand.

#### 7.3.3 One Hook per File

Oracle: `pnpm lint` for the colocated test (§9.1); review for the rest.

A React Query hook is its own module: one hook per file, named after the hook (`use-sources.ts` exports `useSources`), with a colocated test file (`use-sources.test.tsx`). A file that exports several hooks hides which one a failing test belongs to.

The colocated test is mechanical, so it is a check: a module named `use-*.ts(x)` that imports TanStack Query without a `.test.ts(x)` beside it fails `pnpm check:hooks`. One hook per file and composition are judgement, and stay with the review.

Composition belongs in the component, not in the hook module. A hook that wraps other hooks — `useSourceIntake` calling `useAddSource`, say — is still one hook and still gets one file.

### 7.4 Server Component Guardrails

Oracle: review.

- Any server-side utility or data fetcher in `apps/web` declares `import "server-only";` at the top of the file.
- Server Actions must not perform direct exchange trading or secret management; all operations route through `apps/api`.

### 7.5 Internationalization (i18n)

Oracle: review.

All user-facing text in `apps/web` goes through **`next-intl`** (`apps/web/messages/en.json`); avoid hardcoded strings. Use `getTranslations` for Server Components and `useTranslations` for Client Components. English (`en`) is the only locale shipped today; Portuguese (`pt`) is planned.

Asset units and tickers are the exception. `sats`, `BTC`, `Bitcoin` and the Bitcoin glyph `₿` read the same in every locale — they are units and proper nouns, not copy — so they may appear literally in a component. Fiat currency symbols and all number formatting still come from `Intl` through `@/lib`.

### 7.6 Privacy & Client-Side Constraints

Oracle: review.

These keep the trust model in `README.md` and §5.4 true at runtime.

- **No third-party scripts and no analytics; one policy the browser enforces.** No external script tags, no tag managers, no telemetry. Every document response carries exactly one `Content-Security-Policy` header, built per request by `apps/web/src/proxy.ts` from `apps/web/src/lib/csp.ts`: `default-src 'self'`, `script-src 'self' 'nonce-<per-request>' 'strict-dynamic'`, `style-src 'self' 'unsafe-inline'`, `img-src 'self'`, `font-src 'self'`, `connect-src 'self'`, the validated `NEXT_PUBLIC_API_URL`'s origin when it differs, and `https://api.strike.me` — the party that issued a read-only Strike key, which the browser asks directly ([docs/design/adr/0085](docs/design/adr/0085-a-strike-account-is-reconciled-from-the-browser.md)), `worker-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'` and `form-action 'self'` ([docs/design/adr/0059](docs/design/adr/0059-the-origin-runs-only-what-a-per-request-nonce-names.md)), and the same response carries `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` and `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()` from `SECURITY_HEADERS` ([docs/design/adr/0065](docs/design/adr/0065-the-framing-form-and-response-headers-join-the-policy.md)). Adding a third-party origin is a decision for an ADR, not a configuration change, and `apps/web/playwright/csp.spec.ts` is where a render that violates the policy fails.
- **Secrets are never rendered, logged, or cached.** A credential must not reach a rendered node, a log sink, an error reporter, or the TanStack Query cache. Read it from the local store at the call site and keep it out of every derived structure.
- **Drag-and-drop is never the only way to supply a file.** Every dropzone pairs with a real `<input type="file">` that is operable by keyboard alone.

---

## 8. Testing Standards

### 8.1 Unit Testing (Vitest)

Oracle: `pnpm test:unit`.

- **Scope:** Business logic, Zod schemas, Hono route handlers, utility functions, hooks and shared UI components.
- **Placement:** Put test files next to their implementation files using the `.test.ts` or `.spec.ts` suffix.
- **Generated code:** shadcn CLI output under `apps/web/src/components/ui` is vendored, so it is excluded from the unit coverage floor and exercised through composition and the Playwright shell suite instead. Exclusion from the floor is not a ban on tests: anything carrying behavior we own, or that is cheap to isolate, is tested directly and stays inside the floor. Everything outside `components/ui` keeps the floor.

### 8.2 Integration & E2E Testing (Playwright)

Oracle: `pnpm test:integration`.

- **Scope:** Critical user flows (e.g., wallet connections, data table interactions, simulated API failures).
- **Placement:** All E2E test files must remain completely isolated from unit tests, placed inside `apps/web/playwright/`.

### 8.3 API Mocking (MSW)

Oracle: review; handlers live in `apps/web/src/mocks/handlers.ts`.

Network mocking for tests and isolated local development is handled by **Mock Service Worker (MSW)**, intercepting HTTP requests at the network level rather than polluting React components or TanStack Query hooks with fake data logic.

#### 8.3.1 Handler Definitions

Oracle: review.

Mock responses follow the `ApiResponse` envelope (§4.7). See `apps/web/src/mocks/handlers.ts`.

#### 8.3.2 Mocking Rules

Oracle: `scripts/check-boundaries.mjs` for the `@/mocks` ban; review for the rest.

- **Integration Tests (Playwright):** Use MSW inside the Playwright test setup to simulate exchange failures, rate limits, and successful trades without hitting the real `apps/api` service.
- **No Inline Component Mocks:** Never write conditional logic like `if (process.env.MOCK) return FAKE_DATA;` inside UI components or API clients. Rely purely on MSW's network interception. Production code must not import `@/mocks` (§9.1).

### 8.4 Test Code Conventions

Oracle: review, with the barrel rule and production code's reach into `src/test/` enforced by `scripts/check-boundaries.mjs`, a test's assertion strength by `scripts/check-test-assertions.mjs`, and every navigation under `apps/web/playwright` by `scripts/check-navigations.mjs`.

Tests are code and are held to the same naming (§4.4), formatting (§9.1) and type-checking (§9.2) standards as application code. Six rules differ.

- **Imports.** A colocated test imports its subject by relative path (`./use-health`, `./health.route`). It may also import the composition root (`../../app`) to assert cross-cutting behaviour that exists only at the app level — CORS, 404 handling, the error envelope. A test does not import a sibling module's internals when a barrel already exposes them: take every symbol you can from the barrel and keep an internal path only for one it withholds, such as `resetSourcesStore`.
- **Fixtures.** A test never uses a credential literal shaped like a real provider's, such as `sk_live_…`. The secret scan walks the entire history, so one such string keeps the weekly scan red until it is out of the history, not only on the change that added it. Use an obvious placeholder of the length the code under test needs, and annotate the single line with `gitleaks:allow` on the rare occasion a value has to look real.
- **Helpers.** Extract mechanical boilerplate — narrowing an `ApiResponse`, repeating the same envelope assertion — into a local helper once it appears three or more times, where one repetition is four or more consecutive lines after whitespace is normalised. Move it to `src/test/` when a second test file needs it; test helpers are imported by relative path and never re-exported from a production barrel. Prefer clarity over DRY for descriptive setup. **In a test file under `apps/` or `packages/`, `scripts/check-arrange-blocks.mjs` decides the repetition a helper already performs.** It refuses a run of four or more normalised lines at its third copy where an exported helper in a `*-helpers.ts` module or under `src/test/` already performs those steps, and names the sites and the helper. A run contributing fewer than three steps names no helper and passes; a block of five or more steps is refused where the helper performs all but one of them; and a `scripts/**/*.test.mjs` file is outside the walk, so its repetition stays the review's. §4.11's `check-duplication` still reads production source and leaves `.test.`, `.spec.`, `playwright/`, `mocks/` and `fixtures/` alone, as its own test pins. Three shapes stay the review's: a repetition no helper performs, where the helper is the change's to create; a repetition already at the tree's declared count in a test a change repairs; and whether the helper is the right abstraction. So this threshold binds the test lines a change touches: a test a change adds or repairs, whose copy appears a third time, gets the helper in that change. The arrange blocks the tree already carries are not this rule's work, and the counts that exempt them may only go down.
- **Waits.** Synchronising with the test runner (`await waitFor(…)`, `await screen.findBy…`) is mechanics, not shared boilerplate, and a repeated readiness wait does not need extracting. The helper rule still applies to assertions about the subject.
- **Navigations.** Every `page.goto(` and `page.reload(` in `apps/web/playwright` goes through the helper in `apps/web/playwright/settle.ts`, which issues the navigation and resolves once the loaded document publishes at least one `[data-gate-state]` and none of them reads `starting` — `ready`, `stalled` and `failed` are all settled, because a document that named a stall or a failure has left `starting` and its answer is the alert. `scripts/check-navigations.mjs` refuses a raw call anywhere under that directory except the helper's own file and `csp.spec.ts`, whose cases claim response headers and load a document the app does not own. The helper is mechanics like the waits above, not this rule's boilerplate, and it takes no timeout of its own: a document that never settles fails its case through Playwright's own budget.
- **Assertions.** A test asserts something that can fail. `scripts/check-test-assertions.mjs` rejects six shapes and nothing else: an expectation computed from its own subject — `expect(event.pairingStatus).toBe(event.id.endsWith("_15") ? "pending" : event.pairingStatus)`, where the expectation is read off the actual — a case whose every assertion is a shape check (`toBeDefined`, `toBeUndefined`, `toBeTruthy`, `toBeFalsy`, `toBeTypeOf`), a case that asserts nothing, an expectation over a literal its own binding fixes — `const notAnEvent: [Extract<ResolvedBasis, LedgerEvent>] extends [never] ? true : never = true;` followed by `expect(notAnEvent).toBe(true)`, where the declaration and `pnpm typecheck` (§9.2) carry the claim and the assertion cannot fail — an assertion whose Playwright `timeout` is at or above the effective test timeout — `await expect(page.getByTestId("wallet-deeper-answer")).toBeVisible({ timeout: 30_000 })` under Playwright's own `30 000` default, where the test fails as `Test timeout of 30000ms exceeded` before the assertion's ceiling can elapse — and a case that navigates and then claims only an absence — `await page.goto("/activity")` followed only by `expect(page.getByTestId("activity-row")).toHaveCount(0)`, which the loading state satisfies: `LedgerTableSkeleton` renders `activity-loading` and no row while the query is pending, and `activity-empty` renders only once it settles. The binding the fourth shape reads is a `const` declarator in the case body initialised to the asserted literal; where the body binds the same name again — by a further declaration, a destructuring pattern or a parameter — the assertion reads that binding, so it can fail and is not reported. It leaves alone what no line can decide: a title that contradicts its body, an assertion about a fixture's property (the premise is load-bearing — #256 added two so the negative assertions beside them cannot pass vacuously), a recomputed call, which is a determinism claim rather than a tautology, and a literal bound through a call or read off an object property, which can differ. Those stay with the review, and the check's own header records the measurements behind the shapes it does not carry.

### 8.5 Deriving Tests from the Design Context

Oracle: review; the criteria live on the ticket (§3.1).

A test is derived from the design, never from the implementation. A test written against the code it accompanies can only confirm what that code already does, so the two share whatever the code got wrong. Coverage does not catch this: `packages/core` has sat above 97% statement coverage with a merge rule the ADRs state having no assertion at all.

- **Source.** Every test case is traceable to a decision or a specification line: an ADR under `docs/design/adr/`, or a document under `docs/design/` — `glossary.md`, `strike-csv.md`, or a field list. Where the design context is silent about behaviour a change introduces, that is a spec gap. Raise it; do not record the implementation's behaviour as the expectation.
- **Per-field criteria.** Any data structure the change stores, parses or transports gets one criterion per field the specification describes: which side wins when both carry a value, what happens when one side omits it, and what a `null` means.
- **Seams.** Test at a seam agreed while the spec was written, before any code existed. Prefer an existing seam to a new one, and the highest seam that reaches the behaviour.
- **Unit, scenario, typecheck or review.** Each criterion says where it is verified: `unit` for behaviour under §8.1, `scenario` for a user-visible flow under §8.2, `typecheck` for a claim carried by a declaration and `pnpm typecheck` (§9.2), or `review` where a reading of the diff is what decides it — as it is for a change that alters no behaviour or flow. A criterion that names none of the four is unfinished.
- **Names its test, and its oracle stays a kind.** A criterion names the test file and the test that proves it, in the criterion's own words, and its `Verified by` cell still names only a kind — `unit`, `scenario`, `typecheck` or `review` — and a kind a gate line answers is spelled as `scripts/factory-verify.sh` prints it: `PASS unit`, `PASS typecheck`, and `PASS integration` for `scenario`; a `review` criterion names no gate line because a reading of the diff is what decides it. How the factory joins a cell's kind to the line it names, and what a landing records for a criterion no line joins, are the factory's ([dark-factory ADR-0072](https://github.com/bqpedrosa/dark-factory/blob/main/docs/adr/0072-a-claim-the-run-acts-on-is-one-it-can-show.md)). A cell saying `unit:apps/web/src/lib/chain/wallet-scan.test.ts` names an oracle nothing prints. Where the behaviour is a transport fact — what the configured upstream answers, or which route it is asked — the criterion names the probe or the scenario that reads that host, and one recorded run of it. No gate in this repository probes an upstream ([docs/design/adr/0039](docs/design/adr/0039-a-history-page-is-paged-by-the-chain-route.md) §Consequences), so that run is evidence and not a gate, the shape `pnpm security` already has (§3.2).
- **A floor, not a ceiling.** The criteria are the minimum a change must show. Behaviour found while implementing is added to them; it does not fall outside the list.
- **Changed lines.** The per-change rule is coverage of the changed lines: `scripts/factory-verify.sh` runs `node scripts/coverage-changed.mjs` as its last step, which reads the unit suites' coverage report for the changed source under `packages/core/src`, `apps/api/src` and `apps/web/src` and prints one `PASS coverage-changed` line, one `FAIL coverage-changed:<repository-relative source>:<line>` per changed line no test executes, or no line at all when the change judges no source. No pull request, hook or draft gate runs it ([docs/agents/adr/0020](docs/agents/adr/0020-mutation-testing-is-removed.md) is the decision, its measured cost and the paths it cannot see).
- **Traceability.** The criteria a change is judged by belong in the ticket's `Acceptance criteria` section under `- [ ]` items (§3.1), which `pnpm check:pr` counts and reads in no other form; a pull request states them in its description instead, and a delivery's description restates them. A criterion that lives only in a chat or a commit message is judged against nothing.

Two rows show the shape:

| Criterion | Verified by |
| --- | --- |
| `apps/web/src/lib/chain/wallet-scan.test.ts`'s "costs the gap per chain plus one history request per used address" holds one `history` call per used address. | unit |
| `pnpm probe:chain --address <address>` reads one address's history from the configured host and prints the calls it made, the pages it read and whether a refusal carried `Retry-After`. | review |

[docs/agents/test-strategy.md](docs/agents/test-strategy.md) records which oracle is responsible for what.

---

## 9. Tooling & Quality Standards

### 9.1 Linting and Formatting

Oracle: `pnpm lint`.

`pnpm lint` runs Biome (`biome check --error-on-warnings .`), then `scripts/check-boundaries.mjs`, then `scripts/check-constants.mjs`, then `knip` (`pnpm check:dead-exports`), then `scripts/check-duplication.mjs`, then `scripts/check-hooks.mjs`, then `scripts/check-test-assertions.mjs`, then `scripts/check-arrange-blocks.mjs`, then `scripts/check-navigations.mjs`, then `scripts/check-clear-part-labels.mjs`, then the scripts' own tests. Format with `pnpm biome check --write .`.

`--error-on-warnings` is what makes §9.1 a rule rather than a report: a warning the tree carries is a rule nobody keeps, and two runs of carried warnings is what [#253](https://github.com/bqpedrosa/zk-sats/issues/253) was filed for. A warning a change introduces is fixed in the change, or turned off where it is wrong about the line — and §4.10 decides which of the two ways, because it leaves nowhere to write a reason inline in `apps/*/src` or `packages/*/src`. In `scripts/`, `// biome-ignore <rule>: <reason>` on the line; `scripts/check-constants.test.mjs` carries one, for the literal template string that is the checker's own input. In application and package source, a named path in `biome.json`'s `overrides`: `apps/web/src/lib/formatters.test.ts` carries one, for a spy whose implementation replaces `Intl.NumberFormat`, which the code under test constructs with `new`, so it cannot be the arrow the rule suggests. The vendored `components/ui` primitives are §4.10's third case: a rule they ship with is turned off for their paths, never suppressed line by line.

`check-boundaries.mjs` mechanically enforces the import-shape rules, so a violation fails before review:

- a barrel must not re-export a `"use client"` module (§4.8);
- production code takes its symbols from the barrel and may use a module's own path only for a `"use client"` module (§4.8); the vendored `components/ui` primitives and the mock setup are exempt;
- production code must not import `@/mocks` (§8.3.2);
- a test must take a barrel-exposed symbol from the barrel (§8.4).

`biome.json` also enforces §4.1, §4.4 (filenames), §4.5 and §4.6, and `.semgrep/rules/` enforces §5.2, §5.4 and §5.5. `check-constants.mjs` mechanically enforces the §4.4 constant rule and `pnpm test:scripts` pins what it accepts and rejects, so its verdict is the finding. Run either check script on its own with `pnpm check:boundaries` or `pnpm check:constants`.

`check-hooks.mjs` mechanically enforces the colocated test §7.3.3 requires: a `use-*.ts(x)` module that imports TanStack Query must sit beside a `.test.ts(x)`. It judges nothing else in that section. `pnpm test:scripts` pins it too, and `pnpm check:hooks` runs it alone.

`check-test-assertions.mjs` mechanically enforces the assertion strength §8.4 requires: an expectation computed from its own subject, a case whose every assertion is a shape check, a case that asserts nothing, an expectation over a literal its binding fixes, an assertion whose Playwright `timeout` is at or above the effective test timeout, and a case that navigates and then claims only an absence each fail `pnpm check:test-assertions`. What a test's claim needs beyond those six shapes — a title that contradicts its body, an assertion about a fixture's property, and a literal bound through a call or read off an object property — stays with the review. Its header records the two rules it withdrew, with the measurement behind each. The fourth shape reads the case body's own bindings: a `const` declarator initialised to the asserted literal is refused, a name the body binds again — by a declaration, a destructuring pattern or a parameter — suppresses the finding, and a call's argument list is no binder. `pnpm test:scripts` pins the shapes it accepts and rejects, and `pnpm check:test-assertions` runs it alone.

`check-arrange-blocks.mjs` mechanically enforces the repetition §8.4 sends to the check instead of the review: a run of four or more consecutive normalised lines at its third site, in a test file under `apps/` or `packages/`, where an exported helper in a `*-helpers.ts` module or under `src/test/` already performs those steps, fails `pnpm check:arrange-blocks` naming the sites and the helper. A run contributing fewer than three steps names no helper and writes no finding, and a block of five or more steps is refused where the helper performs all but one of them. A `scripts/**/*.test.mjs` file is outside that scope, so its repetition stays the review's. The steps are compared with literal arguments erased, so a block that passes a literal where the helper takes a parameter still pairs. The counts it declares for the tree's own blocks are a ratchet, so a change fails where it adds a copy and not where the debt it inherits is already counted. What it cannot see stays with the review: a repetition no helper performs, whether the helper is the right abstraction, whether a repaired test's existing block should be extracted, and whether the repeated lines assert the right thing. A block at its declared count writes no finding, and the check needs no git base, so it decides the same thing in CI's shallow checkout. `pnpm test:scripts` pins the shapes it accepts and rejects, and `pnpm check:arrange-blocks` runs it alone.

`check-navigations.mjs` mechanically enforces the navigation rule §8.4 states: a `page.goto(` or `page.reload(` anywhere under `apps/web/playwright` fails `pnpm check:navigations` unless it sits in `apps/web/playwright/settle.ts` or `apps/web/playwright/csp.spec.ts`, whose two names are the whole allowlist. It reads `goto` and `reload` only, blanks comments before it looks (so a call a comment names is not read, and a `//` inside a URL is not taken for one), and judges nothing about whether the state a case waits on is the right one. `pnpm test:scripts` pins the shapes it accepts and rejects, and `pnpm check:navigations` runs it alone.

`check-clear-part-labels.mjs` mechanically enforces the catalogue the delete-all report draws its part names from: every member of `LocalDataClearPart` needs a non-empty `Settings.danger.removed.<part>` string in `apps/web/messages/en.json`, and every direct child of that group must name a member, so a part with no label and a label no part names each fail `pnpm check:clear-part-labels` with the unpaired name and the catalogue it was read from. It derives both sides from the tree — the members out of `apps/web/src/lib/local-data.ts`, the labels out of that one catalogue — and transcribes neither. What it cannot see: the siblings of `removed` under `Settings.danger`, which neither satisfy a part nor count as a label no part names; a second locale catalogue, because `LOCALES` ships `en` alone (§7.5); and anything about the copy's wording. An input it cannot read, a declaration it cannot find, and a member that is not a bare string literal all fail closed rather than passing, because a check that compared two empty sets reads exactly like a rule that passes (`docs/agents/adr/0011`). `pnpm test:scripts` pins the shapes it accepts and rejects, and `pnpm check:clear-part-labels` runs it alone.

`knip`, run as `pnpm check:dead-exports`, mechanically enforces the dead-export half of §4.8's surface rule: an exported symbol or type no other module imports fails it. `include` is `exports` and `types` alone, so an unused file, an unused or unlisted dependency, an unresolved import, a duplicate export and an unused class or enum member never fail this gate. It reads the workspace graph pnpm and Turbo lay out — the Next.js route, layout, route-handler, `proxy` and `instrumentation` files, each package's `exports`/`main` map, `scripts/*.mjs`, the `playwright/` and `src/test/` files, and each workspace's `tsconfig.json` path aliases — and `knip.jsonc` is where the entry points it does not supply itself and its one exclusion live. What it cannot see: an export an entry re-exports that nothing outside the entry imports, because `includeEntryExports` is off (§4.8 makes the barrel a module's surface, and ADR-0006 a package's `exports` map a declared one); a type a used export's signature names, which knip treats as used; a vendored `apps/web/src/components/ui` primitive, excluded because §5.3 and §8.1 make that directory shadcn CLI output; and a file no import reaches at all, which is a whole-file finding outside this gate's classes.

### 9.2 Type Checking — held by: `pnpm typecheck`

Oracle: `pnpm typecheck` (zero TypeScript errors across all workspace packages).

### 9.3 What the Implement Stage Runs

Oracle: review — a person reads the round's reply, and each check it claims is decided as the table below says.

The engine's implement stage is the one that writes a change, and it is handed no oracle of its own ([dark-factory's implement skill](https://github.com/bqpedrosa/dark-factory/blob/main/skills/implement/SKILL.md)). The verify that runs after the stage — `factory.toml`'s `[commands] verify`, `bash scripts/factory-verify.sh {id}` — runs the whole-tree form of each check below, and a failure it finds returns as the next attempt. A check the round runs itself costs one attempt and leaves the tree under the cursor that broke it; a check it leaves to that verify costs an attempt that arrives with a signature and no tree, so the next round re-reads the source to find what the log already named. So the boundary sits at the checks its slice can break, and a check that reads the whole tree is run on every slice rather than matched against a list of paths: a round replies only after running the checks its slice can break, and names in its reply what it ran and what it left to the verify.

| Check the round runs | What decides whether it ran |
| --- | --- |
| `pnpm lint` (§9.1), on every slice: it walks the whole tree, so no path list names what its checks read | the gate runs the same command, and its line — `PASS lint` or `FAIL lint` — is what reads it. |
| `pnpm typecheck` (§9.2) | the gate runs the same command, and its line — `PASS typecheck` or `FAIL typecheck` — is what reads it. |
| the unit specs that cover the files the slice changed (§8.1) | a person reading the round's reply: `PASS unit` records the whole suite running after the stage, so no gate line says a subset ran inside it. |
| the Playwright spec of any slice the round changed under `apps/web` (§8.2) | a person reading the round's reply: `PASS integration` records the whole suite running after the stage, so no gate line says the touched spec ran inside it. |
| the reply naming the checks it ran | a person reading the round's reply — `held by: —`, because no check reads it. |

Run the unit subset as `pnpm --filter <workspace> exec vitest run <spec> --coverage.enabled=false`: the three configs enable coverage with 80% thresholds, which a subset cannot meet, and the full unit run the verify makes is what writes the report §8.5's gate reads. Run the browser case as `PLAYWRIGHT_PORT=<port> pnpm --filter @zk-sats/web exec playwright test playwright/<spec>`: the spec is written relative to `apps/web/playwright.config.ts`'s `testDir`, and the port is the round's own and never 3000, because a dev server there may already answer and the config reuses a server it finds.

The gates left to the verify are the ones that need the whole tree or the whole report: `pnpm build` (§3.2) and the full unit suite are `pnpm verify`'s, and the full Playwright suite (§8.2) and the coverage artifact §8.5 reads are `scripts/factory-verify.sh`'s, which `pnpm verify` does not run. The browser command builds `apps/web` before it starts its server, so a web slice's build is answered there; none of these is run twice.

One case makes running the touched check the wrong answer: a gate red for a reason the change cannot fix — a broken base, a missing tool, a design that does not decide. Repairing it spends the round's attempts on a tree it did not break, so the work stops for a person at the stage's blocker rather than taking another round.

---

## 10. Versioning

Oracle: review.

This project strictly adheres to [Semantic Versioning (SemVer)](https://semver.org/): `MAJOR.MINOR.PATCH`.

- **MAJOR:** Breaking changes across public API boundaries or workspace contracts.
- **MINOR:** Backwards-compatible features and non-breaking route extensions.
- **PATCH:** Backwards-compatible bug fixes and security patches.
