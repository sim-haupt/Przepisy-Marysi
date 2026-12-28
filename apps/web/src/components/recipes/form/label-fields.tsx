"use client";

import { normalizeName, RECIPE_LIMITS } from "@przepisy/shared";
import { errorMessage } from "@/lib/api/error-messages";
import { type RecipeForm, withTag } from "@/lib/recipe-form";
import { useCategories, useTags } from "@/lib/recipes";
import { Button } from "../../ui/button";
import { ChipList, FilterChip } from "../../ui/chips";
import { ErrorMessage, LoadingIndicator } from "../../ui/feedback";
import { TextInput } from "../../ui/field";

type LabelFieldProps = {
  form: RecipeForm;
  onChange: (change: (form: RecipeForm) => RecipeForm) => void;
};

const isSame = (a: string, b: string) => normalizeName(a) === normalizeName(b);

const toggled = (list: string[], item: string) =>
  list.includes(item) ? list.filter((other) => other !== item) : [...list, item];

export function CategoryField({ form, onChange }: LabelFieldProps) {
  const { data, error, isFetching, refetch } = useCategories();
  if (!data) {
    if (!error) return <LoadingIndicator>Wczytuję kategorie…</LoadingIndicator>;
    return (
      <ErrorMessage
        action={
          <Button
            variant="secondary"
            icon="retry"
            pending={isFetching}
            onClick={() => void refetch()}
          >
            Spróbuj ponownie
          </Button>
        }
      >
        {errorMessage(error)}
      </ErrorMessage>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <p>Wybierz jedną lub kilka kategorii.</p>
      <ChipList label="Kategorie">
        {data.categories.map(({ id, name }) => (
          <FilterChip
            key={id}
            selected={form.categoryIds.includes(id)}
            onToggle={() =>
              onChange((form) => ({
                ...form,
                categoryIds: toggled(form.categoryIds, id),
              }))
            }
          >
            {name}
          </FilterChip>
        ))}
      </ChipList>
    </div>
  );
}

/** Existing tags to choose from, and a field for a new one. */
export function TagField({ form, onChange }: LabelFieldProps) {
  // Without a connection, new tags can still be typed.
  const known = useTags().data?.tags.map(({ name }) => name) ?? [];
  const isChosen = (tag: string) => form.tags.some((other) => isSame(other, tag));
  const added = form.tags.filter((tag) => !known.some((other) => isSame(other, tag)));
  const shown = [...known, ...added];
  const add = () => onChange((form) => withTag(form, known));

  return (
    <div className="flex flex-col gap-4">
      {shown.length > 0 && (
        <ChipList label="Tagi">
          {shown.map((tag) => (
            <FilterChip
              key={tag}
              selected={isChosen(tag)}
              onToggle={() =>
                onChange((form) => ({
                  ...form,
                  tags: isChosen(tag)
                    ? form.tags.filter((other) => !isSame(other, tag))
                    : [...form.tags, tag],
                }))
              }
            >
              {tag}
            </FilterChip>
          ))}
        </ChipList>
      )}
      <TextInput
        label="Nowy tag"
        hint="Na przykład: Wigilia albo Od babci"
        maxLength={RECIPE_LIMITS.tag}
        enterKeyHint="done"
        value={form.newTag}
        onChange={({ target }) => {
          const newTag = target.value;
          onChange((form) => ({ ...form, newTag }));
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          add();
        }}
      />
      <div>
        <Button variant="secondary" icon="add" onClick={add}>
          Dodaj tag
        </Button>
      </div>
    </div>
  );
}
