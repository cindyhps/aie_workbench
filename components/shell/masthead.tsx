"use client";

import { useRef } from "react";
import { GitBranch } from "lucide-react";
import { config } from "@/lib/config";
import { useCssHeight } from "../ui/use-css-height";
import ThemeSwitch from "./theme-switch";
import { VIEWS, type View } from "./views";

type Props = { view: View; onView: (view: View) => void };

/** Top bar: brand, page navigation, theme switch, and the user's initials. */
export default function Masthead({ view, onView }: Props) {
  const header = useRef<HTMLElement>(null);
  useCssHeight(header, "--masthead-h");

  return (
    <header className="masthead" ref={header}>
      <div className="mastheadInner">
        <button className="brand" onClick={() => onView("Recent")}>
          <span className="logo">
            <GitBranch size={19} />
          </span>
          Workbench
        </button>
        <nav aria-label="Workspace" className="topNav">
          {VIEWS.map(({ name, icon: Icon }) => (
            <button key={name} onClick={() => onView(name)} aria-current={view === name ? "page" : undefined}>
              <Icon size={15} />
              {name}
            </button>
          ))}
        </nav>
        <div className="mastheadEnd">
          <ThemeSwitch />
          <span className="avatar" aria-label={config.user.name} title={config.user.name}>
            {config.initials}
          </span>
        </div>
      </div>
    </header>
  );
}
