"use client";

import { CalendarDays, ExternalLink, MapPin, RefreshCw, Users, Video } from "lucide-react";
import type { CalendarData, CalendarEvent } from "@/lib/shared/types";
import { ago, clock, isoDay, minutesLabel, parseDateTime, parseDay } from "@/lib/shared/format";

/* Agenda for today and tomorrow from the cached Google Calendar sync. The Recent page owns loading and syncing. */

type Placed = CalendarEvent & { s: Date; e: Date };
const inMinutes = (ms: number) => minutesLabel(ms / 60_000);

/** True when the event touches that day (multi-day events count on every day they span). */
function onDay(ev: Placed, key: string) {
  if (!ev.allDay) return isoDay(ev.s) === key || (ev.s < parseDay(key) && ev.e > parseDay(key));
  const day = parseDay(key);
  return ev.s <= day && (ev.e > day || (isoDay(ev.e) === isoDay(ev.s) && isoDay(ev.s) === key));
}
const typeLabel: Record<string, string> = {
  outofoffice: "Out of office",
  focustime: "Focus time",
  workinglocation: "Working location",
};
const responseLabel: Record<string, string> = { tentative: "Maybe", needsAction: "Not answered", declined: "Declined" };

type Props = { calendar: CalendarData | null; syncing: boolean; onSync: () => void; now: Date };

export default function Agenda({ calendar, syncing, onSync, now }: Props) {
  const events: Placed[] = (calendar?.events ?? [])
    .map((e) => ({ ...e, s: parseDateTime(e.start), e: parseDateTime(e.end || e.start) }))
    .filter((e) => !isNaN(e.s.getTime()));
  const todayKey = isoDay(now);
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const days = [
    { key: todayKey, title: "Today" },
    { key: isoDay(tomorrow), title: "Tomorrow" },
  ];
  const live = events.filter((e) => !e.allDay && e.eventType === "default" && e.response !== "declined");
  const current = live.find((e) => e.s <= now && e.e > now);
  const next = live.filter((e) => e.s > now).sort((a, b) => a.s.getTime() - b.s.getTime())[0];
  const focus = current ?? (next && isoDay(next.s) === todayKey ? next : undefined);

  return (
    <section className="surface agenda" aria-labelledby="agenda-title">
      <div className="sectionHead">
        <div>
          <h2 id="agenda-title">Agenda</h2>
          <p>
            <CalendarDays size={14} /> Google Calendar <span className="slash">/</span>{" "}
            {calendar?.syncedAt
              ? `synced ${ago(calendar.syncedAt, now.getTime())}`
              : calendar
                ? "not synced yet"
                : "loading…"}
            {syncing ? " · syncing, about a minute" : ""}
          </p>
        </div>
        <button className="secondary" onClick={onSync} disabled={syncing}>
          <RefreshCw size={16} className={syncing ? "spin" : undefined} /> {syncing ? "Syncing…" : "Sync now"}
        </button>
      </div>

      {calendar && !calendar.syncedAt && (
        <div className="agendaEmpty">
          <strong>{syncing ? "Syncing your calendar…" : "Your calendar has not been synced yet"}</strong>
          <p>
            Workbench reads Google Calendar through the Google Calendar connector in claude.ai. Connect it under{" "}
            <b>claude.ai → Settings → Connectors</b>, then click <b>Sync now</b>. It also syncs automatically once a
            day.
          </p>
        </div>
      )}

      {calendar?.syncedAt && (
        <>
          {focus && (
            <div className={`agendaFocus${current ? " now" : ""}`}>
              <span className="agendaFocusLabel">
                {current ? "Now" : `Next · in ${inMinutes(focus.s.getTime() - now.getTime())}`}
              </span>
              <strong>{focus.title}</strong>
              <span className="quiet">
                {clock(focus.s)}–{clock(focus.e)}
                {current ? ` · ends in ${inMinutes(focus.e.getTime() - now.getTime())}` : ""}
              </span>
              {focus.meetLink && (
                <a className="primary" href={focus.meetLink} target="_blank" rel="noreferrer">
                  <Video size={16} /> Join
                </a>
              )}
            </div>
          )}
          <div className="agendaDays">
            {days.map(({ key, title }) => {
              const forDay = events.filter((e) => onDay(e, key));
              const allDay = forDay.filter((e) => e.allDay || e.eventType === "workinglocation");
              const timed = forDay
                .filter((e) => !e.allDay && e.eventType !== "workinglocation")
                .sort((a, b) => a.s.getTime() - b.s.getTime());
              return (
                <div key={key} className="agendaDay">
                  <h3>
                    {title}{" "}
                    <small>
                      {parseDay(key).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
                    </small>
                  </h3>
                  {allDay.length > 0 && (
                    <div className="agendaAllDay">
                      {allDay.map((e) => (
                        <span key={e.id} className="tag soft">
                          {typeLabel[e.eventType] ? `${typeLabel[e.eventType]}: ` : ""}
                          {e.title}
                        </span>
                      ))}
                    </div>
                  )}
                  {!timed.length && (
                    <p className="quiet agendaNone">No meetings{allDay.length ? " with set times" : ""}.</p>
                  )}
                  <ol className="agendaList">
                    {timed.map((e) => {
                      const state = e.e <= now ? "past" : e.s <= now ? "now" : "";
                      return (
                        <li
                          key={e.id}
                          className={`agendaItem ${state} type-${e.eventType} resp-${e.response || "none"}`}
                        >
                          <span className="agendaTime">
                            <strong>{clock(e.s)}</strong>
                            <small>{clock(e.e)}</small>
                          </span>
                          <div className="agendaBody">
                            <strong>{e.title}</strong>
                            <span className="agendaMeta">
                              {typeLabel[e.eventType] && <span>{typeLabel[e.eventType]}</span>}
                              {responseLabel[e.response] && (
                                <span className="agendaResp">{responseLabel[e.response]}</span>
                              )}
                              {e.attendees > 1 && (
                                <span>
                                  <Users size={13} />
                                  {e.attendees}
                                </span>
                              )}
                              {e.location && (
                                <span title={e.location}>
                                  <MapPin size={13} />
                                  {e.location}
                                </span>
                              )}
                            </span>
                          </div>
                          <span className="agendaActions">
                            {e.meetLink && state !== "past" && (
                              <a className="secondary" href={e.meetLink} target="_blank" rel="noreferrer">
                                <Video size={15} /> Join
                              </a>
                            )}
                            {e.htmlLink && (
                              <a
                                className="iconButton"
                                href={e.htmlLink}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={`Open ${e.title} in Google Calendar`}
                                title="Open in Google Calendar"
                              >
                                <ExternalLink size={15} />
                              </a>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
