"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { api, messageOf } from "@/lib/client/api";
import { STORAGE_KEYS, store } from "@/lib/client/browser";
import { projects, type Project } from "@/lib/config";
import { Dialog } from "../ui/dialog";

/* "Add project" from the scope bar's + button. The project is saved to config/workbench.json (see
 * lib/server/project-config.ts); the page then reloads so the picker, board, PR stack, Projects list, and
 * history all read the new list. */

type Props = { onClose: () => void; onToast: (message: string) => void };

const EMPTY = { name: "", short: "", repo: "", prKeywords: "", historyKeywords: "", description: "", brief: "" };
type Draft = typeof EMPTY;

const repos = [...new Set(projects.map((p) => p.repo))];

export default function AddProjectDialog({ onClose, onToast }: Props) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setError("");
  };
  /* A repository other projects use needs PR keywords, or this project would show all of its PRs. */
  const shared = repos.some((r) => r.toLowerCase() === draft.repo.trim().toLowerCase());

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const body = await api.send<{ project: Project; rebuild: boolean }>(
        "/api/projects",
        { ...draft, historyKeywords: draft.historyKeywords || draft.short },
        "Could not save the project.",
      );
      store.setText(STORAGE_KEYS.prScope, body.project.id);
      if (body.rebuild) {
        onToast(`Added ${body.project.short}. Rebuild and restart Workbench to see it.`);
        onClose();
      } else {
        onToast(`Added ${body.project.short}.`);
        setTimeout(() => window.location.reload(), 600);
      }
    } catch (err) {
      setError(messageOf(err, "Could not save the project."));
      setSaving(false);
    }
  }

  const field = (key: keyof Draft, label: string, input: React.ReactNode, help?: string, optional = false) => (
    <div className="kField">
      <label htmlFor={`p-${key}`}>
        {label} {optional && <span className="kOptional">optional</span>}
      </label>
      {input}
      {help && <p className="kNote">{help}</p>}
    </div>
  );
  const text = (key: keyof Draft, placeholder: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input
      id={`p-${key}`}
      type="text"
      value={draft[key]}
      placeholder={placeholder}
      onChange={(e) => set({ [key]: e.target.value })}
      {...extra}
    />
  );

  return (
    <Dialog
      title="New project"
      className="kDialog"
      onClose={onClose}
      subtitle={<p className="kDialogSub">Adds a project to the picker, the board, pull requests, and Projects.</p>}
    >
      <form onSubmit={submit} className="kForm projectForm">
        <div className="kFormRow">
          {field("name", "Name", text("name", "Billing Service", { required: true, autoFocus: true, maxLength: 60 }))}
          {field(
            "short",
            "Short label",
            text("short", "Billing", { required: true, maxLength: 20 }),
            "Used on chips and tags.",
          )}
        </div>
        {field(
          "repo",
          "GitHub repository",
          <>
            {text("repo", "owner/name", { required: true, list: "p-repos", pattern: "[\\w.\\-]+/[\\w.\\-]+" })}
            <datalist id="p-repos">
              {repos.map((r) => (
                <option key={r} value={r} />
              ))}
            </datalist>
          </>,
        )}
        {field(
          "prKeywords",
          "PR keywords",
          text("prKeywords", "billing, invoice", { required: shared }),
          shared
            ? "Another project uses this repository: only PRs whose title or branch has one of these words belong here."
            : "Comma-separated words in a PR's title or branch. Leave empty when the whole repository is this project.",
          !shared,
        )}
        {field(
          "historyKeywords",
          "History keywords",
          text("historyKeywords", draft.short ? draft.short.toLowerCase() : "billing, invoice, payments"),
          "Comma-separated words that tie Claude Code sessions and journal lines to this project. Empty: the short label.",
          true,
        )}
        {field(
          "description",
          "Description",
          <textarea
            id="p-description"
            required
            rows={3}
            maxLength={400}
            placeholder="What the project is, in one or two sentences."
            value={draft.description}
            onChange={(e) => set({ description: e.target.value })}
          />,
        )}
        {field(
          "brief",
          "Start here",
          <textarea
            id="p-brief"
            rows={2}
            maxLength={300}
            placeholder="What to read or check first when you pick this project up."
            value={draft.brief}
            onChange={(e) => set({ brief: e.target.value })}
          />,
          undefined,
          true,
        )}
        {error && (
          <p className="kNote kError" role="alert">
            {error}
          </p>
        )}
        <div className="kActions">
          <span className="kActionsEnd">
            <button type="button" className="secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="primary" disabled={saving}>
              <Check size={16} /> {saving ? "Saving…" : "Add project"}
            </button>
          </span>
        </div>
      </form>
    </Dialog>
  );
}
