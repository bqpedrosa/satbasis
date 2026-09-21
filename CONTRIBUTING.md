# Coding Standards and Guidelines

This guide provides the core programming conventions, architectural boundaries, and best practices for the repository. All human contributors and automated agents must adhere to these standards.

- [1. Branch Naming Convention](#1-branch-naming-convention)
- [2. Commits](#2-commits)
  - [2.1 Atomic Commits](#21-atomic-commits)
  - [2.2 Commit Messages](#22-commit-messages)
- [3. Pull Requests](#3-pull-requests)
  - [3.1 Title Convention](#31-title-convention)
  - [3.2 Work in Progress](#32-work-in-progress)
  - [3.3 Code Reviews and Merging](#33-code-reviews-and-merging)
- [4. Code Standards & Best Practices](#4-code-standards--best-practices)
  - [4.1 Types vs Interfaces](#41-types-vs-interfaces)
  - [4.2 Event Handler Naming](#42-event-handler-naming)
  - [4.3 Pagination Standards](#43-pagination-standards)
  - [4.4 Naming Conventions](#44-naming-conventions)
  - [4.5 Enums vs String Unions and Objects with as const](#45-enums-vs-string-unions-and-objects-with-as-const)
  - [4.6 Named Exports vs Default Exports](#46-named-exports-vs-default-exports)
  - [4.7 Standard API Response Envelope](#47-standard-api-response-envelope)
  - [4.8 Barrel Files](#48-barrel-files)
- [5. Workspace Architecture & Boundaries](#5-workspace-architecture--boundaries)
  - [5.1 Workspace Layout](#51-workspace-layout)
  - [5.2 Workspace Imports](#52-workspace-imports)
  - [5.3 Component Placement Rules](#53-component-placement-rules)
  - [5.4 Secret Isolation](#54-secret-isolation)
  - [5.5 Environment Variable Validation](#55-environment-variable-validation)
- [6. Backend Architecture (apps/api)](#6-backend-architecture-appsapi)
  - [6.1 Framework & Runtime](#61-framework--runtime)
  - [6.2 Input Validation with Zod](#62-input-validation-with-zod)
  - [6.3 End-to-End Type Safety (RPC)](#63-end-to-end-type-safety-rpc)
  - [6.4 Error Handling & HTTP Status Codes](#64-error-handling--http-status-codes)
- [7. Frontend Architecture (apps/web)](#7-frontend-architecture-appsweb)
  - [7.1 Route Hierarchy & Domain Colocation](#71-route-hierarchy--domain-colocation)
  - [7.2 UI System & Styling (shadcn/ui + Base UI + Tailwind)](#72-ui-system--styling-shadcnui--base-ui--tailwind)
  - [7.3 Data Fetching via Hono RPC & TanStack Query](#73-data-fetching-via-hono-rpc--tanstack-query)
  - [7.4 Server Component Guardrails](#74-server-component-guardrails)
  - [7.5 Internationalization (i18n)](#75-internationalization-i18n)
- [8. Testing Standards](#8-testing-standards)
  - [8.1 Unit Testing (Vitest)](#81-unit-testing-vitest)
  - [8.2 Integration & E2E Testing (Playwright)](#82-integration--e2e-testing-playwright)
  - [8.3 API Mocking (MSW)](#83-api-mocking-msw)
- [9. Tooling & Quality Standards](#9-tooling--quality-standards)
  - [9.1 Linting and Formatting](#91-linting-and-formatting)
  - [9.2 Type Checking](#92-type-checking)
- [10. Versioning](#10-versioning)

---

## 1. Branch Naming Convention

New branches must follow the structure:
`{type}/{description-in-kebab-case}`

Allowed types: `feat`, `fix`, `chore`, `refactor`, `docs`, `test`, `perf`.

- **Valid:** `feat/exchange-order-routing`, `fix/cursor-drift-detection`
- **Invalid:** `feature/newOrder`, `fix_order_12`

---

## 2. Commits

### 2.1 Atomic Commits

- Commits must be atomic. Keep changes scoped to a single logical responsibility.
- Never commit code that breaks builds, type checks, or tests across any workspace package.

### 2.2 Commit Messages

All commit messages must follow the Conventional Commits specification:

```text
<type>[optional scope]: <description>

[optional body]
[optional footer(s)]

```

- **Type:** `feat`, `fix`, `chore`, `refactor`, `perf`, `test`, `docs`.
- **Scope:** Workspace or domain (e.g., `web`, `api`, `deps`, `orders`, `ui`).
- **Description:** Imperative, present tense, lowercase, no trailing period.
- **Body:** Line-wrapped at 72 characters. Focus on context and motivation.

---

## 3. Pull Requests

### 3.1 Title Convention

Pull Request titles must match the Conventional Commit format:
`<type>[optional scope]: <description>`

- **Example:** `feat(api): add hmac signing for exchange order gateway`

### 3.2 Work in Progress

Draft PRs must be used while code is actively being developed. Mark the PR as ready for review only after all local tests and type checks pass.

### 3.3 Code Reviews and Merging

- Use `git commit --fixup` during review iterations.
- Squash fixups before merging into `main`.
- A PR can only be merged when all discussions are resolved and CI pipelines pass.

---

## 4. Code Standards & Best Practices

### 4.1 Types vs Interfaces

- Use `type` for unions, primitives, intersections, and React component props:

```typescript
type ButtonProps = {
  label: string;
  variant: "primary" | "secondary";
};

```

- Use `interface` strictly when defining extensible object contracts that require declaration merging.

### 4.2 Event Handler Naming

- **Props / Definitions:** Prefix with `on` (e.g., `onOrderSubmit`, `onWalletConnect`).
- **Implementations / Handlers:** Prefix with `handle` (e.g., `handleOrderSubmit`, `handleWalletConnect`).

### 4.3 Pagination Standards

#### 1. Offset Pagination

Used for static administrative tables and catalogs where direct page jumping is required.

- **Request Query Parameters:**
- `page`: 1-based index (`number`). Default: `1`.
- `pageSize`: Items per page (`number`). Default: `20`, Max: `100`.

- **Response Envelope:**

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

#### 2. Cursor Pagination

Mandatory for high-frequency or real-time event feeds (blocks, orders, transactions).

- **Request Query Parameters:**
- `cursor`: Opaque identifier or timestamp pointer (`string | null`).
- `limit`: Items per batch (`number`). Default: `20`, Max: `100`.
- `direction`: `"forward" | "backward"`. Default: `"forward"`.

- **Response Envelope:**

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

- **Files & Directories:** `kebab-case` (e.g., `exchange-client.ts`, `order-table/`).
- **React Components:** `PascalCase` (e.g., `OrderTable`).
- **Functions & Variables:** `camelCase` (e.g., `signPayload`, `activeBalance`).
- **Constants & Environment Variables:** `SCREAMING_SNAKE_CASE` (e.g., `MAX_RETRY_LIMIT`).

### 4.5 Enums vs String Unions and Objects with `as const`

- Do not use TypeScript `enum`.
- Use string literal unions for discrete type variants:

```typescript
type OrderSide = "buy" | "sell";

```

- Use frozen objects (`as const`) when runtime mapping, iteration, or key reflection is needed:

```typescript
const ORDER_STATUS = {
  Pending: "pending",
  Filled: "filled",
  Cancelled: "cancelled",
} as const;

type OrderStatus = (typeof ORDER_STATUS)[keyof typeof ORDER_STATUS];

```

### 4.6 Named Exports vs Default Exports

- Always use named exports for components, functions, hooks, and schemas.
- Default exports are permitted only when strictly necessary.

### 4.7 Standard API Response Envelope

All non-paginated backend responses must adhere to a standard envelope structure:

```typescript
type ApiResponseSuccess<T> = {
  success: true;
  data: T;
};

type ApiResponseError = {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
};

type ApiResponse<T> = ApiResponseSuccess<T> | ApiResponseError;

```

### 4.8 Barrel Files

- Every non-route module exposes its public surface through an `index.ts` barrel, including modules with a single export.
- Consumers import from the barrel (`@/components/ui`, `@zk-sats/core`), never from the internal file path (`@/components/ui/button`). This keeps import paths stable when files are renamed, moved, or split.
- Package entry points (`packages/*/src/index.ts`, `@zk-sats/api`) follow the same rule.
- Keep the barrel authoritative: every public member is reachable through it, and it introduces no circular imports.
- Do not re-export a `"use client"` module through a barrel that server components import; import those client modules directly to avoid pulling client code across the Server/Client boundary.

---

## 5. Workspace Architecture & Boundaries

```text
.
├── apps/
│   ├── api/                # Hono HTTP backend (exchange proxy, signing, private RPC)
│   └── web/                # Next.js frontend (UI, dashboard, wallet connection)
└── packages/
    ├── tsconfig/           # Shared TypeScript base configurations
    └── biome-config/       # Shared linting and formatting configuration

```

### 5.1 Workspace Layout

- `apps/api`: Runs as an independent service. Manages private credentials, database interactions, and exchange signing.
- `apps/web`: Operates strictly as a presentation and rendering layer.
- UI component primitives reside directly inside `apps/web/src/components/ui`.

### 5.2 Workspace Imports

- Cross-app imports between `apps/web` and `apps/api` are restricted to TypeScript type definitions only (`import type { AppType } from "@zk-sats/api"`).
- Relative path traversal outside of an app boundary (`../../apps/*`) is strictly forbidden.

### 5.3 Component Placement Rules

- **`apps/web/src/components/ui`**: Base presentational primitives generated and managed via **shadcn/ui** using **Base UI**.
- **`apps/web/src/components`**: Shared application layouts, navigation shells, and app-wide providers (for example the theme provider).
- **`apps/web/src/app/**/_components`**: Feature-specific components strictly bound to a single domain entity.

### 5.4 Secret Isolation

- Exchange API keys, private passphrases, and backend database credentials must never exist or be imported within `apps/web`.
- `apps/web` must not declare environment variables for backend secrets.
- All external authenticated exchange calls must execute inside `apps/api`.

### 5.5 Environment Variable Validation

- Raw `process.env` access without schema parsing is prohibited.
- Each application must parse and validate environment variables at startup using Zod schemas.

```typescript
import { z } from "zod";

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(4000),
  EXCHANGE_API_KEY: z.string().min(1),
  EXCHANGE_API_SECRET: z.string().min(1),
});

export const env = envSchema.parse(process.env);

```

---

## 6. Backend Architecture (apps/api)

### 6.1 Framework & Runtime

The backend service is built with **Hono**, running on Node.js using web-standard `Fetch`, `Request`, and `Response` interfaces.

### 6.2 Input Validation with Zod

Every endpoint accepting query parameters, route parameters, or request bodies must validate payloads using `@hono/zod-validator`.

```typescript
import { z } from "zod";

export const createOrderSchema = z.object({
  symbol: z.enum(["BTC-USDT", "BTC-EUR"]),
  amount: z.number().positive(),
  side: z.enum(["buy", "sell"]),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

```

### 6.3 End-to-End Type Safety (RPC)

The root Hono application must chain route definitions and export its composite application type for client consumption:

```typescript
import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { createOrderSchema } from "./schemas/order";

export const app = new Hono()
  .basePath("/api/v1")
  .post("/orders", zValidator("json", createOrderSchema), async (c) => {
    const data = c.req.valid("json");
    return c.json({ success: true, data: { id: "ord_123", ...data } }, 201);
  });

export type AppType = typeof app;

```

### 6.4 Error Handling & HTTP Status Codes

- Return semantic HTTP status codes (`400` for bad inputs, `401` for unauthorized, `403` for forbidden, `404` for missing records, `429` for rate limits, `500` for internal failures).
- All error responses must conform to the `ApiResponseError` schema.

---

## 7. Frontend Architecture (apps/web)

### 7.1 Route Hierarchy & Domain Colocation

Folder structures inside `apps/web/src/app/` map directly to URLs. Colocate private components and domain helpers using folders prefixed with `_`.

```text
apps/web/src/
├── app/
│   ├── layout.tsx
│   ├── page.tsx
│   ├── loading.tsx
│   ├── error.tsx
│   │
│   ├── orders/
│   │   ├── page.tsx
│   │   ├── [orderId]/
│   │   │   ├── page.tsx
│   │   │   └── _components/
│   │   ├── _components/
│   │   └── _lib/
│   │
│   └── explorer/
│       ├── page.tsx
│       ├── [txid]/
│       │   └── page.tsx
│       └── _components/
│
├── components/
│   └── ui/
├── hooks/
└── lib/

```

### 7.2 UI System & Styling (shadcn/ui + Base UI + Tailwind)

The frontend uses **Tailwind CSS** with **shadcn/ui** components built on **Base UI** headless primitives.

- **Component Installation:** Add primitives using the shadcn CLI inside `apps/web`:

```bash
pnpm dlx shadcn@latest add <component-name>

```

- **Primitive Engine:** Driven by **Base UI** primitives with native CSS animations and clean React 19 support.
- **Design Preset:** Standardized on the **Nova** preset, utilizing **Lucide** icons and **Geist** typography.
- **Location:** All UI primitives live in `apps/web/src/components/ui`.
- **Zero Runtime Overhead:** Do not introduce runtime CSS-in-JS solutions (such as Emotion or styled-components).
- **Class Merging:** Merge conditional classes strictly using the `cn()` utility function exported from the `@/lib/utils` alias. The alias re-exports the `cn` package, the drop-in replacement for `clsx` + `tailwind-merge`:

```typescript
export { cn } from "cn";

```

- **Separation of Concerns:** Components inside `components/ui/` remain pure presentational elements. Business logic, data fetching, or route states must live outside this directory.

### 7.3 Data Fetching via Hono RPC & TanStack Query

Network calls use Hono's RPC client (`hc`) integrated with **TanStack Query** for client-side caching, polling, and mutation tracking.

To prevent repetitive status checking and error parsing in every `queryFn`, all RPC calls must be wrapped in a shared utility that evaluates the HTTP status, parses the standard `ApiResponse` envelope, and throws a typed error on failure.

#### 7.3.1 Shared Client and Error Wrapper (`apps/web/src/lib/api-client.ts`)

```typescript
import { hc } from "hono/client";
import type { AppType } from "@zk-sats/api";
import { env } from "./env";

export const apiClient = hc<AppType>(env.NEXT_PUBLIC_API_URL);

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export async function unwrapApi<T>(
  request: Promise<{ ok: boolean; status: number; json: () => Promise<any> }>
): Promise<T> {
  const res = await request;
  const payload = await res.json();

  if (!res.ok || !payload.success) {
    throw new ApiError(
      res.status,
      payload.error?.code || "UNKNOWN_ERROR",
      payload.error?.message || "An unexpected API error occurred"
    );
  }

  return payload.data;
}

```

#### 7.3.2 Component Consumption

```typescript
import { useQuery } from "@tanstack/react-query";
import { apiClient, unwrapApi } from "@/lib/api-client";

export function useOrders() {
  return useQuery({
    queryKey: ["orders"],
    queryFn: () => unwrapApi(apiClient.api.v1.orders.$get()),
  });
}

```

### 7.4 Server Component Guardrails

- Any server-side utility or data fetcher in `apps/web` must declare `import "server-only";` at the top of the file.
- Server Actions must not perform direct exchange trading or secret management; all operations must route through `apps/api`.

### 7.5 Internationalization (i18n)

All user-facing text in `apps/web` must be internationalized using **`next-intl`**. Hardcoded strings inside React components are strictly prohibited to ensure seamless support for English (`en`) and Portuguese (`pt`).

#### 7.5.1 Dictionary Placement (`apps/web/messages/en.json`)

```json
{
  "Orders": {
    "title": "Order History",
    "fetchError": "Failed to load your recent transactions."
  }
}

```

#### 7.5.2 Component Consumption

Use `getTranslations` for Server Components and `useTranslations` for Client Components.

```typescript
import { getTranslations } from "next-intl/server";

export async function OrdersHeader() {
  const t = await getTranslations("Orders");

  return (
    <header>
      <h1>{t("title")}</h1>
    </header>
  );
}

```

---

## 8. Testing Standards

### 8.1 Unit Testing (Vitest)

- **Scope:** Business logic, Zod schemas, Hono route handlers, utility functions and shared UI components.
- **Placement:** Put test files next to their implementation files using the `.test.ts` or `.spec.ts` suffix.
- **Execution:** Run via `pnpm test:unit` configured to execute Vitest across workspaces.

### 8.2 Integration & E2E Testing (Playwright)

- **Scope:** Critical user flows (e.g., wallet connections, data table interactions, simulated API failures).
- **Placement:** All E2E test files must remain completely isolated from unit tests, placed inside the `apps/web/playwright/` directory.
- **Execution:** Run via `pnpm test:integration`.

### 8.3 API Mocking (MSW)

Network mocking for tests and isolated local development must be handled by **Mock Service Worker (MSW)**. We intercept HTTP requests at the network level rather than polluting React components or TanStack Query hooks with fake data logic.

#### 8.3.1 Handler Definitions (`apps/web/src/mocks/handlers.ts`)**

All mock responses must strictly adhere to the `ApiResponse` envelope defined in the architectural standards.

```typescript
import { http, HttpResponse } from "msw";

export const handlers = [
  http.get("*/api/v1/orders", () => {
    return HttpResponse.json({
      success: true,
      data: [
        {
          id: "ord_mock_1",
          symbol: "BTC-USDT",
          amount: 0.5,
          side: "buy",
        },
      ],
    });
  }),
];

```

### 8.3.2 Mocking Rules

- **Integration Tests (Playwright):** Use MSW inside the Playwright test setup to simulate exchange failures, rate limits, and successful trades without hitting the real `apps/api` service.
- **No Inline Component Mocks:** Never write conditional logic like `if (process.env.MOCK) return FAKE_DATA;` inside UI components or API clients. Rely purely on MSW's network interception.

---

## 9. Tooling & Quality Standards

### 9.1 Linting and Formatting

The repository uses **Biome** for formatting and static analysis:

```bash
pnpm biome check --write .

```

### 9.2 Type Checking

Ensure zero TypeScript errors across all workspace packages:

```bash
pnpm turbo run typecheck

```

---

## 10. Versioning

This project strictly adheres to [Semantic Versioning (SemVer)](https://semver.org/): `MAJOR.MINOR.PATCH`.

- **MAJOR:** Breaking changes across public API boundaries or workspace contracts.
- **MINOR:** Backwards-compatible features and non-breaking route extensions.
- **PATCH:** Backwards-compatible bug fixes and security patches.
