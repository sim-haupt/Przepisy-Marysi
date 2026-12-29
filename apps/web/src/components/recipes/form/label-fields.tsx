"use client";

import { type Label, normalizeName, RECIPE_LIMITS } from "@przepisy/shared";
import { useRef, useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { useCategories, useTags } from "@/lib/labels";
import { type RecipeForm, suggestTags, withTag } from "@/lib/recipe-form";
import { LabelDialog } from "../../labels/label-dialog";
import { Button } from "../../ui/button";
import { CategoryEmoji } from "../../ui/category-emoji";
import { ChipList, FilterChip, SuggestionChip, TagChip } from "../../ui/chips";
import { ErrorMessage, LoadingIndicator } from "../../ui/feedback";
import { TextInput } from "../../ui/field";
import { useToast } from "../../ui/toast";

type LabelFieldProps = {
  form: RecipeForm;
  onChange: (change: (form: RecipeForm) => RecipeForm) => void;
};

const isSame = (a: string, b: string) => normalizeName(a) === normalizeName(b);

const toggled = (list: string[], item: string) =>
  list.includes(item) ? list.filter((other) => other !== item) : [...list, item];

export function CategoryField({ form, onChange }: LabelFieldProps) {
  const { data, error, isFetching, refetch } = useCategories();
  const [isAdding, setIsAdding] = useState(false);
  const showToast = useToast();

  function choose({ id, name }: Label, isNew: boolean) {
    setIsAdding(false);
    onChange((form) => ({
      ...form,
      categoryIds: [...new Set([...form.categoryIds, id])],
    }));
    showToast({
      message: isNew
        ? `Kategoria „${name}” została dodana i wybrana.`
        : `Masz już kategorię „${name}”. Została wybrana.`,
    });
  }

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
        {data.map(({ id, name }) => (
          <FilterChip
            key={id}
            picture={<CategoryEmoji name={name} />}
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
      <div>
        <Button variant="secondary" icon="add" onClick={() => setIsAdding(true)}>
          Nowa kategoria
        </Button>
      </div>
      <LabelDialog
        kind="category"
        open={isAdding}
        onClose={() => setIsAdding(false)}
        onSaved={(category) => choose(category, true)}
        onExisting={(category) => choose(category, false)}
      />
    </div>
  );
}

/** The tags of the recipe, and a field that suggests existing ones while a new one is typed. */
export function TagField({ form, onChange }: LabelFieldProps) {
  // Without a connection, new tags can still be typed.
  const known = useTags().data?.map(({ name }) => name) ?? [];
  const suggestions = suggestTags(form, known);
  const [announcement, setAnnouncement] = useState("");
  const chosen = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLDivElement>(null);

  function add(newTag: string) {
    if (!newTag.trim()) {
      field.current?.querySelector("input")?.focus();
      return;
    }
    onChange((form) => withTag({ ...form, newTag }, known));
    setAnnouncement(`Dodano tag: ${newTag.trim()}.`);
  }

  function remove(tag: string) {
    onChange((form) => ({
      ...form,
      tags: form.tags.filter((other) => !isSame(other, tag)),
    }));
    setAnnouncement(`Usunięto tag: ${tag}.`);
    leavePressedButton();
  }

  /** The pressed button disappears. Focusing the field would open the keyboard of a phone. */
  const leavePressedButton = () => chosen.current?.focus({ preventScroll: true });

  return (
    <div className="flex flex-col gap-5">
      <div
        ref={chosen}
        role="group"
        aria-label="Wybrane tagi"
        tabIndex={-1}
        className="outline-none"
      >
        {form.tags.length > 0 ? (
          <ChipList label="Tagi przepisu">
            {form.tags.map((tag) => (
              <TagChip key={tag} onRemove={() => remove(tag)}>
                {tag}
              </TagChip>
            ))}
          </ChipList>
        ) : (
          <p>Ten przepis nie ma jeszcze tagów.</p>
        )}
      </div>
      <div ref={field}>
        <TextInput
          label="Nowy tag"
          hint="Na przykład: Wigilia albo Od babci"
          autoComplete="off"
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
            add(form.newTag);
          }}
        />
      </div>
      {suggestions.length > 0 && (
        <div className="flex flex-col gap-3">
          <p>Tagi, które już masz:</p>
          <ChipList label="Podpowiedzi tagów">
            {suggestions.map((tag) => (
              <SuggestionChip
                key={tag}
                onChoose={() => {
                  add(tag);
                  leavePressedButton();
                }}
              >
                {tag}
              </SuggestionChip>
            ))}
          </ChipList>
        </div>
      )}
      <div>
        <Button variant="secondary" icon="add" onClick={() => add(form.newTag)}>
          Dodaj tag
        </Button>
      </div>
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
