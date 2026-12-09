"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

type Props = {
  title: string;
  /** Optional line under the title (pass the element, e.g. a <p>). */
  subtitle?: ReactNode;
  onClose: () => void;
  /** Focus the close button on open (for dialogs without a field to focus). */
  focusClose?: boolean;
  /** Extra class on the dialog box, for wider layouts. */
  className?: string;
  children: ReactNode;
};

/**
 * Modal dialog: a dimmed overlay that closes on outside click or Escape, a title row, and the content.
 * Rendered into <body>, so a sticky or clipped parent never covers or cuts it.
 */
export function Dialog({ title, subtitle, onClose, focusClose = false, className, children }: Props) {
  return createPortal(
    <div className="overlay" onClick={onClose}>
      <section
        className={className ? `surface dialog ${className}` : "surface dialog"}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
      >
        <div className="dialogHead">
          {subtitle ? (
            <div>
              <h2>{title}</h2>
              {subtitle}
            </div>
          ) : (
            <h2>{title}</h2>
          )}
          <button autoFocus={focusClose} className="iconButton" aria-label="Close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {children}
      </section>
    </div>,
    document.body,
  );
}
