# Device authorization

The cookbook has no password. A new phone or tablet asks for access once, the owner grants it with a
link in an email, and from then on the cookbook simply opens. Every other device sees only the page
that asks for access.

## Asking for access

1. The person enters a name and presses "Poproś o dostęp".
2. The owner (`ADMIN_EMAIL`) gets an email with the name and a link, opens it on any device, and presses
   "Zezwól na dostęp". Ignoring the email refuses the request.
3. The waiting page asks every 10 seconds and opens the cookbook by itself. It can also be closed and opened
   again later, in the same browser.

The emails are sent through [Resend](https://resend.com), because Railway
[blocks SMTP](https://docs.railway.com/networking/outbound-networking) on its smaller plans. Without a domain
of your own, Resend delivers
[only to the address of the Resend account](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain),
which is enough here: register it with `ADMIN_EMAIL`. With `pnpm dev` and no key, the link appears in the log
of the API instead.

How it works:

- The device gets its session token in the cookie as soon as it asks. The API accepts the token only after the
  request was granted, so no second secret has to reach the device.
- The link carries another random token, after `#` as in a setup link. The database stores hashes of both.
- **Whoever has the link can grant access**, so do not forward the email. It passes through Resend, which can
  keep a copy.
- A link works for 7 days. Asking again replaces the earlier request and its link. A link that was used does not
  let a revoked device in again.
- The name is only what somebody typed. When in doubt, ask the person before pressing the button.
- Strangers cannot fill the mailbox: at most 20 requests of the last 24 hours can wait, and 10 a minute for each
  network address. When 20 wait, nobody else can ask until the next day, and a setup link still works.

## Managing devices

`pnpm devices` works on the database in `DATABASE_URL` and creates links for the first
address in `WEB_ORIGIN`.

| Command                             | What it does                                    |
| ----------------------------------- | ----------------------------------------------- |
| `pnpm devices link --name "Tablet"` | Prints a setup link, the way in without email   |
| `pnpm devices list`                 | Lists all devices with their ids and state      |
| `pnpm devices revoke <id>`          | Ends the access of one device                   |
| `pnpm devices revoke-all`           | Ends all access, unused links and open requests |

To authorize a device without an email:

1. Create a link and send it to the device. It works once, within an hour.
2. Open it in the browser that will be used every day, and press "Otwórz książkę".

Things to know:

- Messaging apps often open links in a small browser of their own, which has its own
  cookies. The access would then belong to that app. Copy the link into the normal browser.
- A home screen icon can have separate cookies as well, depending on the device. If it asks
  for access, ask once more there or open the cookbook in the browser.
- Deleting the browser's data ends the access on that device. Ask for access again.
- Revoke a lost device at once.

**In production**, run the command in a shell of the Railway API service (`railway ssh`),
where all settings exist. Another way is a trusted computer with `NODE_ENV=production`,
`WEB_ORIGIN` and the public `DATABASE_URL` of the Railway database set for that one command.
Never run `pnpm devices link` as part of a deployment, because its output would become a log.

## One address for the web app and the API

```
Browser ── https://cookbook.example/api/… ──► Vercel ── https://api….railway.app/… ──► API
```

The browser knows only the address of the web app. A rewrite in `apps/web/next.config.ts`
passes `/api/*` on to the API. The session cookie therefore belongs to the site itself.

Alternatives and why they lost:

- **Direct calls to `*.railway.app`** need a third-party cookie. Safari blocks those.
- **A subdomain such as `api.cookbook.example`** needs a custom domain. Safari can also
  shorten cookies to 7 days when a subdomain is served from a different network than the
  page, and Vercel and Railway are different networks. She would lose access every week.

Consequences:

- The API is still reachable at its Railway address. That is safe, because the API checks
  every request itself and does not trust Vercel.
- **Vercel's CDN caches answers of the API if their headers allow it.** The API sends
  `no-store` by default, and `apps/web/vercel.json` turns this caching off. A route may allow
  the browser to cache with `private`, but never use `public` or `s-maxage`.
- Vercel ends a passed-on request when the API sends nothing for two minutes. Longer work,
  such as recognition, has to run as a job.

## Setup links

`https://cookbook.example/aktywacja#<token>`

- The token is 32 bytes from the cryptographic random generator. The database stores its
  SHA-256 hash, the device name and the expiry time.
- One SQL `UPDATE` checks that the token is unused and not expired, and marks it as used.
  When several devices try at the same moment, PostgreSQL lets one succeed.
- Unknown, used and expired tokens get the same answer.
- The page waits for a button. Programs that preview links cannot use one up by opening it.
- An authorized device that opens its old link goes straight to the recipes.

Why links do not leak:

| Place                 | Reason                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| Vercel and API logs   | Browsers never send the part after `#`. The token travels in a request body, which is not logged |
| Referrer              | Never contains the part after `#`. `Referrer-Policy: no-referrer` applies as well                |
| Analytics and history | The page removes the token from the address as soon as it loads. There is no analytics           |
| Error messages        | Validation errors name the field, not its value                                                  |

The link is still a secret until it is used: it passes through the messenger it is sent with.

## Sessions

The session token is another 32 random bytes, stored as a hash. The browser keeps it in a
cookie:

| Setting    | Value in production | Reason                                           |
| ---------- | ------------------- | ------------------------------------------------ |
| Name       | `__Host-device`     | Browsers bind it to this exact host and to HTTPS |
| `HttpOnly` | yes                 | Scripts cannot read it                           |
| `Secure`   | yes                 | Only sent over HTTPS                             |
| `SameSite` | `Strict`            | Not sent with requests that other sites start    |
| Lifetime   | 365 days            | Counted from the last use                        |

- With `NODE_ENV=development` the cookie is called `device` and works without HTTPS. In
  production the API refuses to start unless `WEB_ORIGIN` uses HTTPS.
- Once a day, a request extends the session and the cookie to 365 days again. A device in use
  never has to be authorized again.
- The token does not change when a session is extended. If it did, an answer lost on a weak
  connection would lock the device out. Revoking is the answer to a stolen device.

## What the API checks

`apps/api/src/plugins/device-access.ts` runs before every route:

1. **Origin.** Requests that can change something need an `Origin` header from `WEB_ORIGIN`.
   With the `SameSite` cookie, this prevents cross-site request forgery.
2. **Device.** The session is looked up for each request, so revoking works at once. An
   unauthorized device gets 401, also for addresses that do not exist.
3. **Rate.** 600 requests a minute for a device. 120 a minute for each network address
   without access, 20 attempts to redeem a link of either kind, and 10 requests for access.

**New routes are closed by default.** Endpoints for photographs and AI need no code of their
own for this. A route is open only with `config: { access: "public" }`. Today that is
`/health`, the redemption of setup links, and the three routes of `/access-request`.

Photographs have no public address. The API reads them from the private storage and sends them
itself, after the same check. The browser may keep the smaller copies for an hour
(`cache-control: private`), so a revoked device can still show a photograph it has just loaded for
up to an hour. The original file is never kept.

CORS allows reading only from `WEB_ORIGIN` and never with cookies. The web app does not need
CORS, because it uses one address.

Limits of the rate limit: counts are kept in the memory of the API, so they restart with it
and assume one instance. Strangers who come through Vercel share its addresses. A flood of
them can delay the activation of a new device for a minute, but not a device that already has
access.

## The web app

The pages contain no private data. They are the same for everyone, and everything private
comes from the API. `DeviceGate` surrounds the pages in `src/app/(private)` and only decides
what to show:

| Answer to `GET /device-session`  | On screen                                                                              |
| -------------------------------- | -------------------------------------------------------------------------------------- |
| 200                              | The cookbook                                                                           |
| 401                              | The page that asks for access. Loaded data, the offline copy and drafts are removed    |
| No connection, or a server error | The cookbook with the offline copy. Without one, an explanation and "Spróbuj ponownie" |

Only 401 means "not authorized". An outage never looks like a revoked device.

## Offline access

An authorized device keeps a copy of the recipes. [OFFLINE.md](OFFLINE.md) describes it.

- Without a connection there is no 401, so a device with a copy opens it. The copy exists only where the
  device was authorized before.
- After a 401, `handleError` in `apps/web/src/lib/device-session.ts` deletes the copy, the photographs, the
  drafts and the timers.

**Revoking cannot reach a device that is offline.** A revoked device loses access to the
server at once, but recipes it has already stored stay readable until it connects again and
the app deletes them. Someone who keeps it offline, or copies its storage, keeps that data.
