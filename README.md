# Przepisy Marysi

A private, single-user digital cookbook in Polish. It collects family recipes, digitizes
handwritten recipe notebooks and makes recipes comfortable to use while cooking.

It runs on Vercel (web app) and Railway (API, PostgreSQL, private bucket), and is not deployed yet:
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

The project is built in phases. [docs/PROGRESS.md](docs/PROGRESS.md) shows what exists today.

## Requirements

- Node.js 24 (see `.nvmrc`)
- pnpm 12 (`npm install -g pnpm@12`)
- PostgreSQL and S3-compatible storage, either your own or those in `docker-compose.yml`

## Setup

```bash
pnpm install
cp .env.example .env                        # backend and database settings
cp apps/web/.env.example apps/web/.env.local # address of the API
docker compose up -d --wait                  # starts a local PostgreSQL and photo storage
pnpm db:deploy                               # creates the tables and categories
pnpm dev
```

The web app runs at http://localhost:3000 and the API at http://localhost:4000. The API's
state is at http://localhost:4000/health.

The cookbook opens only on authorized devices. While `pnpm dev` runs, ask for access in the browser and
open the link that the API writes into its log. Or create a setup link and open it in your browser:

```bash
pnpm devices link --name "My computer"
```

To see the cookbook filled, add invented recipes to your local database with `pnpm fixtures add`.
`pnpm fixtures remove` takes them out again.

While `pnpm dev` runs, http://localhost:3000/design-system shows every component of the
interface. A production build does not contain this page.

## Commands

| Command                     | What it does                                                                       |
| --------------------------- | ---------------------------------------------------------------------------------- |
| `pnpm dev`                  | Starts the web app and the API, and reloads on changes                             |
| `pnpm build`                | Builds both for production                                                         |
| `pnpm start:api`            | Runs the built API on a computer. Production starts `node apps/api/dist/server.js` |
| `pnpm start:web`            | Runs the built web app                                                             |
| `pnpm lint`                 | ESLint, including accessibility rules (`lint:fix` repairs)                         |
| `pnpm format`               | Formats all files (`format:check` only checks)                                     |
| `pnpm typecheck`            | TypeScript                                                                         |
| `pnpm test`                 | Unit tests                                                                         |
| `pnpm test:integration`     | Tests with PostgreSQL and storage, in temporary databases and a temporary bucket   |
| `pnpm test:e2e`             | Builds, then runs Playwright against a real PostgreSQL and storage                 |
| `pnpm check`                | Formatting, lint, types, unit tests and build                                      |
| `pnpm devices`              | Authorizes, lists and revokes devices                                              |
| `pnpm fixtures`             | Adds or removes example recipes, only in a local development database              |
| `pnpm evaluate:recognition` | Reads test recipes with the real OpenAI API and compares. Costs money              |
| `pnpm evaluate:dish-images` | Makes photographs of invented dishes with the real OpenAI API. Costs money         |
| `pnpm db:migrate`           | Creates and applies a migration during development                                 |
| `pnpm db:deploy`            | Applies existing migrations, for production                                        |
| `pnpm db:generate`          | Regenerates the Prisma client (runs on install)                                    |

Before the first `pnpm test:e2e`, install its browser:
`pnpm --filter @przepisy/web exec playwright install chromium`. Stop `pnpm dev` before the tests:
they start their own servers, on ports 3000, 3001, 4000 and 4010.

## Documentation

- [AGENTS.md](AGENTS.md): permanent development rules
- [docs/PRODUCT.md](docs/PRODUCT.md): product vision, planned and excluded functionality
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): structure, conventions, deployment
- [docs/DATABASE.md](docs/DATABASE.md): tables, data rules, migrations
- [docs/AUTHORIZATION.md](docs/AUTHORIZATION.md): device access and how to manage it
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): putting it on Vercel and Railway, step by step
- [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md): every environment variable
- [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md): what to do when something does not work
- [docs/PRODUCTION_READINESS.md](docs/PRODUCTION_READINESS.md): what was checked before the first deployment, and what was not
- [docs/BACKUP.md](docs/BACKUP.md): trash, backups, restoration and backups of the servers
- [docs/RECOGNITION.md](docs/RECOGNITION.md): reading recipes with AI, jobs, evaluation
- [docs/DISH_IMAGES.md](docs/DISH_IMAGES.md): photographs of dishes made by AI
- [docs/OFFLINE.md](docs/OFFLINE.md): offline access
- [docs/DESIGN.md](docs/DESIGN.md): visual identity, tokens, components, accessibility
- [docs/PROGRESS.md](docs/PROGRESS.md): status and phases
- [docs/DECISIONS.md](docs/DECISIONS.md): decisions and their reasons
