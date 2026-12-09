"use client";

import { useEffect, type RefObject } from "react";

/**
 * Caps a scrollable list's height so exactly `rows` children show; the rest scroll inside it. Rows can differ
 * in height, so the cap is measured from the last visible row and kept up to date as the list or its rows
 * resize. The list needs `position: relative` (row offsets are measured from it) and `overflow-y: auto`.
 */
export function useVisibleRows(ref: RefObject<HTMLElement | null>, rows: number, deps: unknown[] = []) {
  useEffect(() => {
    const list = ref.current;
    if (!list) return;
    const fit = () => {
      const last = list.children[rows - 1] as HTMLElement | undefined;
      if (!last || list.children.length <= rows) return void (list.style.maxHeight = "");
      const padBottom = parseFloat(getComputedStyle(list).paddingBottom) || 0;
      list.style.maxHeight = `${last.offsetTop + last.offsetHeight + padBottom}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(list);
    for (const child of Array.from(list.children).slice(0, rows)) observer.observe(child);
    return () => observer.disconnect();
  }, [ref, rows, ...deps]);
}
