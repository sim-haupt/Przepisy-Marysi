"use client";

import { type ComponentProps, type ReactNode, useEffect, useId, useRef } from "react";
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
      <label htmlFor={id} className={labelHidden ? "sr-only" : "text-label font-bold"}>
        {label}
        {optional && (
          <span className="font-normal text-text-secondary"> (nieobowiązkowe)</span>
        )}
      </label>
      {hint && (
        <p id={hintId} className="text-secondary text-text-secondary">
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
    <p id={id} className="flex items-start gap-2 text-label font-bold text-destructive">
      <Icon name="error" />
      {children}
    </p>
  );
}

const CONTROL =
  "w-full min-w-0 rounded-control border-2 border-control bg-surface text-body text-text placeholder:text-text-secondary aria-invalid:border-destructive disabled:cursor-not-allowed disabled:border-dashed disabled:bg-background disabled:text-text-secondary";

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
          className={`${CONTROL} min-h-14 px-4 py-2`}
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
            className={`${CONTROL} field-sizing-content resize-none px-4 py-3 ${compact ? "min-h-14" : large ? "min-h-[max(12rem,40dvh)]" : "min-h-36"} ${corner ? "pr-14" : ""}`}
          />
          {corner && <span className="absolute top-1 right-1">{corner}</span>}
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
            className={`${CONTROL} min-h-14 cursor-pointer appearance-none truncate py-2 pr-14 pl-4`}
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
  ...props
}: SearchInputProps) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <Field {...{ label, labelHidden, hint, error, optional }}>
      {(control) => (
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-text-secondary">
            <Icon name="search" />
          </span>
          <input
            enterKeyHint="search"
            autoComplete="off"
            {...props}
            {...control}
            ref={input}
            type={props.role === "combobox" ? "text" : "search"}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            className={`${CONTROL} min-h-16 appearance-none py-2 pl-12 text-ellipsis ${value ? "pr-17" : "pr-3"}`}
          />
          {value && (
            <span className="absolute inset-y-0 right-1 flex items-center">
              <button
                type="button"
                aria-label="Wyczyść wyszukiwanie"
                onClick={() => {
                  onChange("");
                  input.current?.focus();
                }}
                className="inline-flex size-14 cursor-pointer items-center justify-center rounded-control text-primary transition-colors hover:bg-soft focus-visible:-outline-offset-3"
              >
                <Icon name="close" size="large" />
              </button>
            </span>
          )}
        </div>
      )}
    </Field>
  );
}
