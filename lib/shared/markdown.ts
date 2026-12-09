/* Small helpers for the journal's markdown, shared by the server (Recent page, project history) and the
 * Updates view. The journal is a local copy of a Google Doc, so it carries a few export quirks. */

/** A bullet line ("- x", "* x", "1. x"): group 1 is the indent, group 2 the text. */
export const BULLET = /^(\s*)(?:[-*+•]|\d+[.)])\s+(.*)$/;

/** A markdown link; nested brackets are allowed in the text: "[[Team] Weekly](https://…)". */
export const MD_LINK = /\[((?:[^[\]]|\[[^\]]*\])+)\]\(([^)]+)\)/g;

/** Indent width of a line, tabs counted as four spaces. */
export const indentOf = (line: string) => /^\s*/.exec(line)![0].replace(/\t/g, "    ").length;

/** The Google Doc export escapes punctuation (write\_file, Q\\&A, -\>); show it plainly. */
export const unescapeMd = (text: string) => text.replace(/\\+([\\`*_{}[\]()#+\-.!&<>|~])/g, "$1");

/** Markdown → one line of plain text: links become their text, emphasis marks are dropped. */
export const plainText = (text: string) =>
  text
    .replace(MD_LINK, "$1")
    .replace(/[*_`~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Lines that carry no content: blank lines, HTML comments, a bare "Notes:" heading. */
const isNoise = (line: string) => !line.trim() || /^\s*<!--.*-->\s*$/.test(line) || /^\s*notes:?\s*$/i.test(line);

/**
 * Doc imports lose the first bullet's indent: top-level bullets are written with two spaces and nest in
 * steps of four (2, 6, 10…), but the first line arrives at column 0. True when that happened.
 */
export function firstIndentLost(indents: number[]) {
  const rest = indents.slice(1);
  return (
    indents.length > 1 && indents[0] === 0 && rest.length > 0 && rest.every((n) => n % 4 === 2) && rest.includes(2)
  );
}

/** A journal body as rows of plain text with their indent, the doc's first-line indent repaired. */
export function outlineRows(body: string) {
  const rows = body
    .split("\n")
    .filter((l) => !isNoise(l))
    .map((l) => {
      const m = BULLET.exec(l);
      return { indent: m ? m[1].length : indentOf(l), text: plainText(m ? m[2] : l) };
    })
    .filter((r) => r.text);
  if (firstIndentLost(rows.map((r) => r.indent))) rows[0] = { ...rows[0], indent: 2 };
  return rows;
}

/** Escape a string for use inside a RegExp. */
export const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
