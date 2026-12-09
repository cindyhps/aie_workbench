"use client";

import { useEffect, useRef, useState } from "react";
import { viewFromHash, viewSlug, type View } from "./views";

/** The open page, kept in the URL hash (#develop, #updates) so it can be linked and survives reloads. */
export function useView() {
  const [view, setView] = useState<View>("Recent");

  useEffect(() => {
    const fromHash = () => {
      const match = viewFromHash(window.location.hash.slice(1));
      if (match) setView(match);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  /* Skip the first render, so the default view does not overwrite the hash before it is read. */
  const synced = useRef(false);
  useEffect(() => {
    if (!synced.current) {
      synced.current = true;
      return;
    }
    const next = "#" + viewSlug(view);
    if (window.location.hash !== next) history.replaceState(null, "", next);
  }, [view]);

  return [view, setView] as const;
}
