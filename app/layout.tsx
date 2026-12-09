import type { Metadata } from "next";
import "@fontsource-variable/dm-sans/wght.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/shell.css";
import "./styles/recent.css";
import "./styles/develop.css";
import "./styles/kanban.css";
import "./styles/updates.css";
import "./styles/skills.css";
import "./styles/connectors.css";
import "./styles/responsive.css";
import { THEME_BOOT } from "@/lib/client/browser";

export const metadata: Metadata = {
  title: "Workbench · Engineering workspace",
  description: "A local workspace for AI engineering.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  /* The theme is applied before the first paint so a dark-theme user never sees a white flash. */
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
