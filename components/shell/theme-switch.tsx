"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { STORAGE_KEYS } from "@/lib/client/browser";

/* Light/dark switch. The choice is saved in localStorage; with no saved choice the system setting is used.
 * The theme is the data-theme attribute on <html>, which the CSS variables in app/styles/tokens.css follow. */

type Theme = "light" | "dark";

export default function ThemeSwitch() {
  /* null until mounted: the server cannot know the theme, so the icon renders only on the client. */
  const [theme, setTheme] = useState<Theme | null>(null);
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  }, []);

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(STORAGE_KEYS.theme, next);
    } catch {
      /* storage unavailable: applies to this visit only */
    }
    setTheme(next);
  }

  const dark = theme === "dark";
  return (
    <button
      className="themeSwitch"
      role="switch"
      aria-checked={dark}
      onClick={toggle}
      disabled={!theme}
      aria-label="Dark mode"
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
    >
      <span className="themeKnob">{theme && (dark ? <Moon size={13} /> : <Sun size={13} />)}</span>
    </button>
  );
}
