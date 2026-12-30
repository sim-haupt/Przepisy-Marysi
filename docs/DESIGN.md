# Design

The visual identity of Przepisy Marysi: light, airy and calm, like a good modern app on a phone.
A soft gradient, clean white cards with diffused shadows, thin outline icons, and large photographs of
food. The user chooses between three colour themes: black and white, a natural green and a Nordic blue. It is comfortable
for an older woman because it is clear, not because it looks like an app for seniors.

It follows mockups by the owner for the green and the blue theme. Black and white has the same shapes in neutral greys. See everything in one
place: run `pnpm dev` and open http://localhost:3000/design-system.

**This is the only design system.** Every screen uses the tokens and components below. No component
has its own colours, sizes or shadows. If something is missing, add it here first.

What does not belong to it: serif type (only the greeting has it), weights above 600, thick or grey outlines, strong shadows,
translucent cards, decorative patterns or illustrations, emoji as icons (only categories have one), cards inside
cards, stacked or layered photographs, and promotional or decorative texts.

## Colours

`apps/web/src/app/tokens.css` defines them by meaning, and `globals.css` gives them to Tailwind.
Tailwind's own palette is removed, so `bg-gray-100` does nothing. No component contains a colour.

Two choices are independent. Both are on `<html>`, and each device remembers them.

- **The colour theme**, `data-palette`: `mono` ("Czerń i biel", the default), `sage`
  ("Naturalna zieleń") or `nordic` ("Skandynawski błękit").
- **Light or dark**, `data-theme`: "Jasny", "Ciemny" or "Jak w telefonie".

| Token                   | Class                      | Green     | Green, dark | Blue      | Blue, dark | Black and white | Black and white, dark | Use                                                |
| ----------------------- | -------------------------- | --------- | ----------- | --------- | ---------- | --------------- | --------------------- | -------------------------------------------------- |
| `background-top`        | none, drawn once on `body` | `#F5F5EF` | `#141B17`   | `#F1F4F7` | `#13191F`  | `#F9F9F9`       | `#0D0D0D`             | The start of the gradient                          |
| `background-bottom`     | none                       | `#DFE9DF` | `#1C2922`   | `#DCE7EF` | `#1B2732`  | `#EBEBEB`       | `#1A1A1A`             | Its end                                            |
| `text-primary`          | `text-ink`                 | `#202B25` | `#F1F6F2`   | `#202A32` | `#F1F5F8`  | `#1A1A1A`       | `#F5F5F5`             | Main text                                          |
| `text-secondary`        | `text-ink-secondary`       | `#4A574F` | `#CFDAD2`   | `#495660` | `#CED8E0`  | `#4A4A4A`       | `#D6D6D6`             | Hints and categories                               |
| `text-muted`            | `text-ink-muted`           | `#55625A` | `#C0CDC4`   | `#54616C` | `#C0CCD5`  | `#575757`       | `#C8C8C8`             | Placeholders and quiet icons                       |
| `text-heading-muted`    | `text-heading-muted`       | `#5B7A69` | `#9DBCA9`   | `#587690` | `#9AB6CA`  | `#737373`       | `#A8A8A8`             | The first word of a large title, nothing smaller   |
| `accent-primary`        | `bg-accent`                | `#315C48` | `#A9CEB3`   | `#344E64` | `#A8C9DE`  | `#1A1A1A`       | `#F0F0F0`             | Main buttons, the chosen category, switches, focus |
| `accent-text`           | `text-accent-text`         | `#315C48` | `#BCDCC4`   | `#344E64` | `#BBD8EA`  | `#1A1A1A`       | `#F0F0F0`             | Text buttons, links, small icons                   |
| `secondary`             | `bg-secondary`             | `#B9D2BC` | `#B9D2BC`   | `#B5CDDD` | `#B5CDDD`  | `#D2D2D2`       | `#D2D2D2`             | The number of a step                               |
| `accent-soft`           | `bg-accent-soft`           | `#D4E7D5` | `#35503F`   | `#D6E6F1` | `#344D60`  | `#E4E4E4`       | `#474747`             | Count badges, category pills, a chosen row         |
| `surface-card`          | `surface-card`             | `#FFFFFF` | `#25322B`   | `#FFFFFF` | `#24303A`  | `#FFFFFF`       | `#262626`             | Cards                                              |
| `surface-photo`         | `surface-photo`            | `#FFFFFF` | `#2C3537`   | `#FFFFFF` | `#2C3537`  | `#FFFFFF`       | `#303030`             | Controls that lie on a photograph                  |
| `inset-card`            | none, see Surfaces         | `#F1F6F1` | `#2C3B33`   | `#F0F5F9` | `#2B3944`  | `#F4F4F4`       | `#2F2F2F`             | A group inside a card or panel                     |
| `inset-control`         | none, see Surfaces         | `#E1EDE2` | `#384B40`   | `#E0EBF3` | `#374957`  | `#E6E6E6`       | `#3E3E3E`             | A button inside a card or panel                    |
| `border-field`          | `border-border-field`      | `#B3C4B7` | `#5C7266`   | `#B0C0CC` | `#5B6F7E`  | `#BDBDBD`       | `#6A6A6A`             | The edge of a text field                           |
| `border-control`        | `border-outline`           | `#66766C` | `#A3B5A9`   | `#64747F` | `#A2B3C0`  | `#6E6E6E`       | `#ADADAD`             | The edge of a checkbox, radio button and switch    |
| `navigation-background` | `bg-navigation`            | `#193529` | `#0C1611`   | `#1D2D3A` | `#0B131A`  | `#141414`       | `#000000`             | The capsule and notifications                      |
| `navigation-active`     | `bg-navigation-active`     | `#B9D2BC` | `#B9D2BC`   | `#B5CDDD` | `#B5CDDD`  | `#FFFFFF`       | `#F0F0F0`             | The current destination                            |

The same in every colour theme, so hearts, warnings, photographs and emoji keep their colours in black and white too:

| Token                     | Class                         | Light               | Dark                | Use                             |
| ------------------------- | ----------------------------- | ------------------- | ------------------- | ------------------------------- |
| `favourite`               | `text-favourite`              | `#C65D50`           | `#E88B7E`           | A filled heart, nothing else    |
| `danger`, `danger-soft`   | `bg-danger`, `bg-danger-soft` | `#9B2F2F` `#F8E3E1` | `#F8C0BA` `#4B2C2D` | Deleting and errors             |
| `warning`, `warning-soft` | `text-warning` …              | `#74490A` `#FBECC9` | `#F0C878` `#453819` | An uncertain place of an import |
| `success`, `info`         | `text-success`, `text-info`   | `#3A5D3F` `#2C566F` | `#B4CF9A` `#9CC7E2` | Reserved for states             |

`tokens.test.ts` checks all of them on every surface, for every colour theme, light and dark, also with
more contrast: 4.5 to 1 for text and 3 to 1 for controls. Add new pairs there. Devices that ask for more
contrast get a dark edge around every surface.

Colour never stands alone. A chosen thing also has a filled shape, a check mark or a dot, and an
error has an icon and words.

### Adding a colour theme

1. Copy the light and the dark block of a theme in `tokens.css` and give them a new `data-palette`.
2. Add its name to `src/lib/colour-themes.ts`. The setting then shows its preview by itself.
3. Add its name and the two colours of the browser's bars to `src/lib/apply-display-preferences.ts`.

`tokens.test.ts` then checks its names, contrast and bars. No component changes.

### Background

One fixed layer (`body::before`) covers exactly the screen with the gradient. So a long page has no
seam, and scrolling does not paint it again. Nothing else in the app has a gradient, except for the
previews of the colour themes and the row of categories, which fades where it goes on.

## Surfaces

| Class             | Use                                                                    |
| ----------------- | ---------------------------------------------------------------------- |
| `surface-card`    | Cards, steps, groups of settings. White, with a wide soft shadow       |
| `surface-control` | Chips, round controls, secondary buttons, the search. A smaller shadow |
| `surface-photo`   | Controls that lie on a photograph                                      |
| `surface-panel`   | Dialogs, sheets, suggestions and bars that float above other content   |

All are opaque and have no visible edge. White on white would disappear, so `surface-card` and
`surface-panel` give everything inside them tinted colours without shadows, the `inset` tokens. A
secondary button is therefore white on the page and tinted in a card, without a variant.

In dark, a surface is lighter the nearer it is.

## Type

Outfit for everything, through `next/font` (`src/lib/fonts.ts`), with all Polish letters. The one exception is the
greeting "Witaj Mario!", which is in Lora, a serif font (`font-greeting`).

| Class              | Phone | From 48rem | Weight  | Use                                                                              |
| ------------------ | ----- | ---------- | ------- | -------------------------------------------------------------------------------- |
| `text-name`        | 19 px | 21 px      | 500     | "Przepisy Marysi" and the top bar                                                |
| `text-greeting`    | 26 px | 30 px      | 500     | "Witaj Mario!" at the top, in Lora                                               |
| `text-header`      | 21 px | 30 px      | 500     | The main heading of a page in `PageHeader`                                       |
| `text-page`        | 30 px | 34 px      | 500     | The main heading of a page                                                       |
| `text-recipe`      | 32 px | 38 px      | 500     | The title of a recipe on its page                                                |
| `text-section`     | 21 px | 24 px      | 500     | Headings of sections and dialogs                                                 |
| `text-recipe-card` | 24 px | 24 px      | 500     | Recipe names on the cards                                                        |
| `text-card`        | 18 px | 20 px      | 500     | Recipe names in the trash, dialogs and other lists                               |
| `text-body`        | 17 px | 19 px      | 400     | Everything else, and the default                                                 |
| `text-instruction` | 17 px | 19 px      | 400     | Steps, with more space between lines                                             |
| `text-control`     | 17 px | 17 px      | 400–500 | Buttons, labels, fields                                                          |
| `text-chip`        | 16 px | 16 px      | 400     | Chips and navigation                                                             |
| `text-small`       | 15 px | 16 px      | 400     | Hints and categories. Nothing is smaller, except the number on the filter button |

Weights: 400 for text, 500 for headings, recipe names and important labels. 600 only for the amounts of
ingredients. Never 700 or more. Not every heading has to stand out.

**Two-tone titles.** `RecipeTitle` and `PageHeading` show the first word in the muted colour of the
theme and the rest in the dark text colour. A page heading does it only up to three words. Other headings have one colour. The
line breaks where it needs to, and a screen reader hears one text.

**Text size setting.** Standardowa is 100%, Duża 120%, Bardzo duża 140%. It changes the root font size,
so everything in rem grows together. It multiplies the size chosen in the browser.

- Write sizes in rem, or with Tailwind's classes, which are in rem.
- Media queries do not see this setting. When a layout has to change with larger text, use a container
  query (`@container`) or let the content wrap, as `RecipeCard` does. `large-text:` is for the few
  places that change with the setting itself, such as the navigation.

## Space and shape

Everything lies on a grid of 4 px: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.

- Pages have 16 px at the sides on a phone and 32 px from 48rem. Sections are 28 px apart, components
  12 to 16 px, cards 16 to 20 px.
- The collection is at most 80rem wide, a recipe 64rem, and pages to read or fill in 48rem
  (`ReadingColumn`).
- Corners: `rounded-small` 12 px, `rounded-control` 16 px for fields, `rounded-tile` 20 px for
  groups and pictures inside cards, `rounded-card` 24 px for cards and photographs, `rounded-panel` 28 px
  for dialogs and the top of sheets. Buttons, chips, the search and the navigation are fully round.
- Buttons are 50 px high and round controls 48 px. No target is smaller than 48 by 48 px.

## Icons

Lucide, through `<Icon name="…">`, with a stroke of 1.5. The names describe meanings, such as
`favourite` or `delete`, so one idea always has the same picture. Add new icons in `icon.tsx`.

- The main action of a screen and everything in a dialog has words.
- An icon may stand alone only as a round control in a known place: back, "Aa", the light bulb for the
  screen, the loudspeaker for reading aloud, heart, search, filters, sorting, close, replacing and deleting in the corner of a photograph
  that was just chosen, and the navigation at standard text size. It then has an accessible name and a tooltip.
- `IconButton` puts the word below the picture. `labelHidden` is allowed only for an X inside the
  thing it clears or removes. In a list, `about` adds the name of the row for screen readers.

- Categories have an emoji beside their name instead (`category-emoji.tsx`), each device in its own
  drawing. "Wszystkie" keeps the outline icon with four squares. A chosen one in a form or in "Filtry" has a check mark before the emoji. Emoji are used nowhere else. The user names categories freely, so it is found by the beginning of a word, and a fork and a knife stand for all others.
- The headings and the ingredients of a recipe never have any.

## Logo

`BrandMark` is a drawing of Marysia in a chef's hat (`avatar.webp`), the same in every theme.
`BrandName` puts "Przepisy Marysi" beside it. On the first page, `Greeting` puts "Witaj Mario!" there, with
"Co dzisiaj pieczemy?" in grey below. `src/app/icon.png` is her head for the browser tab, and
`src/app/apple-icon.png` the same on light green for an iPhone, which needs a picture without
transparent parts. No subtitle. The photograph the drawing was made from must never be committed.

## Navigation

- **The capsule** (`AppNavigation`) floats at the bottom on every device: Przepisy, Ulubione, Dodaj,
  Więcej, always all four and always in this order. The current one is a light pill with its name in
  dark text, the others are pictures directly on the dark capsule. It is 60 px high, 64 px from 48rem. From the text size "Duża", all four show their names below the icons.
- On an iPhone it goes 1rem into the safe area below, so it is 18 px above the edge instead of 34 px. The
  home indicator takes about 13 px. Without a safe area it is 12 px above the edge.
- `AppShell` measures its height (`--navigation-height`), so that no content, save button or notification
  is hidden behind it. While the keyboard of a phone is open it is not there (`watch-keyboard.ts`).
- `ActionBar replacesNavigation` hides the capsule while a read or a saved recipe is in the form. The bar then has only
  saving and "Anuluj". Running timers stay.
- **`AppHeader`** is only on the first page: logo, greeting and "Aa".
- **`PageHeader`** is on "Ulubione przepisy", "Dodaj przepis" and "Więcej": "Wstecz", then the main heading of the page, and "Aa" on
  the right. The heading is not repeated below. Favourites also have the search, to the left of "Aa".
- **`TopBar`** is on all others: the round button "Wstecz", where the page belongs (not on a recipe), and round controls.
- **`AppearanceButton`** ("Aa") opens appearance and text size on every page.

## Recipes

**Cards.** `RecipeCard` is always the same: the photograph, below it the name, and below that the
categories as small tinted pills with their emoji. Nothing but the heart lies on the photograph. The collection
and the favourites look the same: one wide column on a phone.

Cards never show times, difficulty, servings, ratings or descriptions, and never several photographs.
`RECIPE_GRID` holds the columns: two from 30rem, three from 50rem, four from 68rem. Because the
width is in rem, larger text gives fewer.

**Photographs** fill their frame (`object-cover`): 16 to 9 on cards, 4 to 3 on the page of a recipe and 2.2 to 1 there from 44rem. Backgrounds are never removed, and
nothing is generated for the design. Without a photograph, `RecipeImage` shows a plain plate with the
first letter of the name.

**The recipe page.** Photograph, title, ingredients, steps, tips, notes, original, and at the end
"Edytuj", "Drukuj" and "Do kosza", always in one row (`ButtonRow`).

- On the photograph lie the heart in the upper right corner and the categories in the lower left one.
  They are tinted pills with an emoji. Tags are white pills without one, below the title. With many categories, the photograph
  grows, so that they never cover the heart.
- In the form, the photograph of the dish has a bin in its upper right corner, with an undo.
- The headings of its sections have no icons.
- The pages of the original have no visible captions. Screen readers hear "Strona 1".
- The name of a group of ingredients is a tinted pill in weight 500.
- Ingredients lie in one white surface with fine lines between them, exactly as written. The amount is
  bolder where `ingredient-amount.ts` is certain about it, and otherwise nothing is. No checkboxes,
  icons, pictures or strikethrough. A badge beside the heading says how many there are.
- Each step has its own surface with its number in a tinted circle: 01, 02, 03.
- From 44rem of width, ingredients take 42% and steps 58%. With larger text it returns to one column.

**Cooking tools.** They are on the same page, and none of them is in the way of the text.

- "Czytaj na głos": a `RoundButton` with a loudspeaker, left of the light bulb. It asks what to read.
- "Nie wygaszaj ekranu": a `RoundButton` with a light bulb beside "Aa". It is white while off and filled
  with the accent colour while on. If the device refuses, the reason appears above the title.
- "Minutnik": a `RoundButton` with a clock between the loudspeaker and the light bulb. It opens a sheet
  with three `Wheel`s for hours, minutes and seconds, like the clock of a phone, and one button that
  names the chosen time. The timer then runs in the bar above the navigation.
- "Uruchom minutnik — 30 min": a secondary button below the text of its step. A running timer takes its
  place, with the time that is left and its controls.
- The step that is being read has an edge in the accent colour and a loudspeaker in place of its number.
- "Drukuj": beside "Edytuj" at the end of the page. Deleting belongs there, too.

**Bars above the navigation** (`CookingDock`). A running timer is there on every page, and the controls
of the voice while it reads. Each is one `surface-panel`. When four words do not fit side by side, for
example with larger text on a phone, `BarButton` shows only the pictures, because a second row would hide
the recipe. On a phone on its side, the bars lie beside the navigation. All measure into
`--navigation-height`.

**Paper** (`src/app/print.css`) is the one place without tokens: black on white, in points, whatever the
theme and the text size are.

## Search and filters

The search is one pill: filters on the left, text in the middle, a magnifying glass on the right. The
controls inside have no circles of their own.
While it holds text, an X clears it. The suggestions are a panel below it with the groups Przepisy,
Składniki and Tagi.

Below it, `CategoryChips` shows all categories in one row. A press shows only this one. A round arrow
moves the row, so nobody has to know that it can be swiped. The panel "Filtry" combines several
categories, tags and "Tylko ulubione". Chosen tags and "Tylko ulubione" stay visible above
the list, each with an X.

"Moje przepisy" has a badge with the number of recipes that are shown, and on the right the two arrows
of `RecipeSorting`, which open the panel "Sortowanie". The arrows name the current order for screen readers.

## Motion

Only answers to an action: colours 160 ms, the navigation, the heart, dialogs and
sheets 200 ms.
Nothing bounces, grows or delays. Loading is the only thing that repeats. With reduced motion, nothing
moves.

## Components

All are in `apps/web/src/components/ui`.

| Need                                    | Use                                                                          |
| --------------------------------------- | ---------------------------------------------------------------------------- |
| The main action, once per screen        | `Button`                                                                     |
| Other actions                           | `Button variant="secondary"`, `"text"` for the least important               |
| Deleting                                | `Button variant="destructive"` in a question, `"destructive-soft"` on a page |
| Short buttons that stay in one row      | `ButtonRow`                                                                  |
| Going to another page                   | `ButtonLink`                                                                 |
| A round control without a word          | `RoundButton`, `RoundLink`                                                   |
| A small action with a picture           | `IconButton`                                                                 |
| A control in a bar above the navigation | `BarButton`                                                                  |
| Saving a file on the device             | `IconDownloadLink`                                                           |
| Typing                                  | `TextInput`, `TextArea`, `SearchInput`                                       |
| One of a few                            | `RadioGroup`                                                                 |
| An ingredient or a step                 | `TextArea`, with `compact` for one line and an X in its `corner`             |
| A whole text to paste                   | `TextArea` with `large`                                                      |
| Saving a long form                      | `ActionBar` around the `Button`, always in view                              |
| Yes or no, saved later                  | `Checkbox`                                                                   |
| On or off, at once                      | `Switch`                                                                     |
| Choosing several                        | `FilterChip` in a `ChipList`                                                 |
| Choosing one view                       | `TabChip`                                                                    |
| A tag or a chosen filter                | `TagChip`, with `onRemove` to take it away                                   |
| An existing tag to add                  | `SuggestionChip`                                                             |
| A recipe in a list                      | `RecipeCard`, `RecipeCardSkeleton` while loading                             |
| Marking a favourite                     | `FavouriteButton`                                                            |
| A photograph                            | `RecipeImage`, which falls back to a plate with the first letter             |
| A category on the page of a recipe      | `CategoryPill`                                                               |
| Headings                                | `AppTitle`, `PageHeading`, `RecipeTitle`, `SectionHeading`                   |
| A short task                            | `Dialog`                                                                     |
| Looking at one thing closely            | `FullscreenDialog`                                                           |
| Settings that apply at once             | `BottomSheet`, which is in the middle of screens from 48rem                  |
| A question before something big         | `ConfirmDialog`                                                              |
| Good news                               | `useToast()`                                                                 |
| A problem                               | `ErrorMessage`                                                               |
| No connection                           | `ConnectionNotice` in the shell, `OnlineOnlyNote` beside what needs it       |
| Waiting                                 | `LoadingIndicator`, with `Skeleton` below it                                 |
| Progress that can be measured           | `ProgressBar`                                                                |
| Nothing there yet                       | `EmptyState`                                                                 |
| Extra text                              | `ExpandableSection`                                                          |
| Something uncertain in an import        | `DoubtNote` in a `DOUBT_AREA`, in `src/components/recipes/import`            |
| Appearance, text size and colour theme  | `DisplaySettings` in `src/components`                                        |
| Choosing a colour theme                 | `ColourThemePicker`, with a small picture of each                            |
| Names with values                       | `Details` with a `Detail` for each                                           |

Behaviour that is easy to break:

- **Dialogs** close with their button, Escape and the back gesture. A press beside a `Dialog` or
  `ConfirmDialog` does nothing, because typed text could be lost. A `BottomSheet` closes.
- **The title and the close button of a dialog** never scroll. Only the content below them does.
- **Confirmations** start on the button that changes nothing. Both buttons name their result:
  "Przenieś do kosza" and "Zostaw przepis", never "Tak" and "Nie".
- **A dialog with one field** starts in that field. Put it into an element with `data-initial-focus`.
- **Suggestions of the search** float over the list and keep the focus in the field. They close with
  Escape, a press elsewhere, or "Pokaż wyniki". Suggestions in forms stay on the page instead.
- **Toasts** lie above the navigation and the save bar. They stay 8 seconds, longer while the pointer
  or focus is on them. With an action such as "Cofnij" they stay until closed. They never report errors.
- **Errors** stay until the problem is solved, and say what to do next.
- **A button that is working** gets `pending` and a new label, "Zapisuję…". It keeps the focus,
  which `disabled` would lose.
- **Disabled buttons** keep readable text. Prefer an active button that explains what is missing.

## Dark mode

The same shapes, type and order, in both colour themes: a dark green or a dark blue gradient, lighter
surfaces, and a light accent with dark text on it. Nothing is pure black. "Jasny",
"Ciemny" and "Jak w telefonie" apply before the first drawing, so the page never flashes.

## Screens

320 px to 1440 px. Phones have one column. From 48rem, type and spacing grow a
little, sheets become dialogs and the collection has two or more columns. A computer gets more columns
and a centred page, not larger components.

## Accessibility

The target is WCAG 2.2 AA. When the look and readability conflict, readability wins.

- The focus is a 3 px outline. Never remove it without a replacement.
- Nothing depends on hovering or swiping.
- Use the native element first: `button`, `a`, `select`, `dialog`, `fieldset`.
- Every field has a visible label. Hints stay visible, so placeholders are not used for them.
  There are two exceptions with a hidden label: the search on the first page, which repeats it in
  its placeholder, and fields right below a heading that says the same, such as the ingredients.
- Headings follow their order. Components accept `headingLevel` for this.
- The page works at 320 px width, which equals 400% zoom on a computer.

Automatic checks find only part of all problems. Listen to new screens with TalkBack or VoiceOver.

## Words

Plain, everyday Polish, addressed to one person ("Twoja książka"). Buttons say what happens:
"Zapisz przepis", not "Zatwierdź". The result uses the same word: "Przepis zapisany."
