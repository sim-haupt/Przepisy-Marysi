# Offline access

The cookbook stays an ordinary website, and nobody is asked to install it. The small manifest exists only
because iPhones and iPads allow notifications just for an icon on the home screen (decision 118). A device that has opened the cookbook once with a connection can open it without one.

## What works without a connection

| Works                                                                        | Needs the internet                               |
| ---------------------------------------------------------------------------- | ------------------------------------------------ |
| Opening and reloading every page                                             | Reading recipes from photographs or text with AI |
| Recipes, search, suggestions, filters, sorting, favourites                   | Making photographs of dishes                     |
| Photographs that were kept, in one size                                      | The large original file, and adding photographs  |
| Writing and editing recipes by hand                                          | Marking favourites, changing categories and tags |
| Timers, printing, the screen switch, and reading aloud with an offline voice | Trash, backups and restoring from them           |

Something that is not possible says "Ta funkcja wymaga połączenia z internetem."

## Where things are kept

| What                           | Where                            | Written by          | Version                           |
| ------------------------------ | -------------------------------- | ------------------- | --------------------------------- |
| Pages, scripts, styles, fonts  | Cache Storage, `app-<build>`     | `service-worker.js` | One cache for each build          |
| Recipes, categories, tags      | IndexedDB, `cookbook-copy`       | `copy-database.ts`  | `VERSION`. A new one starts empty |
| Photographs                    | Cache Storage, `photographs-1`   | `photo-cache.ts`    | The number in its name            |
| Unfinished and waiting recipes | `localStorage`, `recipe-draft:*` | `recipe-drafts.ts`  | `version` in each, with `upgrade` |

The files are in `apps/web/src/lib/offline`, except `recipe-drafts.ts` one level up and
`apps/web/public/service-worker.js`. The copy can always be loaded again, so it may be emptied. Drafts
exist nowhere else, so they are never dropped by a new version of the app.

## Reading

Every request for recipes goes through `onlineFirst`. With a connection the API answers, and the copy is
not used. It answers when the API cannot be reached, or takes more than six seconds. A refusal, such as 401
or 404, is never hidden behind the copy.

`connection.ts` knows whether the API can be reached. `navigator.onLine` alone is not enough, so a failed
request makes it ask `GET /device-session`, again and again with longer pauses. The sign-in page of a Wi-Fi
counts as offline.

The search without a connection uses the same rules as PostgreSQL. `collection-search.ts` in
`packages/shared` holds them, and an integration test compares both on the same recipes.

## The service worker

- It exists only in production builds. Its address contains the build (`BUILD_VERSION`), so each deployment
  installs a new one. It keeps its build completely or not at all.
- Pages come from the network first. The kept page appears after a failure, a server error or five seconds.
- The new worker takes over at once and leaves the files of the build before, for tabs that are still open.
- Pages contain nothing private. Those of recipes differ only in the id, so one sample is kept and the id
  replaced. An end-to-end test compares it with the answer of the server.
- `PAGES` lists all pages. A unit test fails when a new page is missing there.
- It shows the notification when a timer is up. The API sends it, so this needs the internet.
- It ignores all requests to `/api`, except images of photographs, and never writes any answer of the API.

## Synchronization

`keep-up.ts` decides when: at the start, when the user returns, after something was saved, every five minutes
while the page is visible, and when the connection returns.

1. `GET /offline-copy` returns the id and `version` of every recipe, and all categories and tags.
2. Recipes that are missing there are deleted from the copy. Any other version than the kept one is loaded
   with `GET /offline-copy/recipes`, 40 at a time. After an interruption the next run continues.
3. Photographs of dishes follow, up to 960 px wide, then the smallest size of each original.

The copy only ever follows the API and sends nothing back. So an old copy cannot bring a recipe back.

"Więcej → Przepisy bez internetu" shows how much is kept, when it was compared last, and any problem.

## Recipes written without a connection

"Zapisz przepis" without a connection keeps the recipe with a mark in `localStorage` and says "Zapisano na tym
urządzeniu." Only an answer of the API leads to "Przepis został zapisany". `waiting-recipes.ts` sends
it when the connection is back, with the same request as the form:

| What happened meanwhile               | What the user sees                                                 |
| ------------------------------------- | ------------------------------------------------------------------ |
| Nothing                               | "Przepis został zapisany: „…”."                                    |
| Someone has changed the recipe        | The saved one stays. The form asks which version to keep           |
| Someone has deleted the recipe        | It stays deleted. The form offers to save the text as a new recipe |
| The cookbook has a similar new recipe | The form asks whether to save it anyway                            |
| The API does not accept it            | The user is asked to check it. The text stays on the device        |

The id of a new recipe is made on the device, so a request whose answer got lost cannot save it twice.

## When there is no room

Browsers give no fixed amount, and may refuse a write at any time. Before each photograph,
`storage-space.ts` checks the estimate of the browser. 30 MB stay free for texts, and originals stop at half
of what is allowed. When dishes have no room, originals go. When a text has no room, all photographs go.
When even that is not enough, the recipes that are there stay, and the status page says so. With a connection,
nothing changes for the user. A recipe that cannot be stored stays in its form, and nothing claims otherwise.

## Ended access

After `pnpm devices revoke` or `revoke-all`, the first answer of the API is 401. The device then deletes the copy,
the photographs, all drafts and the timers, also in other tabs.

**Limits that no website can remove:**

- A device that stays offline keeps everything readable. There is no time limit, because it would also lock out
  the owner after a long journey. Protect lost devices with a screen lock.
- Browser storage is not encrypted by the cookbook. Whoever can unlock the device can read it.
- Recipes that were written on a device and not sent yet are lost when its access is revoked.
- The ordinary cache of the browser can hold small photographs for up to an hour longer.
- Safari deletes the storage of a website that was not opened for seven days of using Safari. Other browsers may do it
  when the device is full. The app asks them not to (`navigator.storage.persist`), except in Firefox, which would
  show a question. The recipes come back at the next visit with a connection, but unsent ones would be lost.
- Private windows forget everything when they are closed.
- Voices from the internet do not speak offline. Whether a device has a Polish one of its own depends on it.

## Trying it

The service worker needs a production build: `pnpm build`, `pnpm start:api` and `pnpm start:web`. Then switch the network off
in the developer tools of the browser. `apps/web/e2e/offline.spec.ts` does the same.
