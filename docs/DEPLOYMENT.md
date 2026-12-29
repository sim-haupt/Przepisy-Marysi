# Deployment

```
Browser ──► Vercel (apps/web) ── /api/* ──► Railway (apps/api) ──► PostgreSQL, private bucket, OpenAI
```

**Nothing is deployed yet, and these steps have not been tried on the real services.** They follow the
documentation of Railway and Vercel as of December 2026. The builds, the migrations and the start were tried
on Linux. [ENVIRONMENT.md](ENVIRONMENT.md) explains every variable.

Accounts needed: Railway (a paid plan, for memory and disk), Vercel, and OpenAI with credit. A domain is
recommended, because the address of the web app cannot change later without authorizing every device again and
losing what the devices keep.

## 1. PostgreSQL and the bucket

1. Create a Railway project. Choose a region in Europe for everything in it.
2. **Create → Database → PostgreSQL.** Version 16 or newer. In its settings, turn on daily, weekly and monthly
   backups of the volume.
3. **Create → Bucket.** Its region cannot be changed later. Railway buckets are always private. Do not add
   lifecycle rules, because they would delete photographs.

## 2. The API

**Create → GitHub Repo**, and choose this repository. If Railway suggests one service for each package, keep
only one for the API. In its settings:

| Setting            | Value                                                                 |
| ------------------ | --------------------------------------------------------------------- |
| Branch             | `main`                                                                |
| Root directory     | `/`, the root of the repository, because the API uses `packages/*`    |
| Build command      | `pnpm build:api`                                                      |
| Pre-deploy command | `pnpm db:deploy`                                                      |
| Start command      | `node apps/api/dist/server.js`                                        |
| Health check path  | `/health`                                                             |
| Watch paths        | `/apps/api/**`, `/packages/**`, `/package.json`, `/pnpm-*.yaml`       |
| Replicas           | 1. Rate limits and a backup that is being restored live in its memory |
| Memory             | At least 2 GB. A 48 megapixel HEIC photograph needs about 1.1 GB      |
| Restart policy     | On failure                                                            |

- **Do not start it with `pnpm start:api`.** pnpm does not pass on the signal with which Railway ends the old
  version, so open requests would be cut off and running jobs would wait for four minutes.
- There is no `railway.json`. Railway ends its support for that file on 1 January 2027, and its successor could
  not be tried without an account.

Variables, where `Postgres` and `Bucket` are the names of the two services:

```sh
NODE_ENV=production
DATABASE_URL=${{Postgres.DATABASE_URL}}
WEB_ORIGIN=https://cookbook.example
S3_ENDPOINT=${{Bucket.ENDPOINT}}
S3_REGION=${{Bucket.REGION}}
S3_BUCKET=${{Bucket.BUCKET}}
S3_ACCESS_KEY_ID=${{Bucket.ACCESS_KEY_ID}}
S3_SECRET_ACCESS_KEY=${{Bucket.SECRET_ACCESS_KEY}}
OPENAI_API_KEY=          # see step 4
ADMIN_EMAIL=             # see step 5
RESEND_API_KEY=          # see step 5
RAILWAY_DEPLOYMENT_DRAINING_SECONDS=30
```

`WEB_ORIGIN` is the address that the web app will have in step 3. Deploy, then create a public domain under
**Settings → Networking**, and check:

```sh
curl https://<api>.up.railway.app/health    # {"status":"ok","database":"up",…}
curl https://<api>.up.railway.app/recipes   # 401 DEVICE_NOT_AUTHORIZED
```

## 3. The web app

**Add New → Project** in Vercel, and choose the repository.

| Setting         | Value                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------ |
| Root directory  | `apps/web`, with "Include source files outside of the Root Directory" turned on                  |
| Framework       | Next.js, with the default commands                                                               |
| Node.js version | 24.x                                                                                             |
| Variables       | `API_URL=https://<api>.up.railway.app` and `ENABLE_EXPERIMENTAL_COREPACK=1`, for Production only |

`apps/web/vercel.json` already keeps the CDN of Vercel from storing answers of the API.

**Domain.** Add it under **Settings → Domains** and create the DNS record that Vercel shows. Then make sure that
`WEB_ORIGIN` of the API is exactly this address. Choose one address, and let others redirect to it: each
address has its own access and its own offline copy.

**Previews.** Without `API_URL`, builds of other branches fail, and that is intended. A preview must never use
the database with real recipes.

## 4. OpenAI

1. Create a project of its own, with a **monthly spending limit**. The API itself limits only requests for each
   minute.
2. Create a key in it and set `OPENAI_API_KEY` in Railway. Never in Vercel or in the repository.
3. Try the recognition once on a computer. The recognition costs less than a dollar and passed on 2026-12-29:

```sh
pnpm evaluate:recognition    # reads invented pages and compares, see RECOGNITION.md
pnpm evaluate:dish-images    # makes a few photographs, see DISH_IMAGES.md
```

## 5. Access for devices

1. Create a free account at [resend.com](https://resend.com) **with the email address that shall get the requests**.
   Without a domain of your own, Resend delivers only to this address.
2. Under **API Keys**, create a key with the permission "Sending access".
3. In Railway, set `ADMIN_EMAIL` to that address and `RESEND_API_KEY` to the key, and deploy.
4. Open the cookbook **in the browser that will be used every day**, not inside a messenger, enter a name and press
   "Poproś o dostęp". Open the link in the email and press "Zezwól na dostęp". If no email comes, look into the spam
   folder and into the log of the API.

**Without email**, a setup link does the same. Install the [command line tool of Railway](https://docs.railway.com/cli), then open a shell in the running API:

```sh
railway login
railway link                              # choose the project and the service of the API
railway ssh
pnpm devices link --name "Telefon mamy"   # in that shell
```

It prints a link that works once, within an hour. Open it on the device and press "Otwórz książkę". [AUTHORIZATION.md](AUTHORIZATION.md) describes lost devices and
home screen icons. Never put this command into a deployment, because its output would be stored in a log.

## 6. Backups

**Do this before the first real recipe.** Railway does not back up buckets, so the nightly service in
[BACKUP.md](BACKUP.md#backups-of-the-servers) is what protects the original photographs. Practise a restoration once.

## 7. Checks after the first deployment

These could not be checked before:

- [ ] `https://<web>/api/health` answers, and an unauthorized browser can only ask for access
- [ ] A request from the real phone arrives as an email, and the link in it opens the book there. The next day, the book still opens
- [ ] A photograph taken with the camera and one from the gallery (HEIC) arrive, also over mobile data
- [ ] A photographed recipe is read, and the result is good enough
- [ ] The response of `/api/recipes` has `cache-control: no-store` and never `x-vercel-cache: HIT`
- [ ] The book opens in flight mode
- [ ] "Więcej → Kopia zapasowa" downloads a file that opens
- [ ] A new deployment of the API logs `shutting down`. A crash or "exited with code 143" means a wrong start command
- [ ] Many wrong setup links from one address give 429, and another address still works

## What runs by itself

Nothing needs a separate service or cron, except the nightly backup. The API does this in its own process:

| Work                                                 | When                                | After a restart                                   |
| ---------------------------------------------------- | ----------------------------------- | ------------------------------------------------- |
| Reading recipes, making images                       | At once, from a queue in PostgreSQL | Goes on. After a crash, within about four minutes |
| Emptying the trash after 30 days, unused photographs | At the start, then every hour       | Makes up for what was missed                      |
| Files of an unfinished restoration                   | After 24 hours                      | Deleted                                           |

So turn **off** Railway's "Serverless" (sleeping) option for the API: a sleeping process does no work.

## Updates and going back

- A push to `main` deploys both. Railway applies migrations before the new API starts. If a migration fails, the old
  version stays.
- Vercel and Railway finish at different times, so for some minutes a new web app can talk to an old API. A change
  that breaks this needs two deployments: first the API that understands both, then the web app.
- **Going back**: "Redeploy" an earlier deployment in Railway, "Instant Rollback" in Vercel. The database stays as it is,
  because migrations have no way back. So a migration must never remove something that the version before still uses.
- Never run `pnpm db:migrate`, `prisma migrate reset`, `pnpm fixtures` or tests against the production database.

## Sources

[Railway: deployment teardown](https://docs.railway.com/deployments/deployment-teardown),
[SIGTERM](https://docs.railway.com/deployments/troubleshooting/nodejs-sigterm-handling),
[buckets](https://docs.railway.com/storage-buckets),
[network limits](https://docs.railway.com/networking/public-networking/specs-and-limits),
[configuration in code](https://docs.railway.com/config-as-code/reference).
[Vercel: monorepos](https://vercel.com/docs/monorepos/monorepo-faq), [rewrites](https://vercel.com/docs/routing/rewrites),
[limits](https://vercel.com/docs/limits)
