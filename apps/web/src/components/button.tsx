import type { ComponentProps } from "react";

export function Button({ className = "", ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-14 cursor-pointer items-center gap-3 rounded-xl bg-accent px-6 py-3 text-lg font-semibold text-paper hover:bg-accent-strong disabled:cursor-wait disabled:opacity-70 ${className}`}
      {...props}
    />
  );
}
