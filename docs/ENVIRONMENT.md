# Environment variables

Two programs read variables. `apps/api` has all secrets. `apps/web` has none.

- **Locally**: `.env` in the repository root for the API, `apps/web/.env.local` for the web app. Copy them from
  `.env.example` and `apps/web/.env.example`. Git ignores the copies.
- **In production**: the settings of the API service in Railway, and of the project in Vercel. No file.

The API checks its variables when it starts. If one is missing or invalid, it names the variable, never its value,
and does not start.

## API (Railway)

| Variable                  | Required | Default                                   | In production                                                                                                            |
| ------------------------- | -------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `NODE_ENV`                | yes      | `production`                              | `production`. Turns on the secure cookie and demands `https://`                                                          |
| `DATABASE_URL`            | yes      |                                           | Reference to the PostgreSQL service: `${{Postgres.DATABASE_URL}}`. **Secret**                                            |
| `WEB_ORIGIN`              | yes      |                                           | Address of the web app, such as `https://cookbook.example`, without a slash at the end. Several are separated by commas  |
| `ADMIN_EMAIL`             | no       |                                           | Gets the requests for access. Without a verified domain, it must be the address of the Resend account                    |
| `RESEND_API_KEY`          | no       |                                           | Key of resend.com for sending these emails. **Secret**. Without both, only setup links give access                       |
| `EMAIL_FROM`              | no       | `Przepisy Marysi <onboarding@resend.dev>` | Another sender needs a domain that is verified in Resend                                                                 |
| `S3_ENDPOINT`             | yes      |                                           | `ENDPOINT` of the bucket, with `https://`                                                                                |
| `S3_REGION`               | no       | `auto`                                    | `REGION` of the bucket                                                                                                   |
| `S3_BUCKET`               | yes      |                                           | `BUCKET` of the bucket. Not `RAILWAY_BUCKET_NAME`, which is another name                                                 |
| `S3_ACCESS_KEY_ID`        | yes      |                                           | `ACCESS_KEY_ID` of the bucket. **Secret**                                                                                |
| `S3_SECRET_ACCESS_KEY`    | yes      |                                           | `SECRET_ACCESS_KEY` of the bucket. **Secret**                                                                            |
| `S3_FORCE_PATH_STYLE`     | no       | `false`                                   | `false` for Railway, unless the Credentials tab of the bucket says "path style"                                          |
| `OPENAI_API_KEY`          | no       |                                           | Key of an OpenAI project. **Secret**. Without it, everything works except reading recipes and making images              |
| `OPENAI_MODEL`            | no       | `gpt-6.2-sol`                             | Reads recipes. Compare with `pnpm evaluate:recognition --model <name>` before changing it                                |
| `OPENAI_REASONING_EFFORT` | no       | `low`                                     | `none`, `low`, `medium`, `high`, `xhigh` or `max`                                                                        |
| `OPENAI_IMAGE_MODEL`      | no       | `gpt-image-2.6-sunburst`                  | Makes photographs of dishes                                                                                              |
| `OPENAI_IMAGE_QUALITY`    | no       | `medium`                                  | `auto`, `low`, `medium`, `high`, `xhigh` or `max`                                                                        |
| `MAX_PHOTO_MEGABYTES`     | no       | `30`                                      | Largest photograph                                                                                                       |
| `MAX_PHOTO_MEGAPIXELS`    | no       | `64`                                      | Needs up to 4 bytes of memory for each pixel                                                                             |
| `MAX_BACKUP_GIGABYTES`    | no       | `10`                                      | Largest backup to restore. It lies on the disk of the API meanwhile. On a small plan, set it below the size of that disk |
| `LOG_LEVEL`               | no       | `info`                                    | `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`                                                           |
| `HOST`, `PORT`            | no       | `0.0.0.0`, `4000`                         | Leave them out. Railway sets `PORT`                                                                                      |

Railway itself reads `RAILWAY_DEPLOYMENT_DRAINING_SECONDS`. Set it to `30`, see [DEPLOYMENT.md](DEPLOYMENT.md#2-the-api).

`OPENAI_BASE_URL`, `RESEND_BASE_URL` and `PUSH_TEST_ORIGIN` lead to stand-ins in tests. The API refuses to start with them in production.

## Web app (Vercel)

| Variable                       | Required | Value                                                                              |
| ------------------------------ | -------- | ---------------------------------------------------------------------------------- |
| `API_URL`                      | yes      | Address of the API, such as `https://….up.railway.app`, without a slash at the end |
| `ENABLE_EXPERIMENTAL_COREPACK` | yes      | `1`, so that Vercel uses the version of pnpm in `package.json`                     |

`API_URL` is read while building, so a change needs a new deployment. It stays on the server. **Never add a
variable that begins with `NEXT_PUBLIC_`**: it would become part of the public page.

## Only for tests

| Variable                                                                 | Used by                                                                           |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| `TEST_DATABASE_URL`                                                      | `pnpm test:integration`. Creates and deletes databases. Never a production server |
| `TEST_S3_ENDPOINT`, `TEST_S3_ACCESS_KEY_ID`, `TEST_S3_SECRET_ACCESS_KEY` | The same, for storage                                                             |
| `PLAYWRIGHT_CHROMIUM_PATH`                                               | `pnpm test:e2e`, when Chromium is installed elsewhere                             |

## Changing a secret

| Secret           | How                                                                                                                                          |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| OpenAI key       | Create a new key, set it in Railway, wait for the deployment, delete the old key                                                             |
| Resend key       | The same way, at resend.com                                                                                                                  |
| Keys of a bucket | "Regenerate" in the Credentials tab of the bucket. The old secret stops at once, so photographs are missing until the API has started again  |
| Database         | Change the password of the PostgreSQL service in Railway, then deploy the API again                                                          |
| Devices          | `pnpm devices revoke <id>` or `revoke-all`, see [AUTHORIZATION.md](AUTHORIZATION.md). There is no signing key: each device has its own token |
