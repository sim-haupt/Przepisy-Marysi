const TEXT_FIELD =
  "textarea, input:not([type=checkbox], [type=radio], [type=file], [type=button])";
/** Less than any keyboard, and more than the bars of a browser that come and go. */
const LEAST_KEYBOARD_PX = 150;

/**
 * Marks <html> with `data-keyboard` while the keyboard of a phone is open, so that the
 * navigation makes room for the form. Some browsers make the page lower for the keyboard. In
 * others it covers the page, and `--keyboard-height` says how much of it.
 */
export function watchKeyboard() {
  const visible = window.visualViewport;
  if (!visible) return () => undefined;
  const root = document.documentElement;
  let width = window.innerWidth;
  let tallest = window.innerHeight;

  function update() {
    // A turned phone starts from the beginning.
    if (window.innerWidth !== width) tallest = 0;
    width = window.innerWidth;
    tallest = Math.max(tallest, window.innerHeight);
    // An enlarged page also shows only a part, without any keyboard.
    const covered =
      visible!.scale > 1.01
        ? 0
        : Math.max(window.innerHeight - visible!.height - visible!.offsetTop, 0);
    const isOpen =
      document.activeElement?.matches(TEXT_FIELD) === true &&
      covered + tallest - window.innerHeight > LEAST_KEYBOARD_PX;
    root.toggleAttribute("data-keyboard", isOpen);
    if (isOpen) root.style.setProperty("--keyboard-height", `${covered}px`);
    else root.style.removeProperty("--keyboard-height");
  }

  const events = new AbortController();
  const { signal } = events;
  visible.addEventListener("resize", update, { signal });
  visible.addEventListener("scroll", update, { signal });
  document.addEventListener("focusin", update, { signal });
  document.addEventListener("focusout", update, { signal });
  return () => {
    events.abort();
    root.removeAttribute("data-keyboard");
    root.style.removeProperty("--keyboard-height");
  };
}
