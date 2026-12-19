"use client";

import { useState } from "react";
import { Check, Clipboard, ExternalLink, GitBranch, GitPullRequest, Plus, Sparkles } from "lucide-react";
import { cleanTitle, type PrStack, type StackPr } from "@/lib/shared/pr-stack";
import { copyText } from "@/lib/client/browser";
import type { ProjectPrs } from "@/lib/client/pr-workspace";
import type { Checkpoints } from "@/lib/client/use-checkpoints";
import { Dialog } from "../ui/dialog";
import { Segmented } from "../ui/segmented";
import PrFlowPanel from "./pr-flow";
import PrTimeline from "./pr-timeline";

/** Assistants the review prompt can be opened in. */
const PROVIDERS = { Claude: "https://claude.ai/new", ChatGPT: "https://chatgpt.com/" } as const;
type Provider = keyof typeof PROVIDERS;

type Props = {
  group: ProjectPrs;
  selected: StackPr | null;
  live: boolean;
  checkpoints: Checkpoints;
  onToast: (message: string) => void;
};

/** Side panel for the selected PR: its base, next step, checkpoint note, a review prompt to copy, and Explain flow. */
export default function TaskContext({ group, selected, live, checkpoints, onToast }: Props) {
  const [provider, setProvider] = useState<Provider>("Claude");
  const [dialog, setDialog] = useState<"" | "checkpoint" | "review">("");
  const stack = group.stack;
  const note = selected ? checkpoints.noteFor(selected.number) : "";
  const base = selected ? (selected.parent ? `#${selected.parent}` : selected.base) : "";

  return (
    <aside className="context surface" aria-label="Task context">
      <div className="contextTop">
        <span className="contextIcon">
          <Sparkles size={18} />
        </span>
        <div>
          <h2>Task context</h2>
          <p>
            {group.project.short}
            {selected ? ` · PR #${selected.number}` : live ? " · no open PRs" : ""}
          </p>
        </div>
      </div>

      {!selected || !stack ? (
        <div className="contextBody">
          <p className="quiet">
            {live ? "Pick a pull request in the stack to see its next step." : "Waiting for GitHub…"}
          </p>
        </div>
      ) : (
        <div className="contextBody">
          <div className="date">SELECTED PULL REQUEST</div>
          <h3>
            #{selected.number} {cleanTitle(selected.title)}
          </h3>
          <div className="contextMeta">
            <GitBranch size={15} /> Base <code>{base}</code>
          </div>
          <hr />
          <a className="textButton" href={selected.url} target="_blank" rel="noreferrer">
            <ExternalLink size={15} /> Open on GitHub
          </a>
          <div className="contextLine">
            <strong>Next step</strong>
            <p>{stack.state(selected).next}</p>
          </div>
          <div className="contextLine">
            <strong>Checkpoint</strong>
            <p>{note || "Add a note to carry this work into your next session."}</p>
          </div>
          <button className="textButton saveNote" onClick={() => setDialog("checkpoint")}>
            <Plus size={15} /> {note ? "Edit checkpoint" : "Save checkpoint"}
          </button>
          <PrTimeline repo={group.project.repo} number={selected.number} />
          <hr />
          <h4>Prepare review</h4>
          <Segmented
            label="Review provider"
            options={Object.keys(PROVIDERS) as Provider[]}
            value={provider}
            onChange={setProvider}
          />
          <button className="primary wide" onClick={() => setDialog("review")}>
            <GitPullRequest size={17} /> Review PR
          </button>
          <p className="quiet panelNote">Preview the prompt before opening {provider}.</p>
          <PrFlowPanel repo={group.project.repo} number={selected.number} onToast={onToast} />
        </div>
      )}

      {selected && stack && dialog === "review" && (
        <ReviewDialog
          prompt={reviewPrompt(selected, stack, note)}
          provider={provider}
          onToast={onToast}
          onClose={() => setDialog("")}
        />
      )}
      {selected && dialog === "checkpoint" && (
        <CheckpointDialog
          initial={note}
          onSave={(value) => {
            setDialog("");
            checkpoints
              .save(selected.number, value)
              .then((ok) => onToast(ok ? "Checkpoint saved" : "Could not save the checkpoint"));
          }}
          onClose={() => setDialog("")}
        />
      )}
    </aside>
  );
}

/** The prompt carries the PR's metadata and the checkpoint; the user pastes the diff after it. */
function reviewPrompt(pr: StackPr, stack: PrStack, note: string) {
  return [
    `Review PR #${pr.number}: ${pr.title}`,
    `Base: ${pr.parent ? `#${pr.parent}` : pr.base}`,
    `Branch: ${pr.head}`,
    `Next step: ${stack.state(pr).next}`,
    ...(note ? [`Checkpoint: ${note}`] : []),
    "Focus on correctness, regressions, and missing tests. Cite file and line when available.",
  ].join("\n");
}

function ReviewDialog({
  prompt,
  provider,
  onToast,
  onClose,
}: {
  prompt: string;
  provider: Provider;
  onToast: (message: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog title="Review prompt" onClose={onClose} focusClose>
      <textarea aria-label="Preview review prompt" readOnly value={prompt} rows={9} />
      <p className="quiet">
        The prompt carries the PR&apos;s metadata and your checkpoint. Paste the diff after it, or let the assistant
        read the PR link.
      </p>
      <div className="actions">
        <button className="primary" onClick={() => copyText(prompt, onToast)}>
          <Clipboard size={16} /> Copy prompt
        </button>
        <a className="secondary" href={PROVIDERS[provider]} target="_blank" rel="noreferrer">
          Open {provider}
        </a>
      </div>
    </Dialog>
  );
}

function CheckpointDialog({
  initial,
  onSave,
  onClose,
}: {
  initial: string;
  onSave: (note: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(initial);
  return (
    <Dialog title="Save checkpoint" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (text.trim()) onSave(text.trim());
        }}
      >
        <label>
          What should your next session know?
          <textarea autoFocus required value={text} onChange={(event) => setText(event.target.value)} rows={5} />
        </label>
        <button className="primary" type="submit">
          <Check size={16} /> Save
        </button>
      </form>
    </Dialog>
  );
}
