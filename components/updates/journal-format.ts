import { parseDay } from "@/lib/shared/format";
import type { JournalEntry } from "@/lib/shared/types";
import { outline, type Node } from "./journal-outline";

/** Which text of an entry to show: the refined copy (when there is one) or the original. */
export type Mode = "refined" | "original";

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function heading(entry: JournalEntry) {
  const d = parseDay(entry.date);
  const labels = entry.labels.length ? " | " + entry.labels.join(" | ") : "";
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}${labels}`;
}

/* ---------- Rich copy: the same entry as HTML, which Google Docs pastes as a heading, nested bullets,
 * links and bold instead of raw Markdown. ---------- */

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const INLINE =
  /\[((?:[^[\]]|\[[^\]]*\])+)\]\((https?:\/\/[^)\s]+)\s*\)|<(https?:\/\/[^>\s]+)>|~~(.+?)~~|\*\*(.+?)\*\*|`([^`]+)`|(https?:\/\/[^\s)<>]+)/g;
const MONO = "font-family:'Roboto Mono',monospace";

function inlineHtml(text: string): string {
  let out = "";
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    out += escapeHtml(text.slice(last, m.index));
    if (m[2]) out += `<a href="${escapeHtml(m[2])}">${inlineHtml(m[1].trim())}</a>`;
    else if (m[3] || m[7]) {
      const url = escapeHtml(m[3] || m[7]);
      out += `<a href="${url}">${url}</a>`;
    } else if (m[4]) out += `<s>${inlineHtml(m[4])}</s>`;
    else if (m[5]) out += `<b>${inlineHtml(m[5])}</b>`;
    else if (m[6]) out += `<span style="${MONO}">${escapeHtml(m[6])}</span>`;
    last = m.index + m[0].length;
  }
  return out + escapeHtml(text.slice(last));
}

function blockHtml(node: Node): string {
  if (node.kind === "table") {
    const cell = (tag: string) => (c: string) =>
      `<${tag} style="border:1px solid #999;padding:4px">${inlineHtml(c)}</${tag}>`;
    const rows = node.rows.map((r, i) => `<tr>${r.map(cell(node.head && i === 0 ? "th" : "td")).join("")}</tr>`);
    return `<table style="border-collapse:collapse">${rows.join("")}</table>`;
  }
  if (node.kind === "code")
    return node.text
      .split("\n")
      .map((l) => `<p style="${MONO};margin:0">${escapeHtml(l) || "&nbsp;"}</p>`)
      .join("");
  return "";
}

/** Nodes as HTML: runs of items become one bullet list; labels, tables and code sit between lists. */
function nodesHtml(nodes: Node[]): string {
  let out = "";
  let items: string[] = [];
  const flush = () => {
    if (items.length) out += `<ul>${items.join("")}</ul>`;
    items = [];
  };
  for (const node of nodes) {
    if (node.kind === "item") {
      items.push(`<li>${inlineHtml(node.text)}${node.children.length ? nodesHtml(node.children) : ""}</li>`);
      continue;
    }
    flush();
    out += node.kind === "label" ? `<p>${inlineHtml(node.text)}</p>` : blockHtml(node);
    if (node.children.length) out += nodesHtml(node.children);
  }
  flush();
  return out;
}

/** An entry as HTML in the Google Doc's layout, ready to paste: Heading 2, "Notes:", then the bullets. */
export function docHtml(entry: JournalEntry) {
  return `<h2>${escapeHtml(heading(entry))}</h2><p>Notes:</p>${nodesHtml(outline(entry.body))}`;
}

/** One line of journal Markdown as plain text: links become "text (url)", formatting marks are dropped. */
function inlineText(text: string): string {
  return text.replace(INLINE, (_all, label, url, angle, strike, bold, code, bare) => {
    if (url) {
      const name = inlineText(label.trim());
      return name === url ? url : `${name} (${url})`;
    }
    return angle || bare || code || inlineText(strike ?? bold ?? "");
  });
}

/** Nodes as plain text: bullets as "•", nested two spaces per level; labels, tables and code as lines. */
function nodesText(nodes: Node[], depth = 0): string[] {
  const pad = "  ".repeat(depth);
  return nodes.flatMap((node) => {
    const own =
      node.kind === "item"
        ? [`${pad}• ${inlineText(node.text)}`]
        : node.kind === "label"
          ? [`${pad}${inlineText(node.text)}`]
          : node.kind === "table"
            ? node.rows.map((r) => pad + r.map(inlineText).join(" | "))
            : node.text.split("\n").map((l) => pad + l);
    return [...own, ...nodesText(node.children, node.kind === "label" ? depth : depth + 1)];
  });
}

/** An entry in the Google Doc's layout as plain text, without Markdown: the fallback of a copy. */
export function docBlock(entry: JournalEntry) {
  return [heading(entry), "", "Notes:", ...nodesText(outline(entry.body))].join("\n");
}
