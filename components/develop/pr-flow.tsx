"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, ExternalLink, Loader2, RefreshCw, Workflow } from "lucide-react";
import { api, messageOf } from "@/lib/client/api";
import { parseExplainer, type FlowStep, type PrFlow } from "@/lib/shared/pr-flow";
import { Dialog } from "../ui/dialog";
import { Inline, Outline, outline } from "../updates/journal-outline";

/* "Explain flow" in Task context: draws the selected PR's flow on the Excalidraw canvas in the background
 * (see lib/server/pr-flows.ts), then shows a process explainer: a summary, before and after, numbered steps
 * that match the boxes on the diagram, and what to check. */

const POLL_MS = 5000;

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

const KIND_LABEL: Record<FlowStep["kind"], string> = { new: "New", changed: "Changed", context: "Context" };

/** The walkthrough: summary and before/after first, then the numbered process, then the remaining sections.
 *  Older walkthroughs (no "## Process") show their sections as written. */
function Explainer({ markdown, image, number }: { markdown: string; image: string; number: number }) {
  const { intro, steps, sections } = parseExplainer(markdown);
  const lead = sections.filter((s) => /^(in one sentence|before and after)/i.test(s.head));
  const rest = sections.filter((s) => !lead.includes(s));
  const section = (s: { head: string; body: string }) => (
    <section key={s.head}>
      <h4>{s.head}</h4>
      <Outline nodes={outline(s.body)} />
    </section>
  );
  return (
    <div className="flowText">
      {lead.map(section)}
      {image && (
        <a href={image} target="_blank" rel="noreferrer" title="Open the image at full size">
          <img className="flowImage" src={image} alt={`Flow diagram of PR #${number}`} />
        </a>
      )}
      {steps.length > 0 && (
        <section>
          <h4>Process</h4>
          {intro && (
            <p className="flowIntro">
              <Inline text={intro} />
            </p>
          )}
          <ol className="flowSteps">
            {steps.map((step) => (
              <li key={step.n} className={`flowStep ${step.kind}`}>
                <span className="flowStepNo" aria-hidden="true">
                  {step.n}
                </span>
                <div>
                  <div className="flowStepHead">
                    <strong>{step.title}</strong>
                    <span className="flowStepKind">{KIND_LABEL[step.kind]}</span>
                  </div>
                  {step.where && (
                    <p className="flowStepWhere">
                      <Inline text={step.where} />
                    </p>
                  )}
                  {step.what && (
                    <p>
                      <Inline text={step.what} />
                    </p>
                  )}
                  {step.why && (
                    <p className="flowStepWhy">
                      <span>Why</span> <Inline text={step.why} />
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
      {rest.map(section)}
    </div>
  );
}

type Props = { repo: string; number: number; onToast: (message: string) => void };

export default function PrFlowPanel({ repo, number, onToast }: Props) {
  const [flow, setFlow] = useState<PrFlow | null>(null);
  const [open, setOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const query = { repo, number };

  const load = useCallback(
    () =>
      api
        .get<{ flow: PrFlow }>("/api/pr-flow", { repo, number })
        .then((body) => setFlow(body.flow))
        .catch(() => setFlow(null)),
    [repo, number],
  );

  useEffect(() => {
    setFlow(null);
    load();
  }, [load]);

  /* Poll while this PR's diagram, or another one that blocks it, is being drawn. */
  const waiting = flow?.status === "running" || !!flow?.busyWith;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, load]);

  async function start() {
    setStarting(true);
    try {
      const body = await api.post<{ flow: PrFlow }>("/api/pr-flow", "Could not start the diagram.", query);
      setFlow(body.flow);
      onToast("Drawing the flow. It takes a few minutes.");
    } catch (error) {
      onToast(messageOf(error, "Could not start the diagram."));
    } finally {
      setStarting(false);
    }
  }

  const running = flow?.status === "running";
  const done = flow?.status === "done";
  const stamp = flow?.finishedAt ?? "";
  const image =
    done && flow.image
      ? `/api/pr-flow/file?repo=${encodeURIComponent(repo)}&number=${number}&type=png&v=${encodeURIComponent(stamp)}`
      : "";

  return (
    <div className="flowPanel">
      <button
        className="secondary wide"
        onClick={done ? () => setOpen(true) : start}
        disabled={running || starting || (!done && !!flow?.busyWith)}
        title={flow?.busyWith ? `Waiting for the diagram of ${flow.busyWith} to finish` : undefined}
      >
        {running || starting ? <Loader2 size={17} className="spin" /> : <Workflow size={17} />}
        {running ? "Drawing flow…" : done ? "Show flow" : "Explain flow"}
      </button>

      {image && (
        <button className="flowThumb" onClick={() => setOpen(true)} aria-label={`Show the flow of PR #${number}`}>
          <img src={image} alt={`Flow diagram of PR #${number}`} />
        </button>
      )}

      <p className="quiet panelNote">
        {running
          ? `Started ${when(flow.startedAt!)}. Claude Code reads the PR and draws it on the Excalidraw canvas.`
          : done
            ? `Drawn ${when(stamp)}.`
            : flow?.status === "failed"
              ? `Last try failed: ${flow.error.split("\n")[0]}`
              : flow?.busyWith
                ? `Another diagram (${flow.busyWith}) is being drawn first.`
                : "Explains this PR step by step, with an Excalidraw diagram of the same steps. Read-only on GitHub."}
      </p>
      {done && (
        <button className="textButton" onClick={start} disabled={starting || !!flow.busyWith}>
          <RefreshCw size={14} /> Draw again
        </button>
      )}

      {open && flow && done && (
        <Dialog
          title={`Flow of PR #${number}`}
          subtitle={<p className="quiet">Drawn {when(stamp)} from the PR description and diff.</p>}
          onClose={() => setOpen(false)}
          focusClose
          className="flowDialog"
        >
          {flow.explanation ? (
            <Explainer markdown={flow.explanation} image={image} number={number} />
          ) : (
            <>
              {image && <img className="flowImage" src={image} alt={`Flow diagram of PR #${number}`} />}
              <p className="quiet">No walkthrough was saved for this diagram.</p>
            </>
          )}
          <div className="actions">
            <a
              className="primary"
              href={flow.canvasUrl}
              target="_blank"
              rel="noreferrer"
              title="The canvas shows the most recently drawn diagram"
            >
              <ExternalLink size={16} /> Open canvas
            </a>
            {flow.scene && (
              <a
                className="secondary"
                href={`/api/pr-flow/file?repo=${encodeURIComponent(repo)}&number=${number}&type=excalidraw`}
              >
                <Download size={16} /> Download .excalidraw
              </a>
            )}
          </div>
        </Dialog>
      )}
    </div>
  );
}
