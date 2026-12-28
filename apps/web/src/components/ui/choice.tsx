"use client";

import { type ComponentProps, type ReactNode, useId } from "react";
import { FieldError } from "./field";
import { Icon, type IconName } from "./icon";

type InputProps = Omit<
  ComponentProps<"input">,
  "type" | "id" | "className" | "style" | "children" | "aria-describedby"
>;

type ChoiceTexts = { label: ReactNode; description?: string };

/* The whole row is the target, not only the small mark. */
const ROW =
  "flex min-h-14 cursor-pointer items-start gap-4 rounded-control px-3 py-3.5 has-disabled:cursor-not-allowed has-disabled:text-text-secondary";

/* In Windows high contrast mode the browser draws its own control again. */
const MARK =
  "peer col-start-1 row-start-1 size-7 cursor-[inherit] appearance-none border-2 border-control bg-surface checked:border-primary checked:bg-primary disabled:border-dashed forced-colors:appearance-auto";

function Texts({ label, description, id }: ChoiceTexts & { id: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block">{label}</span>
      {description && (
        <span id={id} className="block text-secondary text-text-secondary">
          {description}
        </span>
      )}
    </span>
  );
}

export function Checkbox({ label, description, ...props }: ChoiceTexts & InputProps) {
  const id = useId();
  return (
    <label className={ROW}>
      <span className="grid shrink-0 place-items-center">
        <input
          {...props}
          type="checkbox"
          aria-describedby={description ? id : undefined}
          className={`${MARK} rounded-mark`}
        />
        <span className="pointer-events-none invisible col-start-1 row-start-1 text-on-primary peer-checked:visible forced-colors:hidden">
          <Icon name="check" />
        </span>
      </span>
      <Texts id={id} label={label} description={description} />
    </label>
  );
}

/** Takes effect at once. For something that is saved later, use a checkbox. */
export function Switch({ label, description, ...props }: ChoiceTexts & InputProps) {
  const id = useId();
  return (
    <label className={ROW}>
      <Texts id={id} label={label} description={description} />
      <span className="grid shrink-0 items-center">
        <input
          {...props}
          type="checkbox"
          role="switch"
          aria-describedby={description ? id : undefined}
          className="peer col-start-1 row-start-1 h-8 w-15 cursor-[inherit] appearance-none rounded-full border-2 border-control bg-surface transition-colors checked:border-primary checked:bg-primary disabled:border-dashed forced-colors:appearance-auto"
        />
        <span className="pointer-events-none col-start-1 row-start-1 ml-1.5 flex size-5 items-center justify-center rounded-full bg-control text-transparent transition-transform peer-checked:translate-x-7 peer-checked:bg-on-primary peer-checked:text-primary forced-colors:hidden">
          <Icon name="check" size="small" />
        </span>
      </span>
    </label>
  );
}

type RadioGroupProps<Value extends string> = {
  legend: string;
  hint?: string;
  error?: string;
  options: readonly {
    value: Value;
    label: string;
    description?: string;
    icon?: IconName;
  }[];
  /** Null while nothing is chosen. */
  value: Value | null;
  onChange: (value: Value) => void;
};

export function RadioGroup<Value extends string>({
  legend,
  hint,
  error,
  options,
  value,
  onChange,
}: RadioGroupProps<Value>) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`]
    .filter(Boolean)
    .join(" ");

  return (
    <fieldset aria-describedby={describedBy || undefined} className="min-w-0">
      <legend className="mb-2 text-label font-bold">{legend}</legend>
      {hint && (
        <p id={`${id}-hint`} className="mb-2 text-secondary text-text-secondary">
          {hint}
        </p>
      )}
      <div className="flex flex-col gap-1 rounded-control border border-border bg-surface p-1">
        {options.map((option) => (
          <label
            key={option.value}
            className={`${ROW} rounded-[0.75rem] has-checked:bg-soft`}
          >
            <span className="grid shrink-0 place-items-center">
              <input
                type="radio"
                name={id}
                value={option.value}
                checked={option.value === value}
                onChange={() => onChange(option.value)}
                aria-describedby={
                  option.description ? `${id}-${option.value}` : undefined
                }
                className={`${MARK} rounded-full`}
              />
              <span className="pointer-events-none invisible col-start-1 row-start-1 size-2.5 rounded-full bg-on-primary peer-checked:visible forced-colors:hidden" />
            </span>
            <Texts
              id={`${id}-${option.value}`}
              label={option.label}
              description={option.description}
            />
            {option.icon && <Icon name={option.icon} size="large" />}
          </label>
        ))}
      </div>
      {error && (
        <div className="mt-2">
          <FieldError id={`${id}-error`}>{error}</FieldError>
        </div>
      )}
    </fieldset>
  );
}
