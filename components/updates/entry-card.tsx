"use client";

import { Clipboard, Home, MapPin, Sparkles } from "lucide-react";
import { config } from "@/lib/config";
import { parseDay } from "@/lib/shared/format";
import type { JournalEntry as Entry } from "@/lib/shared/types";
import { Outline, outline } from "./journal-outline";
import type { Mode } from "./journal-format";

/** One day's notes with its labels: project(s), place, city (last label), and draft state. */
export default function EntryCard({
  entry,
  mode,
  onCopy,
}: {
  entry: Entry;
  mode: Mode;
  onCopy: (entry: Entry) => void;
}) {
  const day = parseDay(entry.date);
  const project = entry.labels.filter((l) => !config.isPlace(l)).slice(0, -1);
  const city = entry.labels.length > 1 ? entry.labels[entry.labels.length - 1] : "";
  const place = entry.labels.find((l) => config.isPlace(l));
  const showRefined = mode === "refined" && !!entry.refined;
  const nodes = outline(showRefined ? entry.refined! : entry.body);
  return (
    <article className="journalCard" aria-label={day.toDateString()}>
      <div className="journalMeta">
        {(project.length ? project : entry.labels.slice(0, 1)).map((label) => (
          <span
            key={label}
            className={`tag ${config.isHoliday(label) ? "holiday" : config.isLeave(label) ? "leave" : ""}`}
          >
            {label}
          </span>
        ))}
        {place && (
          <span className="tag soft">
            <Home size={13} />
            {place}
          </span>
        )}
        {city &&
          !config.isPlace(city) &&
          (() => {
            /* A location copied from the doc can be a markdown link ("[Sopo Del Tower](https://maps…)"): show the name, link to the map. */
            const m = /^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/.exec(city.trim());
            return m ? (
              <a className="tag soft" href={m[2]} target="_blank" rel="noreferrer" title="Open in Maps">
                <MapPin size={13} />
                {m[1]}
              </a>
            ) : (
              <span className="tag soft">
                <MapPin size={13} />
                {city}
              </span>
            );
          })()}
        {entry.status === "draft" && <span className="tag draft">Draft</span>}
        <button
          className="iconButton journalCopy"
          onClick={() => onCopy(entry)}
          aria-label={`Copy ${day.toDateString()} entry in Google Doc layout`}
          title="Copy for Google Doc"
        >
          <Clipboard size={16} />
        </button>
      </div>
      {nodes.length ? (
        <div className="journalNotes">
          <Outline nodes={nodes} />
        </div>
      ) : (
        <p className="quiet">No notes.</p>
      )}
      {(entry.source === "daily-update" || (mode === "refined" && !entry.refined)) && (
        <p className="journalSource">
          <Sparkles size={13} />
          {[
            entry.source === "daily-update" &&
              `${entry.extendsDoc ? "Google Doc entry + additions from /daily-update" : "Drafted by /daily-update"}${
                entry.status === "draft" ? ", review before sharing" : ""
              }`,
            mode === "refined" && !entry.refined && "Showing original text, refine pending",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
    </article>
  );
}
