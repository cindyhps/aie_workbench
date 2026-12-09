"use client";

import { ArrowUpRight, GitPullRequest } from "lucide-react";
import { ago } from "@/lib/shared/format";
import type { RecentPr } from "@/lib/client/pr-workspace";

type Props = {
  prs: RecentPr[];
  live: boolean;
  loading: boolean;
  nowMs: number;
  onOpenPr: (n: number, project: string) => void;
  onShowAll: () => void;
};

/** The most recently updated open PRs across every project. */
export default function LatestPrsCard({ prs, live, loading, nowMs, onOpenPr, onShowAll }: Props) {
  return (
    <section className="surface todayCard" id="today-prs" aria-labelledby="today-prs-title">
      <header className="todayCardHead">
        <span className="contextIcon">
          <GitPullRequest size={18} />
        </span>
        <h2 id="today-prs-title">Latest pull requests</h2>
        <button className="textButton" onClick={onShowAll}>
          All PRs <ArrowUpRight size={14} />
        </button>
      </header>
      {loading ? (
        <p className="quiet todayPad">Reading pull requests…</p>
      ) : !live ? (
        <p className="quiet todayPad">GitHub is unavailable right now.</p>
      ) : prs.length === 0 ? (
        <p className="quiet todayPad">No open pull requests in your projects.</p>
      ) : (
        <ul className="todayPrs">
          {prs.map((p) => (
            <li key={`${p.project}:${p.number}`}>
              <button onClick={() => onOpenPr(p.number, p.project)}>
                <span className="todayPrMain">
                  <span className="todayPrTitle">
                    <b>#{p.number}</b> {p.title}
                  </span>
                  <span className="todayPrMeta">
                    {p.projectShort} · {p.author === "you" ? "you" : `@${p.author}`} · updated {ago(p.updatedAt, nowMs)}
                  </span>
                </span>
                <span className={`todayPill ${p.tone}`}>{p.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
