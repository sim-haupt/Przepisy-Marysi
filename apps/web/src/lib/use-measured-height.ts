import { useEffect, useRef } from "react";

/** Keeps the height of an element in a CSS variable of the page, while it is shown. */
export function useMeasuredHeight<T extends HTMLElement>(variable: `--${string}`) {
  const element = useRef<T>(null);
  useEffect(() => {
    // Only in tests is there no layout to measure.
    if (!element.current || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const observer = new ResizeObserver(([entry]) => {
      const height = entry?.borderBoxSize[0]?.blockSize ?? 0;
      root.style.setProperty(variable, `${height}px`);
    });
    // With its padding: the browser of an iPhone changes the safe area below while the page scrolls.
    observer.observe(element.current, { box: "border-box" });
    return () => {
      observer.disconnect();
      root.style.removeProperty(variable);
    };
  }, [variable]);
  return element;
}
