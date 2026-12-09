"use client";

type Props<T extends string> = {
  /** Accessible name of the group, e.g. "Stack view". */
  label: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  /** Text shown for an option, when it differs from its value. */
  render?: (option: T) => string;
  compact?: boolean;
  className?: string;
};

/** A row of toggle buttons where exactly one is pressed. */
export function Segmented<T extends string>({ label, options, value, onChange, render, compact, className }: Props<T>) {
  const classes = ["segmented", compact && "compact", className].filter(Boolean).join(" ");
  return (
    <div className={classes} aria-label={label}>
      {options.map((option) => (
        <button key={option} type="button" aria-pressed={value === option} onClick={() => onChange(option)}>
          {render ? render(option) : option}
        </button>
      ))}
    </div>
  );
}
