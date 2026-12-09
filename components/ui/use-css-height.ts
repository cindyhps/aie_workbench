"use client";

import { useEffect, type RefObject } from "react";

/**
 * Keeps a CSS variable on <html> equal to an element's height, e.g. `--masthead-h`. Sticky bars use it for
 * their `top` and section jumps for `scroll-margin-top`, since the height changes with the breakpoint.
 */
export function useCssHeight(ref: RefObject<HTMLElement | null>, variable: string) {
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      document.documentElement.style.setProperty(variable, `${element.offsetHeight}px`);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, variable]);
}
