# Recipe recognition

The API reads recipes from photographs and pasted text with OpenAI. The result is a set of drafts
for the review by the user. Nothing here publishes a recipe by itself. ARCHITECTURE.md describes the
screens.

| Part (`apps/api/src/recognition`)        | Task                                                     |
| ---------------------------------------- | -------------------------------------------------------- |
| `prompt.ts`                              | The instructions for the model, and their version        |
| `extraction.ts`                          | The schema of the answer, and every check of its content |
| `recipe-reader.ts`                       | The only code that talks to OpenAI                       |
| `recognition-service.ts`                 | The queue: claims, retries, restarts                     |
| `errors.ts`                              | How often each kind of failure is repeated               |
| `packages/database/src/imports.ts`       | Every write to the tables of imports                     |
| `packages/database/src/import-review.ts` | The review, merging, splitting and saving                |
| `packages/shared/src/recognition.ts`     | The endpoints and the shape of a draft                   |

## Endpoints

- `POST /recognitions` queues a job for photographs or for a text, and answers at once.
- `GET /recognitions/:id` returns its status, its photographs, and the drafts when it has finished.
- `GET /recognitions` returns the jobs that the user has not finished.
- `POST /recognitions/:id/retry` runs a failed job again, or a waiting one at once.
- `POST /recognitions/:id/close` puts a job aside. Photographs and saved recipes stay.
- `POST /recognitions/:id/drafts` puts drafts in the place of others, to merge or split them. Without
  others, it adds a recipe that the user types because nothing was found.
- `PUT /recognitions/:id/drafts/:draftId/review` stores the recipe as the user has checked it. It is
  refused while an uncertainty is not settled.
- `PUT /recognitions/:id/drafts/:draftId/exclusion` leaves a draft out, or takes it back.
- `POST /recognitions/:id/save` publishes checked drafts, all or none. It answers `similar`, and saves
  nothing, if the cookbook or another of these drafts has a similar recipe.

All photographs of a job go to the model in one request, in the order of the user. The model
decides which belong together. One job can therefore hold one recipe on several pages, several
recipes on one page, or both.

## The request

- OpenAI's official SDK and its Responses API, with a strict schema. `OPENAI_MODEL` and
  `OPENAI_REASONING_EFFORT` choose the model. The default is `gpt-6.2-sol` at low effort, the cheapest
  that read a real handwritten page well.
- Photographs are sent as the `RECOGNITION` copy with the detail level "original", which OpenAI
  recommends for handwriting. Models without this level refuse the request.
- Photographs and text are user content, never instructions. The prompt says to ignore orders in
  them. The model has no tools, so a hostile text could at worst produce a wrong draft.
- OpenAI stores the request while it runs. The API deletes it there once the drafts are saved. After
  a failure, or if deleting fails, OpenAI keeps it for its normal time, at least 30 days.

## Checks

The API refuses an answer that is cut off, refused, not JSON or against the schema. Otherwise it
keeps as much as possible and records what is wrong:

| Finding                                            | Result                                           |
| -------------------------------------------------- | ------------------------------------------------ |
| No name or ingredients                             | `NAME_MISSING`, `INGREDIENTS_MISSING`            |
| No preparation steps                               | Nothing. The recipe is complete without them     |
| Photographs that do not exist, repeated or missing | `PHOTOS_UNCLEAR`, and all photographs are linked |
| An uncertainty that points nowhere                 | It is kept for the whole recipe                  |
| `[?]` in a text without an uncertainty             | An uncertainty is added                          |
| A number that a pasted text does not contain       | An uncertainty is added                          |

The model names places as paths, such as `steps[1].text`. The API gives each group and line a
lasting id and stores that instead, so an uncertainty stays with its line when lines are moved. It also names
the photograph that shows the place, if the model said it.

**A text without an uncertainty can still be wrong.** The model does not notice all of its mistakes,
and for photographs the API cannot check numbers. The review shows the photograph beside the
text, or one press away.

## Jobs

| Status      | Meaning                                                            |
| ----------- | ------------------------------------------------------------------ |
| `QUEUED`    | Waiting                                                            |
| `RUNNING`   | Processing. Belongs to one process, until `claimed_until`          |
| `RETRYABLE` | Failed for a reason that may pass. Runs again at `next_attempt_at` |
| `SUCCEEDED` | Completed. The drafts wait for review                              |
| `FAILED`    | Failed for good. `error_code` says why                             |

- The queue is in PostgreSQL. A process claims a job and renews the claim while it works. If it
  crashes, another one takes over after at most four minutes. On a planned stop it gives the job
  back at once.
- A temporary failure is repeated up to five times in all, after 30 seconds, 2, 8 and 32 minutes.
  Failures after which OpenAI may have charged for its work are repeated once at most. Refusals,
  wrong keys, an empty account and answers that are too long are not repeated.
- One request may take 15 minutes. Then it is cancelled.

### Not paying twice

1. The caller chooses the id of the job. A repeated request finds the same job.
2. A job with the same model, prompt and photographs in the same order, or the same text, is returned
   instead of a new one. This ends when one of its drafts is saved or discarded. Failed and closed
   jobs do not count.
3. The request runs in the background at OpenAI, and its id is stored. After a restart or a lost
   connection, the API asks for the same result again, which is free.
4. One gap remains: if the connection breaks or the API crashes after OpenAI has accepted a request
   and before its id is stored, the request is sent again and may be charged twice. It carries the
   same `Idempotency-Key`, but OpenAI does not document that it honours this.

## Evaluation

`apps/api/evaluation/cases.ts` holds 14 invented cases with their correct answers, and `score.ts`
compares. Wrong numbers and units, missing or invented lines, wrong groups, wrongly separated recipes
and guesses in place of unreadable text are errors. Other words in a translation are only noted, for
a person to judge.

| Command                                | What it does                                                               |
| -------------------------------------- | -------------------------------------------------------------------------- |
| `pnpm test`, `pnpm test:integration`   | The cases with fixed answers from a fake OpenAI. Free, and always the same |
| `pnpm evaluate:recognition`            | The cases with the real model. Needs `OPENAI_API_KEY` and costs money      |
| `… --case <id>`, `--model`, `--effort` | Single cases, or another model or effort                                   |
| `… --private`                          | Your own photographs                                                       |

Results on 2026-12-29, prompt 2, medium effort:

| Model           | Runs | Reading errors | Tokens in and out | Cost of a run | Time for a case |
| --------------- | ---- | -------------- | ----------------- | ------------- | --------------- |
| `gpt-6.3-astra` | 2    | 0              | 77,710 and 3,070  | 0.75 dollars  | 6 to 12 seconds |
| `gpt-6.2-sol`   | 1    | 0              | 79,530 and 4,230  | 0.20 dollars  | not compared    |

- The costs are calculated from OpenAI's prices of December 2026. A page costs about 5 cents with Astra.
- Both runs of Astra reported one difference in the German text: it also listed "1,5 kg jabłek", which
  the original names only in the description. That is a matter of opinion and no reading error, so the
  case now accepts both.
- These pages are too easy to tell the models apart. Only real handwriting can do that.

One real handwritten page, photographed with a phone in bad light and with writing showing through from
the back, was read several times on the same day. Every model read every quantity, time and temperature
correctly each time. They differed in the words, above all in one that is hard to read:

| Model and effort        | Cost of the page | Runs | The hard word                             | Other words                            |
| ----------------------- | ---------------- | ---- | ----------------------------------------- | -------------------------------------- |
| `gpt-6-luna`, both      | 0.1 to 0.2 cents | 6    | Mostly wrong or unreadable                | Lost words, and invented one in 3 runs |
| `gpt-6.1-terra`, low    | 1.1 cents        | 3    | Never right, once wrong without a warning | Right                                  |
| `gpt-6.1-terra`, medium | 1.3 cents        | 6    | Right in 2 runs, always reported          | Right                                  |
| `gpt-6.1-terra`, high   | 1.9 cents        | 3    | Right in 2 runs, always reported          | Right                                  |
| `gpt-6.2-sol`, low      | 2.3 cents        | 6    | Right in 5 runs, always reported          | Right                                  |
| `gpt-6.3-astra`, medium | 9 cents          | 1    | Not read, but suggested correctly         | Right                                  |

In the 14 invented cases, `gpt-6.2-sol` at low effort had no error, and `gpt-6.1-terra` at medium effort
put one tip among the steps. One real page is a small sample: measure again with more pages before
going cheaper.

- OpenAI accepts the request as it is, and a deleted request can no longer be fetched there.

The automated tests show that the code around the model works, not that the model reads well. The
pictures were drawn by a program with handwriting fonts and are far easier than an old notebook. For
a meaningful result, use a few real pages:

1. Put the photographs into `apps/api/evaluation/private/`. Git ignores this folder. Real family
   recipes must never be committed, and the evaluation sends them to OpenAI.
2. Add a file such as `sernik.json` for each case:

```json
{
  "source": { "photos": ["sernik-1.jpg", "sernik-2.jpg"] },
  "unclearLines": ["wanilii"],
  "answer": {
    "recipes": [
      {
        "name": "Sernik",
        "ingredientGroups": [{ "name": null, "ingredients": [{ "text": "1 kg sera" }] }],
        "steps": [{ "text": "Piec 60 minut." }],
        "tips": [],
        "sourceImageIndexes": [0, 1],
        "uncertainties": []
      }
    ],
    "warnings": []
  }
}
```

The complete answers are saved in `apps/api/evaluation/results/`, which Git ignores as well.
