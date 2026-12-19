/* Small glyphs for Google apps, in each app's colour, sized like the lucide icons next to them. */
import type { LinkKind } from "@/lib/shared/link-service";

type Props = { kind: LinkKind; size?: number };

export function GoogleAppIcon({ kind, size = 13 }: Props) {
  const common = { width: size, height: size, viewBox: "0 0 16 16", "aria-hidden": true, className: "gIcon" };
  switch (kind) {
    case "docs":
    case "sheets":
    case "slides": {
      const fill = kind === "docs" ? "#4285F4" : kind === "sheets" ? "#0F9D58" : "#F4B400";
      return (
        <svg {...common}>
          <path d="M3 1.5h6.5L13 5v9a.5.5 0 0 1-.5.5h-9A.5.5 0 0 1 3 14z" fill={fill} />
          <path d="M9.5 1.5V5H13z" fill="#fff" fillOpacity=".45" />
          {kind === "docs" && <path d="M5 7.5h6M5 9.5h6M5 11.5h4" stroke="#fff" strokeWidth="1" />}
          {kind === "sheets" && (
            <path d="M5 7.5h6v4.5H5zM5 9.75h6M8 7.5V12" stroke="#fff" strokeWidth="1" fill="none" />
          )}
          {kind === "slides" && <rect x="5" y="7.5" width="6" height="4" rx=".5" stroke="#fff" fill="none" />}
        </svg>
      );
    }
    case "drive":
      return (
        <svg {...common}>
          <path d="M5.6 2h4.8l4.6 8h-4.8z" fill="#FBBC04" />
          <path d="M1 10l2.4 4.2L8 6 5.6 2z" fill="#0F9D58" />
          <path d="M3.4 14.2h9.2L15 10H5.8z" fill="#4285F4" />
        </svg>
      );
    case "chat":
      return (
        <svg {...common}>
          <path d="M2 3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6l-3 3v-3H3a1 1 0 0 1-1-1z" fill="#00AC47" />
          <path d="M5 5.5h6M5 8h4" stroke="#fff" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
  }
}
