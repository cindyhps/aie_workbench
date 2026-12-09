"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";

/* Status changes of one PR as Workbench saw them (see lib/server/pr-history.ts), newest first. History starts
 * when Workbench first loads a repository, so older PRs show only the changes since then. */

type Line = { at: string; line: string };

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

export default function PrTimeline({ repo, number }: { repo: string; number: number }) {
  const [lines, setLines] = useState<Line[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLines(null);
    api
      .get<{ lines: Line[] }>("/api/prs/history", { repo, number, limit: 20 })
      .then((body) => !cancelled && setLines(body.lines))
      .catch(() => !cancelled && setLines([]));
    return () => {
      cancelled = true;
    };
  }, [repo, number]);

  return (
    <div className="contextLine">
      <strong>Status history</strong>
      {!lines ? (
        <p>Loading…</p>
      ) : lines.length === 0 ? (
        <p>No status changes seen yet. Changes are recorded from now on.</p>
      ) : (
        <ol className="prTimeline">
          {lines.map((l) => (
            <li key={l.at + l.line}>
              <time dateTime={l.at}>{when(l.at)}</time>
              <span>{l.line.replace(/^#\d+ ".*?"(: )?/, "")}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
