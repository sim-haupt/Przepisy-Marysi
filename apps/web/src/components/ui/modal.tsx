"use client";

import { type ReactNode, useEffect, useEffectEvent, useId, useRef } from "react";
import { Button, RoundButton } from "./button";
import { FieldError } from "./field";
import { Icon } from "./icon";

type ModalProps = {
  open: boolean;
  /** Called for every way of closing: a button, Escape or the back gesture on a phone. */
  onClose: () => void;
  title: string;
  children?: ReactNode;
};

/*
 * Built on the <dialog> element. The browser keeps the focus inside, hides the page behind
 * from screen readers and returns the focus to where it was.
 */
function Modal({
  open,
  onClose,
  title,
  children,
  role,
  className,
  closeOnBackdrop = false,
  header,
  describedByContent = false,
  fillsScreen = false,
}: ModalProps & {
  role?: "alertdialog";
  className: string;
  closeOnBackdrop?: boolean;
  header?: ReactNode;
  describedByContent?: boolean;
  /** The content takes the height that is left, instead of growing. */
  fillsScreen?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const handleClose = useEffectEvent(onClose);

  useEffect(() => {
    const element = dialog.current;
    if (!open || !element) return;

    element.showModal();
    // Start at the title, so that a screen reader reads from the top. A dialog can choose
    // another place: the button that changes nothing, or its only field.
    const start =
      element.querySelector<HTMLElement>("[data-initial-focus] :is(input, button)") ??
      element.querySelector<HTMLElement>("[data-dialog-title]");
    start?.focus();

    function handleCancel(event: Event) {
      // A window for choosing files sends the same event through the dialog.
      if (event.target !== element) return;
      event.preventDefault();
      handleClose();
    }
    function handleNativeClose() {
      // Some browsers close a dialog without asking first.
      if (!element!.open) handleClose();
    }
    function handleClick(event: MouseEvent) {
      if (closeOnBackdrop && event.target === element) handleClose();
    }
    element.addEventListener("cancel", handleCancel);
    element.addEventListener("close", handleNativeClose);
    element.addEventListener("click", handleClick);
    return () => {
      element.removeEventListener("cancel", handleCancel);
      element.removeEventListener("close", handleNativeClose);
      element.removeEventListener("click", handleClick);
      element.close();
    };
  }, [open, closeOnBackdrop]);

  return (
    <dialog
      ref={dialog}
      role={role}
      aria-labelledby={`${id}-title`}
      aria-describedby={describedByContent ? `${id}-content` : undefined}
      className={`flex-col overflow-hidden surface-panel text-ink backdrop:bg-overlay open:flex forced-colors:border-2 ${className}`}
    >
      {open && (
        <>
          {/* Only the content below scrolls. The title and the way out stay in sight. */}
          <div
            className={`flex shrink-0 items-center justify-between gap-4 ${fillsScreen ? "px-3 pt-3 pb-1" : "px-5 pt-5 pb-3 md:px-6 md:pt-6"}`}
          >
            <h2
              id={`${id}-title`}
              data-dialog-title
              tabIndex={-1}
              className="min-w-0 text-section outline-none"
            >
              {title}
            </h2>
            {header}
          </div>
          <div
            data-dialog-content
            className={`min-h-0 grow overflow-y-auto overscroll-contain ${fillsScreen ? "px-3 pt-1 pb-3" : "px-5 pt-2 pb-5 md:px-6 md:pb-6"}`}
          >
            <div
              id={`${id}-content`}
              className={`flex flex-col ${fillsScreen ? "h-full gap-2" : "gap-5"}`}
            >
              {children}
            </div>
          </div>
        </>
      )}
    </dialog>
  );
}

/* Buttons share a row when both fit and go below each other when the text is larger. */
function Actions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-3 *:grow *:basis-52">{children}</div>;
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <RoundButton label="Zamknij" onClick={onClose}>
      <Icon name="close" />
    </RoundButton>
  );
}

const CENTERED =
  "m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl rounded-panel motion-safe:animate-appear";

/** For a short task. A press beside it does nothing, so that no typed text gets lost. */
export function Dialog({
  actions,
  children,
  ...props
}: ModalProps & { actions?: ReactNode }) {
  return (
    <Modal {...props} className={CENTERED}>
      {children}
      <Actions>
        {actions ?? (
          <Button variant="secondary" onClick={props.onClose}>
            Zamknij
          </Button>
        )}
      </Actions>
    </Modal>
  );
}

/**
 * For choices that take effect at once: close to the thumb on a phone, and in the middle of a
 * larger screen.
 */
export function BottomSheet({ children, ...props }: ModalProps) {
  return (
    <Modal
      {...props}
      closeOnBackdrop
      className="mx-auto mt-auto mb-0 max-h-[calc(100dvh-3rem)] w-full max-w-2xl rounded-t-panel pb-[env(safe-area-inset-bottom)] motion-safe:animate-sheet md:m-auto md:max-h-[calc(100dvh-4rem)] md:rounded-panel md:pb-0 md:motion-safe:animate-appear"
      header={
        <span className="-my-1 -mr-2">
          <CloseButton onClose={props.onClose} />
        </span>
      }
    >
      {children}
    </Modal>
  );
}

/** For looking at one thing as large as possible. Its content fills the height that is left. */
export function FullscreenDialog({ children, ...props }: ModalProps) {
  return (
    <Modal
      {...props}
      fillsScreen
      className="m-0 h-dvh max-h-none w-full max-w-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] motion-safe:animate-appear"
      header={<CloseButton onClose={props.onClose} />}
    >
      {children}
    </Modal>
  );
}

type ConfirmDialogProps = Omit<ModalProps, "children"> & {
  /** What will happen, and whether it can be undone. */
  children: ReactNode;
  /** Name the action: "Przenieś do kosza", never "Tak" or "OK". */
  confirmLabel: string;
  /** Name what stays as it is: "Zostaw przepis". */
  cancelLabel: string;
  onConfirm: () => void;
  destructive?: boolean;
  pending?: boolean;
  /** Why the action has failed. The question stays open. */
  error?: string;
};

/** Asks before something important. The focus starts on the button that changes nothing. */
export function ConfirmDialog({
  children,
  confirmLabel,
  cancelLabel,
  onConfirm,
  destructive = false,
  pending = false,
  error,
  ...props
}: ConfirmDialogProps) {
  return (
    <Modal {...props} role="alertdialog" describedByContent className={CENTERED}>
      <p>{children}</p>
      <div role="alert" className="empty:hidden">
        {error && <FieldError>{error}</FieldError>}
      </div>
      <Actions>
        <Button
          variant={destructive ? "destructive" : "primary"}
          pending={pending}
          onClick={onConfirm}
        >
          {confirmLabel}
        </Button>
        <div data-initial-focus className="flex">
          <Button variant="secondary" fullWidth onClick={props.onClose}>
            {cancelLabel}
          </Button>
        </div>
      </Actions>
    </Modal>
  );
}
