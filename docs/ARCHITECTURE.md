# Architecture

## Overview

```
Browser ── HTTPS ──► apps/web   Next.js, on Vercel
   │
   └────── REST ───► apps/api   Fastify, on Railway
                        ├──► PostgreSQL on Railway     (packages/database)
                        ├──► private S3 storage        (planned)
                        └──► OpenAI API                (planned)
```

The browser calls the API directly. Only the API holds credentials and reaches the
database, storage and OpenAI.

## Repository

| Path                | Responsibility                                           | May import           |
| ------------------- | -------------------------------------------------------- | -------------------- |
| `apps/web`          | User interface in Polish. No secrets, no database        | `shared`             |
| `apps/api`          | REST API, business rules, integrations                   | `shared`, `database` |
| `packages/shared`   | Zod schemas, endpoint contracts, error codes, `parseEnv` | nothing              |
| `packages/database` | Prisma schema, migrations, database access functions     | `shared`             |
| `docs`              | Product and technical documentation                      |                      |

The packages export TypeScript source and have no build step of their own. Next.js compiles
`shared` into the web app, and tsup compiles both packages into the API bundle.
`tsconfig.base.json` holds the compiler settings for all four.

## How things work

### Type-safe communication

An endpoint is described once, in `packages/shared`:

```ts
export const healthEndpoint = defineEndpoint({
  method: "GET",
  path: "/health",
  response: healthResponseSchema,
});
```

- The API uses the schema to validate and serialize the response. Fields missing from the
  schema are dropped, so internal data cannot leak.
- The web app calls `api.request(healthEndpoint)`. The result is typed and validated again
  on arrival. TanStack Query handles caching, loading states and retries.

Contracts cover only `GET` without parameters so far. The first phase that needs request
bodies or path parameters extends `EndpointContract` and the client together.

### Validation

`useZodSchemas` (`apps/api/src/plugins/validation.ts`) lets any Fastify route declare Zod
schemas. An invalid request is answered with `VALIDATION_FAILED` and a list of the fields.

### Errors

Every failed API response has the same shape:

```json
{ "error": { "code": "NOT_FOUND", "message": "…", "requestId": "…", "issues": [] } }
```

- Routes throw `AppError` with a code. `plugins/error-handler.ts` is the only place that
  turns failures into responses. Unexpected errors are logged in full and answered with a
  neutral `INTERNAL_ERROR`.
- `message` is English text for developers. The user never sees it.
- The web client turns every failure into an `ApiError`, including lost connections.
  `errorMessage()` translates its code into Polish. A code without a Polish message does
  not compile.
- `error.tsx`, `global-error.tsx` and `not-found.tsx` cover failures in the page itself.

### Logging

The API writes JSON lines with Pino, and readable text in development. Each request gets an
id, which is also sent as the `x-request-id` header and in error bodies. Authorization
headers and cookies are redacted. `console` is a lint error.

### Environment variables

| File                  | Read by                         | Contains secrets |
| --------------------- | ------------------------------- | ---------------- |
| `.env`                | `apps/api`, `packages/database` | yes              |
| `apps/web/.env.local` | `apps/web`                      | never            |

Both apps validate their variables with `parseEnv`. The API refuses to start and the web
build stops when one is missing or wrong. The message names the variable but not its value.
`.env.example` and `apps/web/.env.example` describe every variable.

### Database

`createDatabase` returns the Prisma client with a small connection pool. It connects on the
first query, so the API starts without a database and recovers when the database returns.
[DATABASE.md](DATABASE.md) describes the tables, their rules and the access functions.

### Health

`GET /health` runs a query. It answers 200 when the database responds, and 503 with
`DATABASE_UNAVAILABLE` when it does not.

## Tests

| Kind        | Tool       | Location                                               | Needs PostgreSQL |
| ----------- | ---------- | ------------------------------------------------------ | ---------------- |
| Unit        | Vitest     | `test/` in each package, beside the code in `apps/web` | no               |
| Integration | Vitest     | `packages/database/test/integration`                   | yes              |
| End to end  | Playwright | `apps/web/e2e`                                         | yes              |

End-to-end tests run against the production builds at desktop and phone size in Chromium.
They include an automated accessibility check with axe.

## Deployment

Nothing is deployed yet. These settings are the plan and have not been tried on the real
services.

**Railway, API service** (root directory: the repository root)

| Setting            | Value                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Build command      | `pnpm build:api`                                                                                                   |
| Pre-deploy command | `pnpm db:deploy`                                                                                                   |
| Start command      | `pnpm start:api`                                                                                                   |
| Health check path  | `/health`                                                                                                          |
| Variables          | `NODE_ENV=production`, `DATABASE_URL` (reference to the PostgreSQL service), `WEB_ORIGIN` (address of the web app) |

**Vercel, web app** (root directory: `apps/web`)

| Setting   | Value                                                                                                                                 |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Framework | Next.js, with default commands                                                                                                        |
| Variables | `NEXT_PUBLIC_API_URL` (address of the API), `ENABLE_EXPERIMENTAL_COREPACK=1` so that Vercel uses the pnpm version from `package.json` |

Changing `NEXT_PUBLIC_API_URL` requires a new build.

Until private device authorization exists, anyone who knows the API address can call it. Do
not put real recipes in a deployed version before that phase.
