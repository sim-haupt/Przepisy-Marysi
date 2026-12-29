# Generated photographs of dishes

The user can ask AI for a photograph of a dish. It is made from the text of the recipe by OpenAI's
Image API, through `apps/api`. The web app never talks to OpenAI and has no key.

## What must stay true

- An image is generated only after the user has pressed a button. Nothing else may start one: not
  saving, importing or opening a recipe.
- A new image never replaces a photograph by itself. It gets into the form only with
  "Użyj tego zdjęcia", and into the recipe only when the recipe is saved. The one exception is
  "Wygeneruj brakujące zdjęcia", which the user confirms first. It fills only recipes without a
  photograph of the dish, and saves without a look at each image.
- Original photographs of recipes cannot be touched. A generated image is stored with the role
  `DISH`, and the database refuses to use one role as the other.
- No screen says that a photograph was generated. The database remembers it: `origin` of the image
  is `GENERATED`, and its job keeps the model, quality, prompt version and complete prompt.
- The notes of the user are never sent, because they are not part of the dish.

## Code

| Part                                                 | Task                                            |
| ---------------------------------------------------- | ----------------------------------------------- |
| `packages/shared/src/dish-images.ts`                 | The endpoints                                   |
| `packages/database/src/dish-images.ts`               | The queue, decisions and cleanup                |
| `apps/api/src/dish-images/prompt.ts`                 | The prompt and its version                      |
| `apps/api/src/dish-images/dish-painter.ts`           | The only code that asks OpenAI for an image     |
| `apps/api/src/dish-images/dish-image-service.ts`     | Works on the jobs                               |
| `apps/api/src/lib/job-loop.ts`, `openai-error.ts`    | Shared with the recognition of recipes          |
| `apps/web/src/components/photos/generate-dish-photo` | The button and the dialog, in every recipe form |

## The request

The prompt is the template from the brief, word for word, with the name, all ingredient groups with
quantities, the steps and the tips. A fixed paragraph about the style follows. It holds what the
brief asks for and the template does not say, such as no hands and no collage, and is the same for
every recipe. Raise `DISH_PROMPT_VERSION` with every change.

| Setting | Value                                                                              |
| ------- | ---------------------------------------------------------------------------------- |
| Model   | `OPENAI_IMAGE_MODEL`, by default `gpt-image-2.6-sunburst`                          |
| Quality | `OPENAI_IMAGE_QUALITY`, by default `medium`                                        |
| Size    | 1600 × 1200, which is 4:3 already and as large as the largest copy of a dish photo |
| File    | JPEG, one image                                                                    |
| Time    | 4 minutes at most, without repeated attempts by the SDK                            |

The result goes the same way as an uploaded dish photograph: checked, stored privately, and copied
in three widths that are cut to 4:3 from the middle. A result of another size is therefore safe too.

## From the button to the recipe

The button says "Wygeneruj" and is green. It shares a row with "Zrób" and "Wybierz". Screen readers
hear the whole name, such as "Wygeneruj zdjęcie".

1. `POST /dish-images` stores a job with an id that the web app has chosen, and answers at once. A
   repeated request with this id does nothing. While a job of the recipe is on its way, another one
   is not started. A device can start 10 in a minute. There is no monthly limit.
2. The API claims the job, asks OpenAI and stores the image. The claim is renewed every 5 seconds,
   which also notices that the user has cancelled, and then ends the request.
3. The web app asks for the state every 2 seconds. After a reload, a job or an image without a
   decision opens the dialog again.
4. The user decides.

| Button                        | What happens                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------- |
| "Użyj tego zdjęcia"           | The image is accepted and put into the form. Other results are discarded          |
| "Wygeneruj ponownie"          | A new job. The result so far stays as the previous photograph                     |
| "Zachowaj poprzednie zdjęcie" | Accepts the previous result, or else keeps the photograph that the recipe has now |
| "Anuluj"                      | Discards all results. The recipe keeps what it has                                |

A recipe that is still being typed has an id but no row. `recipe_id` of a job is therefore not a
foreign key.

## All missing photographs at once

"Więcej", then "Brakujące zdjęcia", makes a photograph for every published recipe that has none. The page
says how many there are, that each one is charged and about how long it takes, and asks before it starts.

- One order is a run: a job for each recipe, with the same `run_id`, in the queue described above. The API
  works on it without the page. After a restart it goes on, and finished images are not made again.
- `POST /dish-images/missing` starts a run with an id that the web app has chosen. A repeated request, or
  one while a run is working, starts nothing. The page asks `GET /dish-images/missing` every 2 seconds.
- A run makes one image after the other. A single image that the user asks for in a form goes first.
- Before each request to OpenAI, the API checks that the recipe still has no photograph. It checks again
  when the image is finished, in the same transaction that saves it. An image that is no longer needed is
  discarded.
- A recipe with an image that waits for a decision in its form is left out. If the user opens the form
  of a recipe whose image the run is making and asks for one, that image is shown there for a decision.
- "Przerwij" cancels what has not begun. The image that is being made is paid for, so it is finished.
- Refusals end only that recipe. A missing credit or a wrong key ends the run.
- Saving raises the version of the recipe but not its date of change. A form of this recipe that is open
  at that moment gets the usual question about two versions when it is saved.
- The result of a run is shown for a day.

## Failures

| Error                                                                         | Attempts |
| ----------------------------------------------------------------------------- | -------- |
| OpenAI is overloaded or cannot be reached                                     | 4        |
| Too slow, an unusable result, storage away, a restarted API, unexpected error | 2        |
| Refused by the safety rules, request or key not accepted, no credit           | 1        |

The waits between attempts are 10, 30 and 90 seconds. A finished image is stored up to four times
before it is given up, because it is paid for.

The Image API has no requests in the background, unlike the recognition of recipes. When the
connection breaks or the API crashes while OpenAI works, the image is lost, and the next attempt is
charged again. The limits above keep this small.

## Cleanup

The hourly cleanup of photographs deletes files and copies. Until then:

| Image                         | Lifetime                                  |
| ----------------------------- | ----------------------------------------- |
| Discarded                     | Until the next cleanup                    |
| Without a decision            | 7 days                                    |
| Accepted, recipe never saved  | 30 days, like an uploaded photograph      |
| In a recipe                   | As long as a recipe uses it               |
| Replaced or removed by saving | 30 days                                   |
| Job without an image          | 30 days, to find out why something failed |

## Automated tests

They never reach OpenAI. The integration tests use the real SDK, PostgreSQL and storage with a fake
Image API on the same computer. The end-to-end tests use the stand-in on port 4010, which paints plates
in random colours. They show that the code around the model works, and nothing about the photographs.

## Verification with the real OpenAI

**Done with the evaluation on 2026-12-29, for three recipes.** OpenAI accepts the request as it is. Not
done: the whole way inside the app with the real OpenAI, and a comparison with other models and
qualities. Three photographs show that the prompt works, not that every dish turns out well.

`pnpm evaluate:dish-images` makes photographs of three invented recipes with the real prompt, model
and image processing, without a database. It needs `OPENAI_API_KEY`, and each image is charged. The
results are in `apps/api/evaluation/results/`, which Git ignores. `--recipe`, `--model` and `--quality`
change what is made.

Look at each photograph:

- Is it the finished dish of this recipe, whole and in the middle, also after the cut to 4:3?
- Is there anything on the plate that the recipe does not name? The cheesecake has no fruit or mint.
- Does it look homemade, with daylight, simple ceramics and natural colours, and not like plastic?
- Are there text, watermarks, people, hands or several pictures in one?
- Do the three look as if they belong to one cookbook?

Then generate one in the app, accept it, save the recipe and reload. The cost is calculated from the
tokens and the prices of OpenAI on that day. Write the result here:

| Date       | Model and quality                | Prompt version | Time and cost                         | Result                                                                                                                                                                                                                                              |
| ---------- | -------------------------------- | -------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-29 | `gpt-image-2.6-sunburst`, medium | 1              | 17 s and about 0.044 dollars for each | Cheesecake, chicken soup and pierogi: right dish, whole, homemade, nothing on the plate that the recipe does not name, no text, people or hands. They look like one cookbook. The soup shows only noodles and carrots, as its tip says, and no meat |
