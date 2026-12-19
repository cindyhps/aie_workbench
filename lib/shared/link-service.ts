/* Recognises links to Google apps so a card can show the app's icon and the file's name instead of a raw URL. */
import type { DocLink } from "./types";

export type LinkKind = "docs" | "sheets" | "slides" | "drive" | "chat";
export type LinkService = { kind: LinkKind; name: string; fileId?: string };

const FILE_PATHS: [RegExp, LinkKind, string][] = [
  [/^\/document\/(?:u\/\d+\/)?d\/([\w-]+)/, "docs", "Google Docs"],
  [/^\/spreadsheets\/(?:u\/\d+\/)?d\/([\w-]+)/, "sheets", "Google Sheets"],
  [/^\/presentation\/(?:u\/\d+\/)?d\/([\w-]+)/, "slides", "Google Slides"],
];

/** The Google app a URL opens, with the file id for Docs, Sheets, Slides and Drive files; null for other links. */
export function linkService(url: string): LinkService | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  if (host === "chat.google.com" || (host === "mail.google.com" && u.pathname.startsWith("/chat")))
    return { kind: "chat", name: "Google Chat" };
  if (host === "docs.google.com") {
    for (const [re, kind, name] of FILE_PATHS) {
      const m = re.exec(u.pathname);
      if (m) return { kind, name, fileId: m[1] };
    }
    return { kind: "docs", name: "Google Docs" };
  }
  if (host === "drive.google.com") {
    const id = /^\/file\/(?:u\/\d+\/)?d\/([\w-]+)/.exec(u.pathname)?.[1] ?? u.searchParams.get("id") ?? undefined;
    return { kind: "drive", name: "Google Drive", fileId: id };
  }
  return null;
}

/** The file's name as written in the journal, found by file id so edit, tab and heading variants all match. */
export function fileTitle(service: LinkService | null, docs: DocLink[] | null): string | undefined {
  if (!service?.fileId || !docs) return undefined;
  const id = service.fileId;
  return docs.find((d) => linkService(d.url)?.fileId === id && d.text.trim())?.text.trim();
}
