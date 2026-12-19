"use client";

import { useState } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  FileText,
  GitPullRequest,
  Link2,
  Trash2,
  X,
} from "lucide-react";
import { OTHER, projects } from "@/lib/config";
import { isoDay } from "@/lib/shared/format";
import { COLUMN_TITLES, PRIORITIES, keyOf, type KanbanService, type PrRef, type Task } from "./board";
import { Dialog } from "../../ui/dialog";
import { ProjectBadge } from "./project-badge";

export type Editing = { task: Task; col: string; isNew: boolean };

type Props = {
  editing: Editing;
  service: KanbanService;
  columns: string[];
  /** Column the task currently sits in (it may have moved since the dialog opened). */
  currentColumn: string;
  /** Another card already linked to this PR, if any. */
  cardForPr: (prKey: string, exceptId: string) => Task | undefined;
  onSave: (task: Task, col: string, isNew: boolean) => void;
  onDelete: (task: Task) => void;
  onClose: () => void;
};

const isUrl = (s: string) => /^https?:\/\/\S+$/i.test(s);

/** New/edit task form. Synced PR cards keep their PR link; other cards take a PR link, "#123", or any URL. */
export function TaskDialog({ editing, service, columns, currentColumn, cardForPr, onSave, onDelete, onClose }: Props) {
  const [task, setTask] = useState(editing.task);
  const [col, setCol] = useState(editing.col);
  const [linkDraft, setLinkDraft] = useState(editing.task.pr?.url ?? editing.task.link ?? "");
  const [linkError, setLinkError] = useState("");
  const set = (patch: Partial<Task>) => setTask((t) => ({ ...t, ...patch }));

  const raw = linkDraft.trim();
  const prRef = task.auto ? task.pr : service.parsePr(raw, task.project);
  const matched = task.linkAuto && raw === task.link;
  /* What the arrow opens: the PR for "#123" or a PR link, otherwise the link as typed. */
  const target = prRef?.url ?? (isUrl(raw) ? raw : "");
  const LinkIcon = prRef ? GitPullRequest : matched ? FileText : Link2;
  const help =
    linkError ||
    (task.auto
      ? "Synced from an open PR on GitHub (yours, or one you review). It moves to Done when the PR is merged or closed."
      : matched
        ? `Matched from your Daily Update journal: ${task.linkTitle}. Change or clear it if it is the wrong document.`
        : "A PR link shows its live status on the card and opens the PR stack on click.");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!task.title.trim()) return;
    let pr: PrRef | undefined = task.auto ? task.pr : undefined;
    let link: string | undefined;
    let project = task.project;
    if (raw && !task.auto) {
      pr = service.parsePr(raw, project);
      if (!pr) {
        if (!isUrl(raw)) {
          setLinkError("Paste a link that starts with https://, or #123 for a pull request in this project.");
          return;
        }
        link = raw;
      }
    }
    if (pr) {
      project = service.ownerOf(pr, project);
      const other = cardForPr(keyOf(pr), task.id);
      if (other) {
        setLinkError(`This pull request already has a card: “${other.title}”.`);
        return;
      }
    }
    /* A matched link left as is stays matched; a changed link is the user's; a cleared one is not matched again. */
    const keptAuto = !!task.linkAuto && link === task.link;
    const next: Task = {
      ...task,
      title: task.title.trim(),
      project,
      due: task.due || undefined,
      pr,
      link,
      linkTitle: keptAuto ? task.linkTitle : undefined,
      linkAuto: keptAuto || undefined,
      linkOff: task.linkOff || (!!task.linkAuto && !raw) || undefined,
    };
    for (const k of ["pr", "link", "linkTitle", "linkAuto", "linkOff", "due"] as const)
      if (next[k] === undefined) delete next[k];
    onSave(next, col, editing.isNew);
  }

  return (
    <Dialog
      title={editing.isNew ? "New task" : "Edit task"}
      className="kDialog"
      onClose={onClose}
      subtitle={
        <p className="kDialogSub">
          {editing.isNew ? (
            "Adds a card to the top of the column."
          ) : (
            <>
              <ProjectBadge project={service.project(task.project)} id={task.project} />
              <span className="kDot" aria-hidden="true">
                ·
              </span>
              {COLUMN_TITLES[currentColumn] ?? currentColumn}
              {task.auto && (
                <span className="kSyncBadge">
                  <GitPullRequest size={12} /> Synced from GitHub
                </span>
              )}
            </>
          )}
        </p>
      }
    >
      <form onSubmit={submit} className="kForm">
        <div className="kField">
          <label htmlFor="k-title">Task</label>
          <textarea
            id="k-title"
            autoFocus
            required
            rows={2}
            placeholder="What needs to happen?"
            value={task.title}
            onChange={(e) => set({ title: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
            }}
          />
        </div>
        <div className={`kFormRow${editing.isNew ? "" : " single"}`}>
          <div className="kField">
            <label htmlFor="k-project">Project</label>
            <div className="kSelect">
              <select id="k-project" value={task.project} onChange={(e) => set({ project: e.target.value })}>
                {projects.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.name}
                  </option>
                ))}
                <option value={OTHER.id}>{OTHER.name}</option>
              </select>
              <ChevronDown size={16} aria-hidden="true" />
            </div>
          </div>
          {editing.isNew && (
            <div className="kField">
              <label htmlFor="k-col">Column</label>
              <div className="kSelect">
                <select id="k-col" value={col} onChange={(e) => setCol(e.target.value)}>
                  {columns.map((k) => (
                    <option key={k} value={k}>
                      {COLUMN_TITLES[k]}
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} aria-hidden="true" />
              </div>
            </div>
          )}
        </div>
        <div className="kFormRow">
          <fieldset className="kField">
            <legend>Priority</legend>
            <div className="segmented compact kPriorityPick">
              {PRIORITIES.map((q) => (
                <button
                  type="button"
                  key={q}
                  className={q}
                  aria-pressed={task.priority === q}
                  onClick={() => set({ priority: q })}
                >
                  <i aria-hidden="true" />
                  {q[0].toUpperCase() + q.slice(1)}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="kField">
            <legend>Due date</legend>
            {task.due === undefined ? (
              <button type="button" className="kAddDue" onClick={() => set({ due: isoDay() })}>
                <CalendarDays size={15} /> Add due date
              </button>
            ) : (
              <div className="kDueField">
                <input
                  type="date"
                  required
                  aria-label="Due date"
                  value={task.due}
                  onChange={(e) => set({ due: e.target.value })}
                />
                <button
                  type="button"
                  className="iconButton"
                  onClick={() => set({ due: undefined })}
                  aria-label="Remove due date"
                  title="Remove due date"
                >
                  <X size={15} />
                </button>
              </div>
            )}
          </fieldset>
        </div>
        <div className="kField">
          <label htmlFor="k-link">
            Pull request or link <span className="kOptional">optional</span>
          </label>
          <div className={`kLinkField${linkError ? " invalid" : ""}`}>
            <div className="kLinkInput">
              <LinkIcon size={16} aria-hidden="true" />
              <input
                id="k-link"
                type="text"
                inputMode="url"
                value={linkDraft}
                disabled={!!task.auto}
                placeholder="https://… or #123"
                aria-invalid={!!linkError}
                aria-describedby="k-link-help"
                onChange={(e) => {
                  setLinkDraft(e.target.value);
                  setLinkError("");
                }}
              />
            </div>
            {target ? (
              <a
                className="iconButton"
                href={target}
                target="_blank"
                rel="noreferrer"
                aria-label="Open link in a new tab"
                title="Open in a new tab"
              >
                <ArrowUpRight size={17} />
              </a>
            ) : (
              <button
                type="button"
                className="iconButton"
                disabled
                aria-label="Open link in a new tab"
                title="Add a link first"
              >
                <ArrowUpRight size={17} />
              </button>
            )}
          </div>
          <p id="k-link-help" className={linkError ? "kNote kError" : "kNote"} role={linkError ? "alert" : undefined}>
            {help}
          </p>
        </div>
        <div className="kActions">
          {!editing.isNew && (
            <button
              type="button"
              className="textButton kDelete"
              onClick={() => {
                if (
                  window.confirm(
                    `Delete “${task.title}”?${task.auto ? " It stays off the board until you choose Restore PR cards." : ""}`,
                  )
                )
                  onDelete(task);
              }}
            >
              <Trash2 size={15} /> Delete
            </button>
          )}
          <span className="kActionsEnd">
            <button type="button" className="secondary" onClick={onClose}>
              Cancel
            </button>
            <button className="primary" type="submit">
              <Check size={16} /> {editing.isNew ? "Add task" : "Save"}
            </button>
          </span>
        </div>
      </form>
    </Dialog>
  );
}
