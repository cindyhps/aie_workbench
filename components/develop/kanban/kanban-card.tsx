"use client";

import { CalendarDays, ExternalLink, FileText, GitPullRequest, Link2, Pencil } from "lucide-react";
import { GoogleAppIcon } from "@/components/ui/google-icons";
import type { Project } from "@/lib/config";
import { shortDate } from "@/lib/shared/format";
import { fileTitle, linkService } from "@/lib/shared/link-service";
import type { DocLink } from "@/lib/shared/types";
import { keyOf, type PrIndex, type PrRef, type Task } from "./board";
import { ProjectBadge } from "./project-badge";

type Props = {
  task: Task;
  col: string;
  project: Project | undefined;
  /** The PRs the card is about (its own link, or #numbers in the title). */
  refs: PrRef[];
  prIndex: PrIndex | null;
  /** Document links from the journal, for naming Google files linked on the card. */
  docs: DocLink[] | null;
  today: string;
  /** The drop-slot placeholder or the lifted copy: not focusable, not draggable. */
  ghost?: boolean;
  onPress?: (e: React.PointerEvent<HTMLElement>) => void;
  onKeyDown?: (e: React.KeyboardEvent) => void;
  onEdit: () => void;
  onOpenRef: (ref: PrRef) => void;
};

/* Buttons inside the card must not start a drag or trigger the card's own keys. */
const inner = {
  onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
  onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation(),
};

/** A PR's live status, or "Merged or closed" when its repository loaded but the PR is no longer open. */
function prStatus(ref: PrRef, prIndex: PrIndex | null) {
  const live = prIndex?.prs[keyOf(ref)];
  if (live) return { label: live.label, tone: live.tone };
  return prIndex?.repos.includes(ref.repo.toLowerCase()) ? { label: "Merged or closed", tone: "grey" } : null;
}

/** One Kanban card: title, priority, linked PRs with their status, a document link, project, and due date. */
export default function KanbanCard(props: Props) {
  const {
    task,
    col,
    project,
    refs,
    prIndex,
    docs,
    today,
    ghost = false,
    onPress,
    onKeyDown,
    onEdit,
    onOpenRef,
  } = props;
  const open = col !== "done";
  const late = task.due && open && task.due < today;
  const dueToday = task.due === today && open;
  const live = task.auto && task.pr ? prIndex?.prs[keyOf(task.pr)] : undefined;
  const first = refs[0];
  /* Google links show the app's icon and the file's name (from the journal), or the app's name. */
  const service = task.link ? linkService(task.link) : null;
  const linkText =
    task.linkTitle ?? fileTitle(service, docs) ?? service?.name ?? task.link?.replace(/^https?:\/\/(www\.)?/i, "");
  const label = [
    `${task.title}.`,
    `${task.priority} priority.`,
    `${project?.name ?? "No project"}.`,
    task.due ? `Due ${shortDate(task.due)}.` : "",
    first ? `Press Enter to show PR #${first.number} in the PR stack,` : "Press Enter to edit,",
    "Alt and arrow keys to move.",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <article
      data-card={ghost ? undefined : task.id}
      tabIndex={ghost ? -1 : 0}
      role="button"
      aria-label={label}
      title={first ? `Show #${first.number} in the PR stack` : undefined}
      className={`kCard${ghost ? " ghost" : ""}${first ? " kPrCard" : ""}`}
      onPointerDown={ghost ? undefined : onPress}
      onKeyDown={onKeyDown}
    >
      <div className="kCardTop">
        <span className="kTitle">{task.title}</span>
        <span className="kCardTools">
          {first && (
            <button className="kEdit" {...inner} onClick={onEdit} aria-label={`Edit “${task.title}”`} title="Edit task">
              <Pencil size={13} />
            </button>
          )}
          <span className={`kPriority ${task.priority}`}>{task.priority}</span>
        </span>
      </div>

      {refs.length > 0 && (
        <ul className="kRefs" aria-label="Pull requests">
          {refs.map((ref) => {
            const status = prStatus(ref, prIndex);
            return (
              <li key={keyOf(ref)}>
                <button
                  className="kRef"
                  {...inner}
                  onClick={() => onOpenRef(ref)}
                  title={`Show #${ref.number} in the PR stack`}
                >
                  <GitPullRequest size={13} aria-hidden="true" />
                  <b>#{ref.number}</b>
                  {status && <i className={`todayPill ${status.tone}`}>{status.label}</i>}
                </button>
                <a
                  className="kSubLink"
                  href={prIndex?.prs[keyOf(ref)]?.url ?? ref.url}
                  target="_blank"
                  rel="noreferrer"
                  {...inner}
                  aria-label={`Open #${ref.number} on GitHub`}
                  title="Open on GitHub"
                >
                  <ExternalLink size={13} />
                </a>
              </li>
            );
          })}
        </ul>
      )}

      {task.link && (
        <a
          className="kLink"
          href={task.link}
          target="_blank"
          rel="noreferrer"
          {...inner}
          title={
            task.linkAuto
              ? `Matched from your journal: ${task.linkTitle}`
              : service
                ? `${service.name}: ${linkText}`
                : task.link
          }
        >
          {service ? (
            <GoogleAppIcon kind={service.kind} />
          ) : task.linkAuto ? (
            <FileText size={13} aria-hidden="true" />
          ) : (
            <Link2 size={13} aria-hidden="true" />
          )}
          <span>{linkText}</span>
        </a>
      )}

      <div className="kCardFoot">
        <ProjectBadge project={project} id={task.project} />
        {task.auto &&
          (live && !live.mine ? (
            <span className="kSynced reviewing" title={`You review this PR by @${live.author}`}>
              Reviewing · @{live.author}
            </span>
          ) : (
            <span className="kSynced" title="Created from your open PR on GitHub">
              Synced · yours
            </span>
          ))}
        {task.due && (
          <time
            className={`kDue${late ? " late" : ""}${dueToday ? " soon" : ""}`}
            dateTime={task.due}
            title={`Due ${shortDate(task.due)}`}
          >
            <CalendarDays size={12} aria-hidden="true" />
            {late ? `Overdue · ${shortDate(task.due)}` : dueToday ? "Due today" : `Due ${shortDate(task.due)}`}
          </time>
        )}
      </div>
    </article>
  );
}
