"use client";

import { type ComponentProps, type ReactNode, useEffect, useId, useRef } from "react";
import { IconButton } from "./button";
import { Icon } from "./icon";

type FieldTexts = {
  label: string;
  /**
   * For a search, whose picture and placeholder say what it is, and for fields whose heading
   * is right above them, such as the ingredients.
   */
  labelHidden?: boolean;
  /** Help that stays visible, unlike a placeholder. */
  hint?: string;
  /** What is wrong and how to fix it. */
  error?: string;
  /** Adds "(nieobowiązkowe)" to the label. */
  optional?: boolean;
};

type ControlProps = {
  id: string;
  "aria-describedby": string | undefined;
  "aria-invalid": true | undefined;
};

function Field({
  label,
  labelHidden = false,
  hint,
  error,
  optional,
  children,
}: FieldTexts & { children: (control: ControlProps) => ReactNode }) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(" ");

  return (
    <div className="flex flex-col gap-2">
      <label
        htmlFor={id}
        className={labelHidden ? "sr-only" : "text-control font-medium"}
      >
        {label}
        {optional && (
          <span className="font-normal text-ink-secondary"> (nieobowiązkowe)</span>
        )}
      </label>
      {hint && (
        <p id={hintId} className="text-small text-ink-secondary">
          {hint}
        </p>
      )}
      {children({
        id,
        "aria-describedby": describedBy || undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  );
}

export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} className="flex items-start gap-2 text-control font-medium text-danger">
      <Icon name="error" />
      {children}
    </p>
  );
}

const CONTROL =
  "w-full min-w-0 border border-border bg-surface-elevated text-control text-ink transition-colors placeholder:text-ink-muted focus-visible:border-accent focus-visible:outline-offset-0 aria-invalid:border-danger disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-ink-muted";

type NativeProps<Tag extends "input" | "textarea" | "select"> = FieldTexts &
  Omit<ComponentProps<Tag>, keyof ControlProps | "className" | "style">;

export function TextInput({
  label,
  hint,
  error,
  optional,
  ...props
}: NativeProps<"input">) {
  return (
    <Field {...{ label, hint, error, optional }}>
      {(control) => (
        <input
          type="text"
          {...props}
          {...control}
          className={`${CONTROL} min-h-13 rounded-control px-4 py-2`}
        />
      )}
    </Field>
  );
}

/**
 * Makes a text area as high as its text, so that nothing scrolls inside. Current browsers do
 * this with `field-sizing` in the CSS. This is for the others, and does nothing elsewhere.
 */
function useFittingHeight() {
  const element = useRef<HTMLTextAreaElement>(null);

  function fit() {
    const area = element.current;
    if (!area || typeof ResizeObserver === "undefined") return;
    if (CSS.supports("field-sizing", "content")) return;
    area.style.height = "auto";
    // Zero while the area is inside a closed section.
    if (area.scrollHeight === 0) return;
    area.style.height = `${area.scrollHeight + area.offsetHeight - area.clientHeight}px`;
  }

  useEffect(fit);
  // The width and the text size can change too, and a section can open.
  useEffect(() => {
    if (!element.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(element.current);
    return () => observer.disconnect();
  }, []);

  return { element, fit };
}

type TextAreaProps = Omit<NativeProps<"textarea">, "ref"> & {
  /** Starts with the height of one line, for an entry in a list. */
  compact?: boolean;
  /** For a whole text: takes much of the screen from the start. */
  large?: boolean;
  /** A control inside the field, in its upper right corner: an X that removes it. */
  corner?: ReactNode;
};

/** Grows with its text. */
export function TextArea({
  label,
  labelHidden,
  hint,
  error,
  optional,
  compact = false,
  large = false,
  corner,
  onInput,
  ...props
}: TextAreaProps) {
  const { element, fit } = useFittingHeight();
  return (
    <Field {...{ label, labelHidden, hint, error, optional }}>
      {(control) => (
        <div className="relative flex">
          <textarea
            rows={compact ? 1 : 4}
            {...props}
            {...control}
            ref={element}
            onInput={(event) => {
              fit();
              onInput?.(event);
            }}
            className={`${CONTROL} field-sizing-content resize-none rounded-control px-4 py-3 leading-normal ${compact ? "min-h-13" : large ? "min-h-[max(12rem,40dvh)]" : "min-h-36"} ${corner ? "pr-14" : ""}`}
          />
          {corner && <span className="absolute top-0.5 right-0.5">{corner}</span>}
        </div>
      )}
    </Field>
  );
}

/** The browser's own list, because it is familiar and easy to use on a phone. */
export function Select({
  label,
  hint,
  error,
  optional,
  ...props
}: NativeProps<"select">) {
  return (
    <Field {...{ label, hint, error, optional }}>
      {(control) => (
        <div className="relative">
          <select
            {...props}
            {...control}
            className={`${CONTROL} min-h-13 cursor-pointer appearance-none truncate rounded-control py-2 pr-14 pl-4`}
          />
          <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center">
            <Icon name="expand" />
          </span>
        </div>
      )}
    </Field>
  );
}

type SearchInputProps = Omit<
  NativeProps<"input">,
  "type" | "value" | "defaultValue" | "onChange" | "ref"
> & {
  value: string;
  onChange: (value: string) => void;
  /** A round control inside the field, on the left, such as the one that opens the filters. */
  leading?: ReactNode;
  /** Adds a round button on the right that submits the form around the field. */
  submitLabel?: string;
};

/** With `role="combobox"` and its attributes, the field can offer suggestions. */
export function SearchInput({
  label,
  labelHidden,
  hint,
  error,
  optional,
  value,
  onChange,
  leading,
  submitLabel,
  ...props
}: SearchInputProps) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <Field {...{ label, labelHidden, hint, error, optional }}>
      {(control) => (
        // The whole pill looks and acts like the field. The outline is around it, too. On a
        // small phone with large text, the words get the place of the round button.
        <div className="@container flex min-h-13.5 items-center rounded-full surface-default bg-surface-elevated has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-accent">
          {leading ?? (
            <span className="pl-5 text-ink-secondary">
              <Icon name="search" />
            </span>
          )}
          <input
            enterKeyHint="search"
            autoComplete="off"
            {...props}
            {...control}
            ref={input}
            type={props.role === "combobox" ? "text" : "search"}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            className="min-h-12 min-w-0 grow appearance-none bg-transparent px-3 text-[max(1rem,16px)] text-ellipsis text-ink outline-none placeholder:text-ink-muted @max-[17rem]:px-1 @min-[22rem]:text-control"
          />
          {value && (
            <IconButton
              icon="close"
              label="Wyczyść wyszukiwanie"
              labelHidden
              onClick={() => {
                onChange("");
                input.current?.focus();
              }}
            />
          )}
          {submitLabel && (
            <button
              type="submit"
              aria-label={submitLabel}
              title={submitLabel}
              className={`mr-0.5 inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full bg-surface-elevated text-ink transition-colors hover:bg-surface-strong focus-visible:-outline-offset-3 ${value ? "@max-[17rem]:hidden" : ""}`}
            >
              <Icon name="search" />
            </button>
          )}
        </div>
      )}
    </Field>
  );
}
