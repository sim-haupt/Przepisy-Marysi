# Decisions

Important architectural decisions, newest last. Add an entry when a choice would be hard to
reverse or would surprise the next reader. When a decision changes, add a new entry and mark
the old one as replaced.

## 001: Contracts in `packages/shared` instead of tRPC or generated clients

2026-12-28. The brief asks for a REST API. Endpoints are described with Zod in
`packages/shared` and used by both sides. This gives checked types from end to end without a
code generation step or another framework.

## 002: Packages export TypeScript source

2026-12-28. `shared` and `database` have no build step. The apps compile them. Changes show
up at once in development, and there is no build order to maintain. The cost is that the API
must be bundled for production, which tsup does.

## 003: Prisma 7 instead of Prisma 8

2026-12-28. Prisma 8 became the latest stable release only recently and replaces the client,
schema syntax and migration commands. `@prisma/client` has no version 8. Some features are
still missing, such as filtering inside JSON. Prisma 7 is still maintained, and Prisma
announced 12 months of bug and security fixes for it. Reliability is worth more here than
the newest version. Revisit this before Prisma 7 loses support, late in 2027.

## 004: Versions held back for compatibility

2026-12-28. Everything else is at its latest stable release, except:

| Package    | Version | Reason                                                      |
| ---------- | ------- | ----------------------------------------------------------- |
| Node.js    | 24 LTS  | The Prisma 7.10 installer reports Node.js 26 as unsupported |
| TypeScript | 6.0     | `typescript-eslint` 8 supports versions below 6.1           |

A few packages are a patch release behind, because pnpm waits before it accepts brand-new
releases. That protects against compromised packages.

## 005: ESLint without `eslint-config-next`

2026-12-28. ESLint 9 is no longer maintained, and `eslint-config-next` depends on plugins
that do not support ESLint 10. The configuration uses the Next.js plugin directly, together
with the React Hooks plugin and `eslint-plugin-jsx-a11y-x`, a fork of the accessibility rules
that supports ESLint 10.

## 006: The API starts without a database

2026-12-28. A database outage should not put the API in a restart loop. It starts, reports
503 at `/health`, and works again when the database returns.

## 007: The browser calls the API directly

2026-12-28. There is no proxy in Next.js. Photographs will be large, and a direct connection
avoids the limits of a second server. CORS allows only the addresses in `WEB_ORIGIN`.

Open question for the device authorization phase: if it uses cookies, the web app and the API
need addresses under one domain, because browsers block cookies from other sites.

## 008: Storage, OpenAI and IndexedDB code waits for its phase

2026-12-28. Phase 1 documents these integrations but installs no packages for them. Code that
nothing uses cannot be verified. The planned library for IndexedDB is `idb`.
