"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Clipboard, FileCode2, FolderOpen, RefreshCw, Search, Terminal, X } from "lucide-react";
import type { Skill, SkillDetail as Detail } from "@/lib/shared/types";
import { api, messageOf } from "@/lib/client/api";
import { copyText } from "@/lib/client/browser";
import { Segmented } from "../ui/segmented";
import { useVisibleRows } from "../ui/use-visible-rows";

/* Skills page: the Claude Code skills installed in ~/.claude/skills, grouped by the skill-router map, with
 * how often each one is used. Read-only; click a skill to read its SKILL.md. */

/** Skills shown before the list scrolls. */
const VISIBLE_SKILLS = 5;
const SORT_LABELS = { recent: "Recent", used: "Most used", trending: "Trending", name: "A–Z" } as const;
/** Uses in the last four weeks of a skill's weekly counts: what "Trending" sorts by. */
const lastMonth = (s: Skill) => s.weekly.slice(-4).reduce((a, b) => a + b, 0);
type Sort = keyof typeof SORT_LABELS;
const SORTS = Object.keys(SORT_LABELS) as Sort[];
const DAY = 86_400_000;

/** "5m ago", "3h ago", "12d ago"; older than 60 days shows the date. */
function ago(iso: string | null, now: number) {
  if (!iso) return "";
  const m = Math.round((now - Date.parse(iso)) / 60_000);
  if (m < 60) return `${Math.max(m, 1)}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  const d = Math.round(h / 24);
  return d < 60
    ? `${d}d ago`
    : new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function SkillsPage({ onToast }: { onToast: (message: string) => void }) {
  const [skills, setSkills] = useState<Skill[] | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [sort, setSort] = useState<Sort>("recent");
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [now, setNow] = useState(() => Date.now());

  async function load() {
    setLoading(true);
    try {
      setSkills((await api.get<{ skills: Skill[] }>("/api/skills", undefined, "Could not read skills.")).skills);
      setError("");
    } catch (err) {
      setError(messageOf(err, "Could not read skills."));
    } finally {
      setLoading(false);
      setNow(Date.now());
    }
  }
  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!selected) {
      setDetail(null);
      return;
    }
    let live = true;
    api
      .get<Detail>("/api/skills", { name: selected })
      .then((body) => {
        if (live) setDetail(body);
      })
      .catch(() => {
        if (live) setDetail(null);
      });
    return () => {
      live = false;
    };
  }, [selected]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of skills ?? []) counts.set(s.category, (counts.get(s.category) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) =>
      a[0] === "Uncategorized" ? 1 : b[0] === "Uncategorized" ? -1 : b[1] - a[1],
    );
  }, [skills]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = (skills ?? []).filter(
      (s) =>
        (category === "All" || s.category === category) &&
        (!q || s.name.includes(q) || s.description.toLowerCase().includes(q)),
    );
    return rows.sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : sort === "used"
          ? b.uses - a.uses || (b.lastUsed ?? "").localeCompare(a.lastUsed ?? "") || a.name.localeCompare(b.name)
          : sort === "trending"
            ? lastMonth(b) - lastMonth(a) || b.uses - a.uses || a.name.localeCompare(b.name)
            : b.updatedAt.localeCompare(a.updatedAt),
    );
  }, [skills, query, category, sort]);

  const stats = useMemo(() => {
    const all = skills ?? [];
    return {
      total: all.length,
      used30: all.filter((s) => s.lastUsed && now - Date.parse(s.lastUsed) < 30 * DAY).length,
      categories: new Set(all.map((s) => s.category)).size,
      neverUsed: all.filter((s) => !s.uses).length,
    };
  }, [skills, now]);

  const listRef = useRef<HTMLUListElement>(null);
  useVisibleRows(listRef, VISIBLE_SKILLS, [list, selected]);
  /* A new filter or sort starts the list from the top. */
  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [query, category, sort]);

  const copy = (text: string, message: string) => copyText(text, onToast, message);

  const doc = detail?.text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").trim();
  const current = skills?.find((s) => s.name === selected);

  return (
    <div className="skillsView">
      <section className="skillStats">
        {[
          [stats.total, "skills installed"],
          [stats.used30, "used in the last 30 days"],
          [stats.categories, "categories"],
          [stats.neverUsed, "never used"],
        ].map(([n, l]) => (
          <div key={l as string} className="surface">
            <strong>{skills ? n : "–"}</strong>
            <span>{l}</span>
          </div>
        ))}
      </section>

      <section className="journalBar">
        <label className="journalSearch">
          <Search size={17} />
          <span className="srOnly">Search skills</span>
          <input
            type="search"
            placeholder="Search names and descriptions…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <Segmented
          label="Sort skills"
          compact
          className="journalMode"
          options={SORTS}
          value={sort}
          onChange={setSort}
          render={(k) => SORT_LABELS[k]}
        />
        <button className="secondary" onClick={load} disabled={loading}>
          <RefreshCw size={16} className={loading ? "spin" : undefined} /> Refresh
        </button>
      </section>

      <div className="skillCats" role="toolbar" aria-label="Filter by category">
        {[["All", skills?.length ?? 0] as [string, number], ...categories].map(([c, n]) => (
          <button key={c} aria-pressed={category === c} onClick={() => setCategory(c)}>
            {c} <span>{n}</span>
          </button>
        ))}
      </div>

      {error && <p className="journalEmpty">{error}</p>}

      <div className={`skillLayout${selected ? " open" : ""}`}>
        <ul ref={listRef} className="skillList surface">
          {skills && list.length === 0 && <li className="skillNone">No skills match.</li>}
          {list.map((s) => (
            <li key={s.name}>
              <button
                className={`skillRow${s.name === selected ? " active" : ""}`}
                onClick={() => setSelected(s.name === selected ? null : s.name)}
                aria-pressed={s.name === selected}
              >
                <span className="skillName">
                  <Terminal size={15} />
                  {s.name}
                </span>
                <span className="skillDesc">{s.description || "No description."}</span>
                <span className="skillMeta">
                  <span className="tag soft">{s.category}</span>
                  <span className={s.uses ? "used" : undefined}>
                    {s.uses ? `Used ${s.uses}× · ${ago(s.lastUsed, now)}` : "Never used"}
                  </span>
                  {s.weekly.some(Boolean) && <UsageSpark weekly={s.weekly} />}
                  <span>Updated {ago(s.updatedAt, now)}</span>
                  {s.scripts > 0 && (
                    <span>
                      {s.scripts} script{s.scripts > 1 ? "s" : ""}
                    </span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>

        {selected && (
          <aside className="skillDetail surface" aria-label={`Skill ${selected}`}>
            <header>
              <div>
                <h2>{selected}</h2>
                {current && (
                  <p>
                    {current.category} · {current.lines} lines · {current.files} files
                  </p>
                )}
              </div>
              <button className="iconButton" onClick={() => setSelected(null)} aria-label="Close skill">
                <X size={18} />
              </button>
            </header>
            <div className="skillActions">
              <button className="secondary" onClick={() => copy(`/${selected}`, `Copied /${selected}`)}>
                <Terminal size={15} /> Copy /{selected}
              </button>
              {detail && (
                <button className="secondary" onClick={() => copy(detail.path, "Path copied")}>
                  <FolderOpen size={15} /> Copy path
                </button>
              )}
            </div>
            {current?.description && <p className="skillFull">{current.description}</p>}
            {detail && detail.files.length > 1 && (
              <details className="skillFiles">
                <summary>
                  <FileCode2 size={14} /> {detail.files.length} files
                </summary>
                <ul>
                  {detail.files.map((f) => (
                    <li key={f}>
                      <code>{f}</code>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {detail ? <pre className="skillDoc">{doc}</pre> : <p className="quiet">Loading SKILL.md…</p>}
            {detail && (
              <button className="textButton" onClick={() => copy(doc ?? "", "SKILL.md copied")}>
                <Clipboard size={14} /> Copy SKILL.md
              </button>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

/** Tiny bar chart of uses per week (oldest first); bar height is relative to the busiest week. */
function UsageSpark({ weekly }: { weekly: number[] }) {
  const max = Math.max(...weekly, 1);
  return (
    <span
      className="skillSpark"
      role="img"
      aria-label={`Uses per week, last ${weekly.length} weeks: ${weekly.join(", ")}`}
      title={`Last ${weekly.length} weeks: ${weekly.join(" · ")}`}
    >
      {weekly.map((n, i) => (
        <i key={i} style={{ height: `${n ? Math.max(15, (n / max) * 100) : 6}%` }} />
      ))}
    </span>
  );
}
