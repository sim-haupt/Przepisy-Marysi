# Troubleshooting

Start with three questions:

```sh
curl https://<web>/api/health               # does the way through Vercel work?
curl https://<api>.up.railway.app/health    # does the API work, and does it reach the database?
railway logs                                # what does the API say?
```

Every error of the API has a `requestId`, also in the header `x-request-id`. Search for it in the logs. The logs
contain no recipes, searches, tokens or cookies.

## What the user sees

| On the screen                                               | Meaning                                                                                                  | What to do                                                                                             |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| "To urządzenie nie ma dostępu do książki kucharskiej."      | No session: data of the browser deleted, device revoked, another browser, or a year without use          | [Ask for access](AUTHORIZATION.md#asking-for-access) again. Recipes that were not sent yet are lost    |
| "Nie można jeszcze stąd poprosić o dostęp."                 | `ADMIN_EMAIL` or `RESEND_API_KEY` is missing                                                             | Set both in Railway, see [DEPLOYMENT.md](DEPLOYMENT.md#5-access-for-devices)                           |
| "Nie udało się wysłać prośby."                              | Resend refused the email or did not answer. The log of the API has the reason                            | A 403 about "your own email address" means that `ADMIN_EMAIL` is not the address of the Resend account |
| "Ten link już nie działa."                                  | Setup link: used or older than an hour. Link from an email: older than a week or replaced by a newer one | Create a new link, or ask for access again                                                             |
| "Brak połączenia." or "Brak internetu."                     | The device is offline                                                                                    | Nothing. Saved recipes stay readable, and new ones wait on the device                                  |
| "Książka kucharska chwilowo nie odpowiada."                 | The API or the database is down                                                                          | See below                                                                                              |
| "Odczytywanie przepisów jest teraz niedostępne."            | No `OPENAI_API_KEY`, or OpenAI refuses it                                                                | Check the key, the credit and the spending limit of the OpenAI project                                 |
| "Za dużo prób naraz."                                       | A rate limit                                                                                             | Wait for a minute                                                                                      |
| "Na tym urządzeniu brakuje miejsca…"                        | The storage of the browser is full                                                                       | Delete videos or apps. The book still works with a connection                                          |
| "To urządzenie nie może zachować niedokończonego przepisu." | The browser stores nothing: full, or a private window                                                    | Save the recipe before leaving the page, and use a normal window                                       |
| "Ten przepis zmienił się w międzyczasie"                    | It was changed on another device                                                                         | Choose which version stays. Nothing was overwritten                                                    |
| The alarm of a timer did not ring                           | The screen was off, or another app was open                                                              | A browser cannot ring then. Turn on "Nie wygaszaj ekranu"                                              |
| Reading aloud finds no Polish voice                         | The device has none                                                                                      | Install a Polish voice in the settings of the device                                                   |

## The API does not start

| In the log                                | Cause                                                                                                                                                       |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Names of variables                        | They are missing or invalid, see [ENVIRONMENT.md](ENVIRONMENT.md). `WEB_ORIGIN` and `S3_ENDPOINT` need `https://`, `WEB_ORIGIN` no slash at the end         |
| `Cannot find module …/dist/server.js`     | The build command did not run, or the root directory is not the root of the repository                                                                      |
| The pre-deploy command fails with `P1001` | The database cannot be reached. Check the reference in `DATABASE_URL`                                                                                       |
| `P3009` or `P3018`                        | A migration failed. The old version is still running. **Never reset the database.** Make a dump, read the message, and repair with `prisma migrate resolve` |
| The process ends without a message        | Not enough memory. Give it 2 GB, or lower `MAX_PHOTO_MEGAPIXELS`                                                                                            |

## The build of the web app fails

- `API_URL must be the address of the API`: missing, with a path or a slash at the end, or without `https://`.
- Errors about the version of pnpm: set `ENABLE_EXPERIMENTAL_COREPACK=1`.
- `Cannot find module '@przepisy/shared'`: turn on "Include source files outside of the Root Directory".

## Single things do not work

**Everything can be read, but nothing saved (403 `FORBIDDEN`).** `WEB_ORIGIN` is not exactly the address in the
browser. Check `www`, and whether the user opened the `*.vercel.app` address.

**Photographs do not arrive or do not appear (503).** Compare the bucket variables with its Credentials tab, also
whether it demands "path style". After "Regenerate", deploy the API again.

**"Odczytuję przepis…" takes long.** It can take more than a minute. After a crash of the API, a job goes on within about four
minutes. Failures that may pass are tried five times, and a request ends after 15 minutes. The photographs stay in any case.

**Search finds nothing after a change of the search rules.** The rules exist in TypeScript and in SQL, see
[DATABASE.md](DATABASE.md). Both must be changed, and the index built again.

**A large backup is cut off.** Railway ends a request after 15 minutes. At 10 Mbit/s, that is about 1.1 GB. Use a faster
connection, or the nightly backup of the servers. A file that was cut off is noticed by the browser and refused when restoring.

**A photograph is missing.** "Więcej → Kopia zapasowa" counts the missing ones. Copy the file from the
[nightly backup](BACKUP.md#restoring-the-servers) into the bucket under the same name, or restore a backup of the user, which puts missing
files back.

**A device shows an old version.** Close the book in all tabs and open it again with a connection.

## Development

- Dozens of end-to-end tests fail at once: an old server is still running on port 3000, 3001, 4000 or 4010.
- `pnpm typecheck` complains about `.next/dev/types`: stop `next dev`, delete `apps/web/.next/dev`.
- `PrismaClient` is missing: run `pnpm db:generate`.
- The log says `Calling client.query() when the client is already executing a query`: a known warning of Prisma's adapter for
  PostgreSQL. It does no harm with the installed versions.
