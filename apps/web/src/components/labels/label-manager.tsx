"use client";

import type { Label } from "@przepisy/shared";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/api/error-messages";
import { type LabelKind, useCategories, useDeleteLabel, useTags } from "@/lib/labels";
import { selectionAddress } from "@/lib/recipe-address";
import { ALL_RECIPES } from "@/lib/recipes";
import { BackButton } from "../shell/back-button";
import { Button, IconButton } from "../ui/button";
import { EmptyState, ErrorMessage, LoadingIndicator } from "../ui/feedback";
import { PageHeading } from "../ui/headings";
import { ConfirmDialog } from "../ui/modal";
import { ReadingColumn } from "../ui/page";
import { useToast } from "../ui/toast";
import { LabelDialog } from "./label-dialog";
import { LABEL_TEXTS, recipeCountText } from "./label-texts";

type Task = { name: "add" } | { name: "rename" | "remove"; label: Label };

/** The page on which categories or tags are browsed, added, renamed and deleted. */
export function LabelManager({ kind }: { kind: LabelKind }) {
  const texts = LABEL_TEXTS[kind];
  const showToast = useToast();
  const remove = useDeleteLabel(kind);
  const [task, setTask] = useState<Task | null>(null);
  const [addedId, setAddedId] = useState<string>();
  const heading = useRef<HTMLDivElement>(null);
  const hasRemoved = useRef(false);

  // The button that opened the question has left together with its row. The heading can only
  // take the focus once the dialog has closed.
  useEffect(() => {
    if (task || !hasRemoved.current) return;
    hasRemoved.current = false;
    heading.current?.focus({ preventScroll: true });
  }, [task]);

  function finish(message: string) {
    setTask(null);
    showToast({ message });
  }

  function open(task: Task) {
    remove.reset();
    setTask(task);
  }

  function handleRemove(label: Label) {
    remove.mutate(label, {
      onSuccess: () => {
        hasRemoved.current = true;
        finish(texts.removed(label.name));
      },
    });
  }

  const List = kind === "category" ? CategoryList : TagList;
  const removing = task?.name === "remove" ? task.label : null;

  return (
    <ReadingColumn>
      <BackButton fallback="/wiecej" />
      <div ref={heading} tabIndex={-1} className="outline-none">
        <PageHeading>{texts.heading}</PageHeading>
      </div>
      <p className="mt-4 mb-6">{texts.intro}</p>
      <div className="mb-6">
        <Button icon="add" onClick={() => open({ name: "add" })}>
          {texts.newLabel}
        </Button>
      </div>
      {/* The space below lets the last row move out from under a notification. */}
      <div className="pb-32">
        <List addedId={addedId} onTask={open} />
      </div>

      <LabelDialog
        kind={kind}
        open={task?.name === "add" || task?.name === "rename"}
        label={task?.name === "rename" ? task.label : undefined}
        onClose={() => setTask(null)}
        onSaved={({ id, name }) => {
          const isNew = task?.name === "add";
          setAddedId(isNew ? id : undefined);
          finish(isNew ? texts.added(name) : texts.renamed);
        }}
      />
      <ConfirmDialog
        open={removing !== null}
        onClose={() => {
          if (!remove.isPending) setTask(null);
        }}
        title={texts.question(removing?.name ?? "")}
        confirmLabel={remove.isPending ? "Usuwam…" : texts.remove}
        cancelLabel={texts.keep}
        destructive
        pending={remove.isPending}
        error={remove.isError ? errorMessage(remove.error) : undefined}
        onConfirm={() => removing && handleRemove(removing)}
      >
        Przepisy pozostaną w Twojej książce kucharskiej.
      </ConfirmDialog>
    </ReadingColumn>
  );
}

type ListProps = {
  /** The one that was added last, to bring it into view. */
  addedId?: string;
  onTask: (task: Task) => void;
};

function CategoryList(props: ListProps) {
  return <Labels kind="category" query={useCategories()} {...props} />;
}

function TagList(props: ListProps) {
  return <Labels kind="tag" query={useTags()} {...props} />;
}

type LabelsProps = ListProps & {
  kind: LabelKind;
  query: {
    data?: (Label & { recipeCount?: number })[];
    error: Error | null;
    isFetching: boolean;
    refetch: () => Promise<unknown>;
  };
};

function Labels({ kind, query, addedId, onTask }: LabelsProps) {
  const texts = LABEL_TEXTS[kind];
  const list = useRef<HTMLUListElement>(null);

  // A new category is the last one, far below the button that has added it.
  const hasAdded = query.data?.some(({ id }) => id === addedId);
  useEffect(() => {
    if (!hasAdded) return;
    list.current
      ?.querySelector(`[data-label="${addedId}"]`)
      ?.scrollIntoView({ block: "center" });
  }, [addedId, hasAdded]);

  if (!query.data) {
    if (!query.error) return <LoadingIndicator>{texts.loading}</LoadingIndicator>;
    return (
      <ErrorMessage
        title={texts.loadingFailed}
        action={
          <Button
            variant="secondary"
            icon="retry"
            pending={query.isFetching}
            onClick={() => void query.refetch()}
          >
            Spróbuj ponownie
          </Button>
        }
      >
        {errorMessage(query.error)}
      </ErrorMessage>
    );
  }
  if (query.data.length === 0) {
    return <EmptyState title={texts.empty.title}>{texts.empty.text}</EmptyState>;
  }
  return (
    <ul
      ref={list}
      aria-label={texts.heading}
      className="divide-y divide-border overflow-hidden rounded-control border border-border bg-surface"
    >
      {query.data.map((label) => (
        // With larger text, the buttons go below the name.
        <li
          key={label.id}
          data-label={label.id}
          className="flex flex-wrap items-center justify-end gap-x-2 p-2"
        >
          <div className="min-w-0 grow basis-40">
            <LabelName {...label} />
          </div>
          <div className="flex">
            <IconButton
              icon="edit"
              label="Zmień"
              about={label.name}
              onClick={() => onTask({ name: "rename", label })}
            />
            <IconButton
              icon="delete"
              label="Usuń"
              about={label.name}
              onClick={() => onTask({ name: "remove", label })}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Leads to the recipes of a category, unless there are none. */
function LabelName({ id, name, recipeCount }: Label & { recipeCount?: number }) {
  const count = recipeCount !== undefined && (
    <span className="block text-secondary text-text-secondary">
      {recipeCountText(recipeCount)}
    </span>
  );
  if (!recipeCount) {
    return (
      <p className="px-3 py-2">
        <span className="font-bold">{name}</span>
        {count}
      </p>
    );
  }
  return (
    <Link
      href={selectionAddress({ ...ALL_RECIPES, categoryIds: [id] })}
      className="flex min-h-14 items-center rounded-control px-3 py-2 transition-colors hover:bg-soft focus-visible:-outline-offset-3"
    >
      <span className="min-w-0">
        <span className="font-bold text-primary underline decoration-2 underline-offset-4">
          {name}
        </span>{" "}
        {count}
      </span>
    </Link>
  );
}
