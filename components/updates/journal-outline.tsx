"use client";

import type { ReactNode } from "react";
import { BULLET, firstIndentLost, indentOf, unescapeMd as unescape } from "@/lib/shared/markdown";

/* Renders a journal body: a tiny markdown outline parser (bullets, labels, tables, code) and the inline
 * formatting inside each row (links, bold, code). */

export type Node =
  | { kind: "item"; text: string; children: Node[] }
  | { kind: "label"; text: string; children: Node[] }
  | { kind: "table"; rows: string[][]; head: boolean; children: Node[] }
  | { kind: "code"; text: string; children: Node[] };

/* ---------- Tiny markdown: every line keeps its own indent level ----------
 * Bullets and plain lines both become rows nested by indentation (plain lines are no longer merged
 * into the row above). Top-level lines ending in ":" ("Action Items:") are section labels. Markdown
 * tables and ``` code fences pasted from the Google Doc render as tables and code blocks. */
/* Plain (non-bullet) lines that look like pasted SQL or shell commands are grouped into one code block. */
const CODE_LINE =
  /^(select|from|where|join|left join|inner join|order by|group by|having|limit|insert into|update|delete from|with|union|count\(|cd |export |make |python3? |pip |npm |npx |git |curl |uv |docker |kubectl |gh |# |\$ )/i;

export function outline(body: string): Node[] {
  const lines = body
    .split("\n")
    .filter((l) => l.trim() && !/^\s*<!--.*-->\s*$/.test(l) && !/^\s*(\*\*|__)\s*$/.test(l));
  /* Doc imports lose the first bullet's indent (see firstIndentLost); only bullet lines show the pattern. */
  const fixFirst =
    lines.length > 1 &&
    firstIndentLost([
      indentOf(lines[0]),
      ...lines
        .slice(1)
        .filter((l) => BULLET.test(l))
        .map(indentOf),
    ]);

  const root: Node = { kind: "item", text: "", children: [] };
  const stack: { indent: number; node: Node }[] = [{ indent: -1, node: root }];
  /* Tables and code blocks never take children, so the lines after them go back to their own level. */
  const attach = (indent: number, node: Node) => {
    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
    stack[stack.length - 1].node.children.push(node);
    if (node.kind !== "table" && node.kind !== "code") stack.push({ indent, node });
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const indent = i === 0 && fixFirst ? 2 : indentOf(raw);
    const trimmed = raw.trim();
    if (trimmed.startsWith("```")) {
      const code: string[] = [];
      while (++i < lines.length && !lines[i].trim().startsWith("```"))
        code.push(lines[i].slice(Math.min(indent, indentOf(lines[i]))));
      attach(indent, { kind: "code", text: code.join("\n"), children: [] });
      continue;
    }
    if (trimmed.startsWith("|")) {
      const rows: string[][] = [];
      for (; i < lines.length && lines[i].trim().startsWith("|"); i++)
        rows.push(
          lines[i]
            .trim()
            .replace(/^\||\|$/g, "")
            .split(/(?<!\\)\|/)
            .map((c) => unescape(c.trim())),
        );
      i--;
      const kept = rows.filter((r) => !r.every((c) => /^:?-+:?$/.test(c) || !c));
      const head = kept.length > 1 && kept[0].every((c) => /^\*\*.*\*\*$/.test(c) || !c);
      if (kept.length)
        attach(indent, {
          kind: "table",
          rows: head ? [kept[0].map((c) => c.replace(/^\*\*|\*\*$/g, "")), ...kept.slice(1)] : kept,
          head,
          children: [],
        });
      continue;
    }
    const match = BULLET.exec(raw);
    if (!match && CODE_LINE.test(unescape(trimmed))) {
      const code: string[] = [];
      for (; i < lines.length && !BULLET.test(lines[i]) && CODE_LINE.test(unescape(lines[i].trim())); i++)
        code.push(unescape(lines[i].trim()));
      i--;
      attach(indent, { kind: "code", text: code.join("\n"), children: [] });
      continue;
    }
    const text = unescape(match ? match[2].trim() : trimmed);
    const top = stack.length === 1 || indent <= Math.min(...stack.slice(1).map((s) => s.indent));
    const label = !match && top && /:\**$/.test(text) && text.length <= 80;
    attach(indent, {
      kind: label ? "label" : "item",
      text: label ? text.replace(/^\*\*|\*\*$/g, "") : text,
      children: [],
    });
  }
  return root.children;
}

const inlinePattern =
  /\[((?:[^[\]]|\[[^\]]*\])+)\]\((https?:\/\/[^)\s]+)\s*\)|<(https?:\/\/[^>\s]+)>|~~(.+?)~~|\*\*(.+?)\*\*|`([^`]+)`|(https?:\/\/[^\s)<>]+)/g;
function linkLabel(url: string) {
  const pr = /github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/.exec(url);
  if (pr) return `${pr[1].split("/")[1]} #${pr[2]}`;
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, "") + (u.pathname.length > 1 ? "/…" : "");
  } catch {
    return url;
  }
}
/* Inside a link (`linked`), URLs stay plain text: HTML forbids an <a> inside another <a>. */
function inline(text: string, key = "i", linked = false): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(inlinePattern)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${key}-${n++}`;
    if (linked && (m[2] || m[3] || m[7])) {
      out.push(m[2] ? m[1] : linkLabel(m[3] || m[7]));
    } else if (m[2]) {
      const label = m[1].trim();
      out.push(
        <a key={k} href={m[2]} target="_blank" rel="noreferrer">
          {/^https?:\/\//.test(label) ? linkLabel(label) : inline(label, k, true)}
        </a>,
      );
    } else if (m[3] || m[7]) {
      const url = m[3] || m[7];
      out.push(
        <a key={k} className="chipLink" href={url} target="_blank" rel="noreferrer">
          {linkLabel(url)}
        </a>,
      );
    } else if (m[4]) out.push(<s key={k}>{inline(m[4], k, linked)}</s>);
    else if (m[5]) out.push(<strong key={k}>{inline(m[5], k, linked)}</strong>);
    else if (m[6]) out.push(<code key={k}>{m[6]}</code>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
/** One line of journal-style Markdown (links, **bold**, `code`, ~~strike~~) without the list around it. */
export function Inline({ text }: { text: string }) {
  return <>{inline(text)}</>;
}
export function Outline({ nodes }: { nodes: Node[] }) {
  return (
    <ul>
      {nodes.map((node, i) => {
        const kids = node.children.length > 0 && <Outline nodes={node.children} />;
        if (node.kind === "table")
          return (
            <li key={i} className="block">
              <div className="journalTable">
                <table>
                  {node.head && (
                    <thead>
                      <tr>
                        {node.rows[0].map((c, j) => (
                          <th key={j}>{inline(c, `h${j}`)}</th>
                        ))}
                      </tr>
                    </thead>
                  )}
                  <tbody>
                    {node.rows.slice(node.head ? 1 : 0).map((r, j) => (
                      <tr key={j}>
                        {r.map((c, k) => (
                          <td key={k}>{inline(c, `c${j}-${k}`)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {kids}
            </li>
          );
        if (node.kind === "code")
          return (
            <li key={i} className="block">
              <pre className="journalCode">{node.text}</pre>
              {kids}
            </li>
          );
        return (
          <li key={i} className={node.kind === "label" ? "label" : /^~~.*~~$/.test(node.text) ? "done" : undefined}>
            <span>{inline(node.text)}</span>
            {kids}
          </li>
        );
      })}
    </ul>
  );
}
