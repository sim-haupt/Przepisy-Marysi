"use client";

import { type ReactNode, useId, useState } from "react";
import { DisplaySettings } from "@/components/display-settings";
import { Button, ButtonLink, IconButton, RoundButton } from "@/components/ui/button";
import { ChipList, FilterChip, TagChip } from "@/components/ui/chips";
import { Checkbox, RadioGroup, Switch } from "@/components/ui/choice";
import { ExpandableSection } from "@/components/ui/expandable-section";
import {
  EmptyState,
  ErrorMessage,
  LoadingIndicator,
  Skeleton,
} from "@/components/ui/feedback";
import { SearchInput, Select, TextArea, TextInput } from "@/components/ui/field";
import { AppTitle, PageHeading, SectionHeading } from "@/components/ui/headings";
import { Icon } from "@/components/ui/icon";
import { BottomSheet, ConfirmDialog, Dialog } from "@/components/ui/modal";
import { FavouriteButton } from "@/components/ui/favourite-button";
import { RECIPE_GRID, RecipeCard, RecipeCardSkeleton } from "@/components/ui/recipe-card";
import { ImagePlaceholder, RecipeImage } from "@/components/ui/recipe-image";
import { useToast } from "@/components/ui/toast";
import { applePieTip, categories, cheesecake, recipes, tags } from "./fixtures";

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-6">
      <SectionHeading id={id}>{title}</SectionHeading>
      {children}
    </section>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-4">{children}</div>;
}

export function DesignSystemPreview() {
  return (
    <div className="@container flex flex-col gap-16">
      <header className="flex flex-col gap-3">
        <AppTitle />
        <p>Podgląd wyglądu książki kucharskiej. Wszystkie przepisy są przykładowe.</p>
      </header>

      <Section title="Wygląd i wielkość tekstu">
        <DisplaySettings />
      </Section>
      <Section title="Karty przepisów">
        <div className={RECIPE_GRID.compact}>
          {recipes.map(({ isFavourite = false, ...recipe }) => (
            <RecipeCard
              key={recipe.title}
              layout="compact"
              href="/design-system"
              {...recipe}
              action={
                <FavouriteToggle title={recipe.title} initially={isFavourite} onPhoto />
              }
            />
          ))}
        </div>
        <div className={RECIPE_GRID.adaptive}>
          {recipes.map(({ isFavourite = false, ...recipe }) => (
            <RecipeCard
              key={recipe.title}
              href="/design-system"
              {...recipe}
              action={
                <FavouriteToggle title={recipe.title} initially={isFavourite} onPhoto />
              }
            />
          ))}
        </div>
      </Section>
      <RecipeText />
      <Buttons />
      <Fields />
      <Choices />
      <Chips />
      <Windows />
      <Messages />
      <Section title="Wczytywanie">
        <LoadingIndicator>Wczytuję przepisy…</LoadingIndicator>
        <div className={RECIPE_GRID.adaptive}>
          <RecipeCardSkeleton />
          <RecipeCardSkeleton />
        </div>
        <div className="flex flex-col gap-3">
          <Skeleton />
          <Skeleton />
          <Skeleton shape="short-line" />
        </div>
      </Section>
      <Section title="Pusta strona">
        <EmptyState
          headingLevel={3}
          title="Nie masz jeszcze ulubionych przepisów"
          action={<Button variant="secondary">Zobacz wszystkie przepisy</Button>}
        >
          Otwórz przepis i naciśnij „Ulubiony”, a pojawi się tutaj.
        </EmptyState>
      </Section>
      <Section title="Miejsce na zdjęcie">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div className="aspect-square overflow-hidden rounded-tile">
            <ImagePlaceholder title="Żurek" />
          </div>
          <div className="aspect-square overflow-hidden rounded-tile">
            <RecipeImage
              title={recipes[2]!.title}
              src={recipes[2]!.imageSrc}
              alt="Talerz zupy pomidorowej ze śmietaną"
            />
          </div>
        </div>
      </Section>
      <Section title="Rozwijane części">
        <div className="flex flex-col gap-3">
          <ExpandableSection title="Wskazówki do szarlotki babci" defaultOpen>
            <p>{applePieTip}</p>
          </ExpandableSection>
          <ExpandableSection title="Moje notatki">
            <p>Na święta robię z podwójnej porcji jabłek.</p>
          </ExpandableSection>
        </div>
      </Section>
    </div>
  );
}

function FavouriteToggle({
  title,
  initially,
  onPhoto,
}: {
  title: string;
  initially: boolean;
  onPhoto?: boolean;
}) {
  const [isFavourite, setIsFavourite] = useState(initially);
  return (
    <FavouriteButton
      title={title}
      isFavourite={isFavourite}
      onPhoto={onPhoto}
      onToggle={() => setIsFavourite(!isFavourite)}
    />
  );
}

function RecipeText() {
  return (
    <article className="flex flex-col gap-8">
      <PageHeading>Sernik wiedeński</PageHeading>
      <div className="flex flex-col gap-3">
        <SectionHeading>Składniki</SectionHeading>
        <ul className="flex flex-col gap-2">
          {cheesecake.ingredients.map((ingredient) => (
            <li key={ingredient}>{ingredient}</li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col gap-3">
        <SectionHeading>Przygotowanie</SectionHeading>
        <ol className="flex list-decimal flex-col gap-5 pl-8 text-instruction">
          {cheesecake.steps.map((step) => (
            <li key={step} className="pl-1">
              {step}
            </li>
          ))}
        </ol>
      </div>
      <p className="text-small text-ink-secondary">{cheesecake.tip}</p>
    </article>
  );
}

function Buttons() {
  const [isSaving, setIsSaving] = useState(false);
  return (
    <Section title="Przyciski">
      <Row>
        <Button icon="add">Dodaj przepis</Button>
        <Button variant="secondary" icon="edit">
          Popraw przepis
        </Button>
        <Button variant="destructive" icon="delete">
          Przenieś do kosza
        </Button>
        <Button variant="destructive-soft" icon="delete">
          Usuń zdjęcie
        </Button>
        <Button variant="text">Anuluj</Button>
        <ButtonLink variant="secondary" icon="recipe" href="/design-system">
          Wszystkie przepisy
        </ButtonLink>
      </Row>
      <Row>
        <Button pending={isSaving} onClick={() => setIsSaving(true)}>
          {isSaving ? "Zapisuję…" : "Zapisz przepis"}
        </Button>
        <Button disabled>Zapisz przepis</Button>
        {isSaving && (
          <Button variant="text" onClick={() => setIsSaving(false)}>
            Przerwij zapisywanie
          </Button>
        )}
      </Row>
      <Row>
        <IconButton icon="back" label="Wstecz" />
        <IconButton icon="edit" label="Popraw" />
        <IconButton icon="delete" label="Do kosza" />
        <RoundButton label="Szukaj">
          <Icon name="search" />
        </RoundButton>
        <RoundButton label="Zamknij" onPhoto>
          <Icon name="close" />
        </RoundButton>
        <FavouriteToggle title="Makowiec" initially />
      </Row>
    </Section>
  );
}

function Fields() {
  const [search, setSearch] = useState("pierogi");
  return (
    <Section title="Pola do wypełnienia">
      <SearchInput
        label="Szukaj przepisu"
        hint="Na przykład: sernik albo grzyby"
        value={search}
        onChange={setSearch}
      />
      <TextInput label="Nazwa przepisu" defaultValue="Szarlotka babci" />
      <TextInput
        label="Nazwa nowego przepisu"
        error="Wpisz nazwę, na przykład „Zupa pomidorowa”."
      />
      <Select label="Kategoria" defaultValue={categories[2]}>
        {categories.map((category) => (
          <option key={category}>{category}</option>
        ))}
      </Select>
      <TextArea
        label="Moje notatki"
        hint="Widzisz je tylko Ty."
        optional
        defaultValue="Mama dodawała do ciasta łyżkę śmietany."
      />
      <TextInput label="Źródło przepisu" defaultValue="Zeszyt babci Heleny" disabled />
    </Section>
  );
}

function Choices() {
  const [order, setOrder] = useState<"newest" | "name" | null>("newest");
  const [place, setPlace] = useState<"camera" | "gallery" | null>(null);
  return (
    <Section title="Wybór">
      <div>
        {cheesecake.ingredients.slice(0, 3).map((ingredient, index) => (
          <Checkbox key={ingredient} label={ingredient} defaultChecked={index === 0} />
        ))}
        <Checkbox label="Tego nie można teraz zmienić" disabled />
      </div>
      <RadioGroup
        legend="Kolejność przepisów"
        value={order}
        onChange={setOrder}
        options={[
          { value: "newest", label: "Najnowsze na początku" },
          { value: "name", label: "Według nazwy", description: "Od A do Ż" },
        ]}
      />
      <RadioGroup
        legend="Skąd wziąć zdjęcie?"
        error="Wybierz jedną możliwość."
        value={place}
        onChange={setPlace}
        options={[
          { value: "camera", label: "Zrób zdjęcie" },
          { value: "gallery", label: "Wybierz z telefonu" },
        ]}
      />
      <div>
        <Switch
          label="Nie wygaszaj ekranu"
          description="Ekran świeci się, gdy przepis jest otwarty."
          defaultChecked
        />
        <Switch label="Pokazuj tylko ulubione" />
      </div>
    </Section>
  );
}

function Chips() {
  const [selected, setSelected] = useState(["Ciasta i desery"]);
  const [recipeTags, setRecipeTags] = useState(tags);
  return (
    <Section title="Filtry i etykiety">
      <ChipList label="Kategorie">
        {categories.map((category) => (
          <FilterChip
            key={category}
            selected={selected.includes(category)}
            onToggle={() =>
              setSelected(
                selected.includes(category)
                  ? selected.filter((item) => item !== category)
                  : [...selected, category],
              )
            }
          >
            {category}
          </FilterChip>
        ))}
      </ChipList>
      <ChipList label="Etykiety">
        {tags.map((tag) => (
          <TagChip key={tag}>{tag}</TagChip>
        ))}
      </ChipList>
      <ChipList label="Etykiety do zmiany">
        {recipeTags.map((tag) => (
          <TagChip
            key={tag}
            onRemove={() => setRecipeTags(recipeTags.filter((item) => item !== tag))}
          >
            {tag}
          </TagChip>
        ))}
      </ChipList>
    </Section>
  );
}

function Windows() {
  const showToast = useToast();
  const [open, setOpen] = useState<"dialog" | "sheet" | "confirm" | null>(null);
  const close = () => setOpen(null);
  return (
    <Section title="Okna i powiadomienia">
      <Row>
        <Button variant="secondary" onClick={() => setOpen("dialog")}>
          Nowa etykieta
        </Button>
        <Button variant="secondary" onClick={() => setOpen("sheet")}>
          Ustaw wygląd
        </Button>
        <Button variant="secondary" onClick={() => setOpen("confirm")}>
          Usuń szarlotkę
        </Button>
        <Button
          variant="secondary"
          onClick={() => showToast({ message: "Przepis zapisany." })}
        >
          Pokaż powiadomienie
        </Button>
      </Row>

      <Dialog
        open={open === "dialog"}
        onClose={close}
        title="Nowa etykieta"
        actions={
          <>
            <Button
              onClick={() => {
                close();
                showToast({ message: "Etykieta dodana." });
              }}
            >
              Dodaj etykietę
            </Button>
            <Button variant="secondary" onClick={close}>
              Anuluj
            </Button>
          </>
        }
      >
        <TextInput label="Nazwa etykiety" hint="Na przykład: Wielkanoc" />
      </Dialog>

      <BottomSheet
        open={open === "sheet"}
        onClose={close}
        title="Wygląd i wielkość tekstu"
      >
        <DisplaySettings />
      </BottomSheet>

      <ConfirmDialog
        open={open === "confirm"}
        onClose={close}
        title="Przenieść „Szarlotka babci” do kosza?"
        confirmLabel="Przenieś do kosza"
        cancelLabel="Zostaw przepis"
        destructive
        onConfirm={() => {
          close();
          showToast({
            message: "Szarlotka babci jest w koszu.",
            action: {
              label: "Cofnij",
              onPress: () => showToast({ message: "Przepis przywrócony." }),
            },
          });
        }}
      >
        Przez 30 dni możesz przywrócić ten przepis.
      </ConfirmDialog>
    </Section>
  );
}

function Messages() {
  const [hasError, setHasError] = useState(true);
  return (
    <Section title="Błędy">
      {hasError ? (
        <ErrorMessage
          title="Nie udało się zapisać przepisu"
          action={
            <Button icon="retry" onClick={() => setHasError(false)}>
              Spróbuj ponownie
            </Button>
          }
        >
          Brak połączenia. Tekst jest nadal na ekranie. Sprawdź internet i spróbuj
          ponownie.
        </ErrorMessage>
      ) : (
        <Button variant="secondary" onClick={() => setHasError(true)}>
          Pokaż błąd
        </Button>
      )}
    </Section>
  );
}
