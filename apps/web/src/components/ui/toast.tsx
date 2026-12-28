"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Icon } from "./icon";

type ToastContent = {
  /** What has just happened: "Przepis zapisany". */
  message: string;
  /** Usually "Cofnij". A toast with an action stays until it is closed. */
  action?: { label: string; onPress: () => void };
};

const VISIBLE_FOR_MS = 8_000;

const ToastContext = createContext<((toast: ToastContent | null) => void) | null>(null);

/**
 * Returns a function that shows a toast. Only for good news: errors use `ErrorMessage`. Null
 * takes the toast away, for example when its "Cofnij" can no longer do anything.
 */
export function useToast() {
  const show = useContext(ToastContext);
  if (!show) throw new Error("useToast needs a ToastProvider");
  return show;
}

const BUTTON =
  "min-h-12 cursor-pointer rounded-full px-4 text-control font-medium underline decoration-1 underline-offset-4 focus-visible:-outline-offset-3 focus-visible:outline-current";

/** Shows one toast at a time, at the bottom of the screen. A new one replaces the last. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<(ToastContent & { id: number }) | null>(null);
  const [isHeld, setIsHeld] = useState(false);
  const lastId = useRef(0);
  const focusBefore = useRef<HTMLElement | null>(null);

  const show = useCallback((content: ToastContent | null) => {
    lastId.current += 1;
    setIsHeld(false);
    setToast(content && { ...content, id: lastId.current });
  }, []);

  // The time starts again when the pointer or the focus leaves.
  useEffect(() => {
    if (!toast || toast.action || isHeld) return;
    const timer = setTimeout(() => setToast(null), VISIBLE_FOR_MS);
    return () => clearTimeout(timer);
  }, [toast, isHeld]);

  function close() {
    setToast(null);
    setIsHeld(false);
    focusBefore.current?.focus();
    focusBefore.current = null;
  }

  return (
    <ToastContext value={show}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--navigation-height,0px)+var(--action-bar-height,0px))] z-20 flex justify-center px-4 pt-4 pb-3">
        {/* These only pause the timer. Nothing here is an action. */}
        {/* eslint-disable-next-line jsx-a11y-x/no-static-element-interactions */}
        <div
          data-toast={toast ? "" : undefined}
          onPointerEnter={() => setIsHeld(true)}
          onPointerLeave={() => setIsHeld(false)}
          onFocus={(event) => {
            setIsHeld(true);
            const from = event.relatedTarget;
            if (from instanceof HTMLElement && !event.currentTarget.contains(from)) {
              focusBefore.current = from;
            }
          }}
          onBlur={() => setIsHeld(false)}
          className={
            toast
              ? "pointer-events-auto flex w-full max-w-lg flex-wrap items-center justify-end gap-x-1 rounded-tile bg-navigation p-1.5 text-control text-navigation-text shadow-floating motion-safe:animate-appear forced-colors:border-2"
              : undefined
          }
        >
          {/* Always on the page, because screen readers miss a region that has just appeared. */}
          <div role="status" className="min-w-0 grow">
            {toast && (
              <p key={toast.id} className="flex items-start gap-3 px-3 py-2.5">
                <span className="mt-0.5">
                  <Icon name="success" />
                </span>
                {toast.message}
              </p>
            )}
          </div>
          {toast?.action && (
            <button
              type="button"
              className={BUTTON}
              onClick={() => {
                // The action comes last, because it can show a toast of its own.
                close();
                toast.action?.onPress();
              }}
            >
              {toast.action.label}
            </button>
          )}
          {toast && (
            <button type="button" className={BUTTON} onClick={close}>
              Zamknij
            </button>
          )}
        </div>
      </div>
    </ToastContext>
  );
}
