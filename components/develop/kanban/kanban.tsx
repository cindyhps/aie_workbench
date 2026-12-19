"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, GripVertical, Plus, RotateCcw } from "lucide-react";
import { OTHER, projects } from "@/lib/config";
import { isoDay } from "@/lib/shared/format";
import type { DocLink } from "@/lib/shared/types";
import { api } from "@/lib/client/api";
import { STORAGE_KEYS, store } from "@/lib/client/browser";
import { COLUMN_TITLES, KanbanService, keyOf, uid, type Board, type PrIndex, type PrRef, type Task } from "./board";
import KanbanCard from "./kanban-card";
import { TaskDialog, type Editing } from "./task-dialog";
import { useBoardDrag } from "./use-board-drag";
import { BoardStore } from "./board-store";

/* Task board. Cards and columns can be dragged (see use-board-drag.ts) or moved with the keyboard. Cards for
 * open PRs are synced from GitHub, and other cards are matched to documents from the journal (see board.ts).
 * The board is saved in Workbench's SQLite file through /api/kanban (see board-store.ts). */

/** Below this board width, Done folds into a slim rail on the right. */
const WIDE_BOARD = 1100;

type Props = {
  /** "all" or a project id: the Develop page's project choice. Only this project's cards are shown. */
  scope: string;
  prIndex: PrIndex | null;
  onOpenPr: (n: number, project: string) => void;
  /** Card count per project id (and "all"), for the page's project switcher. */
  onCounts?: (counts: Record<string, number>) => void;
  /** Section heading shown at the left of the toolbar row, next to "New task". */
  heading?: React.ReactNode;
};

export default function Kanban({ scope, prIndex, onOpenPr, onCounts, heading }: Props) {
  const service = useMemo(() => new KanbanService(projects), []);
  const [board, setBoard] = useState<Board>(() => service.sampleBoard());
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const boardStore = useMemo(
    () =>
      new BoardStore({
        onResult: setSaveError,
        onReload: (saved) => setBoard(service.restore(saved)),
      }),
    [service],
  );
  const [editing, setEditing] = useState<Editing | null>(null);
  const [announce, setAnnounce] = useState("");
  const [narrow, setNarrow] = useState(false);
  const [doneHidden, setDoneHidden] = useState(true);
  const [docs, setDocs] = useState<DocLink[] | null>(null);
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const today = isoDay();

  const visible = (t: Task) => scope === "all" || t.project === scope;
  const visibleIn = (col: string) => board.cols[col].filter(visible);

  /* ---------- Load, save, and sync ---------- */
  useEffect(() => {
    if (store.text(STORAGE_KEYS.kanbanDoneHidden) === "0") setDoneHidden(false);
    let cancelled = false;
    boardStore
      .load()
      .then(({ board: saved, imported }) => {
        if (cancelled) return;
        const restored = service.restore(saved);
        setBoard(restored);
        if (imported) boardStore.save(restored, true);
        setReady(true);
      })
      .catch((error: Error) => !cancelled && setLoadError(error.message));
    api
      .get<{ links: DocLink[] }>("/api/links")
      .then((body) => setDocs(body.links))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [service, boardStore]);
  /* Saves after every change once loaded. The first run re-sends the loaded board, which the server sees as
   * unchanged and skips. */
  useEffect(() => {
    if (ready) boardStore.save(board);
  }, [board, ready, boardStore]);
  useEffect(() => {
    if (ready) store.setText(STORAGE_KEYS.kanbanDoneHidden, doneHidden ? "1" : "0");
  }, [doneHidden, ready]);
  useEffect(() => {
    if (ready && prIndex) setBoard((b) => service.syncPullRequests(b, prIndex));
  }, [ready, prIndex, service]);
  useEffect(() => {
    if (ready && docs) setBoard((b) => service.linkDocuments(b, docs));
  }, [ready, docs, board, service]);
  useEffect(() => {
    onCounts?.(KanbanService.countByProject(board, [...projects.map((p) => p.id), OTHER.id]));
  }, [board, onCounts]);
  useEffect(() => {
    if (!root) return;
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < WIDE_BOARD));
    observer.observe(root);
    return () => observer.disconnect();
  }, [root]);

  /* ---------- Moving ---------- */
  function moveCard(id: string, from: string, to: string, index: number) {
    setBoard((b) => KanbanService.moveCard(b, id, from, to, index, visible));
    if (from !== to) setAnnounce(`Moved to ${COLUMN_TITLES[to]}`);
  }
  const moveColumn = (id: string, index: number) => setBoard((b) => KanbanService.moveColumn(b, id, index));
  const dnd = useBoardDrag({ board, visibleIn, onMoveCard: moveCard, onMoveColumn: moveColumn, onClickCard: activate });
  const { drag } = dnd;

  /** Keyboard: Alt+←/→ moves a card between columns, Alt+↑/↓ reorders it, Enter opens it. */
  function cardKey(e: React.KeyboardEvent, task: Task, col: string) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      activate(task, col);
      return;
    }
    if (!e.altKey) return;
    const list = visibleIn(col);
    const i = list.findIndex((t) => t.id === task.id);
    const c = board.order.indexOf(col);
    let to = col;
    let index = i;
    if (e.key === "ArrowLeft" && c > 0) [to, index] = [board.order[c - 1], 0];
    else if (e.key === "ArrowRight" && c < board.order.length - 1) [to, index] = [board.order[c + 1], 0];
    else if (e.key === "ArrowUp" && i > 0) index = i - 1;
    else if (e.key === "ArrowDown" && i < list.length - 1) index = i + 1;
    else return;
    e.preventDefault();
    moveCard(task.id, col, to, index);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-card="${task.id}"]`)?.focus());
  }

  /* ---------- Opening, saving, deleting ---------- */
  /** A PR opens in the PR stack while it is open in a known project, otherwise on GitHub. */
  function openRef(ref: PrRef) {
    const live = prIndex?.prs[keyOf(ref)];
    if (live?.project) onOpenPr(ref.number, live.project);
    else window.open(live?.url ?? ref.url, "_blank", "noopener,noreferrer");
  }
  /** Clicking a card about a PR opens the PR; other cards open the editor. */
  function activate(task: Task, col: string) {
    const refs = service.refsOf(task);
    if (refs.length) openRef(refs[0]);
    else setEditing({ task, col, isNew: false });
  }
  function newTask() {
    const project = scope !== "all" ? scope : projects[0].id;
    setEditing({ task: { id: uid(), title: "", priority: "medium", project }, col: board.order[0], isNew: true });
  }
  function restoreDismissed() {
    setBoard((b) => (prIndex ? service.syncPullRequests({ ...b, dismissed: [] }, prIndex) : { ...b, dismissed: [] }));
  }

  /* ---------- Rendering ---------- */
  function renderCard(task: Task, col: string, ghost = false) {
    return (
      <KanbanCard
        key={task.id}
        task={task}
        col={col}
        project={service.project(task.project)}
        refs={service.refsOf(task)}
        prIndex={prIndex}
        docs={docs}
        today={today}
        ghost={ghost}
        onPress={(e) => dnd.pressCard(e, task.id, col)}
        onKeyDown={(e) => cardKey(e, task, col)}
        onEdit={() => setEditing({ task, col, isNew: false })}
        onOpenRef={openRef}
      />
    );
  }

  /** A column's cards; while dragging, the dragged card leaves its place and a ghost marks the drop slot. */
  function cardsFor(col: string) {
    const list = visibleIn(col);
    if (drag?.kind !== "card") return list.map((t) => renderCard(t, col));
    const rest = list.filter((t) => t.id !== drag.id).map((t) => renderCard(t, col));
    if (drag.col === col) {
      const task = board.cols[drag.from].find((t) => t.id === drag.id);
      if (task) rest.splice(drag.index, 0, renderCard(task, col, true));
    }
    return rest;
  }

  const order = drag?.kind === "col" ? KanbanService.moveColumn(board, drag.id, drag.index).order : board.order;
  /* Folded Done stays a drop target, so a card can still be dropped on the rail. */
  const railed = (key: string) => key === "done" && narrow && doneHidden;
  /* Columns never shrink below a readable width; when they do not fit, the board scrolls sideways. */
  const template = order.map((k) => (railed(k) ? "52px" : "minmax(var(--kcol-min), 1fr)")).join(" ");
  const over = (key: string) => drag?.kind === "card" && drag.col === key;

  return (
    <section ref={setRoot} className={`kanban${drag ? " dragging" : ""}${narrow ? " narrow" : ""}`}>
      <div className="kToolbar">
        {heading}
        {!!board.dismissed?.length && (
          <button
            className="textButton"
            onClick={restoreDismissed}
            title="Add the PR cards you deleted back to the board"
          >
            <RotateCcw size={15} /> Restore PR cards
          </button>
        )}
        <button className="primary" onClick={newTask}>
          <Plus size={17} /> New task
        </button>
      </div>
      {(loadError || saveError) && (
        <p className="stackNotice kNotice" role="alert">
          {loadError
            ? `${loadError} The board below is a sample and is not saved.`
            : `${saveError} Changes stay on screen and are saved with the next change.`}
        </p>
      )}

      <div className="kBoard" style={{ gridTemplateColumns: template }}>
        {order.map((key) => {
          const count = visibleIn(key).length;
          const title = COLUMN_TITLES[key] ?? key;
          if (railed(key))
            return (
              <div
                key={key}
                ref={(el) => {
                  dnd.columnRef(key)(el);
                  dnd.bodyRef(key)(null);
                }}
                className={`kColumn kRail${over(key) ? " over" : ""}`}
              >
                <button
                  className="kRailButton"
                  onClick={() => setDoneHidden(false)}
                  aria-label={`Show ${title} column, ${count} tasks`}
                  title="Show Done"
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                  <span>{title}</span>
                  <span className="kCount">{count}</span>
                </button>
              </div>
            );
          return (
            <div
              key={key}
              ref={dnd.columnRef(key)}
              className={`kColumn${drag?.kind === "col" && drag.id === key ? " ghost" : ""}${over(key) ? " over" : ""}`}
            >
              <div className="kColumnHead">
                <div>
                  <h2>{title}</h2>
                  <span className="kCount">{count}</span>
                </div>
                {key === "done" && narrow && (
                  <button
                    className="kHandle kHide"
                    onClick={() => setDoneHidden(true)}
                    aria-label="Hide Done column"
                    title="Hide Done to the right"
                  >
                    <ChevronRight size={15} />
                  </button>
                )}
                <button
                  className="kHandle"
                  aria-label={`Drag ${title} column`}
                  title="Drag to reorder columns"
                  onPointerDown={(e) => dnd.pressColumn(e, key)}
                  onKeyDown={(e) => {
                    const i = board.order.indexOf(key);
                    if (e.key === "ArrowLeft" && i > 0) moveColumn(key, i - 1);
                    if (e.key === "ArrowRight" && i < board.order.length - 1) moveColumn(key, i + 1);
                  }}
                >
                  <GripVertical size={15} />
                </button>
              </div>
              <div className="kCards" ref={dnd.bodyRef(key)}>
                {/* A long column scrolls inside a box about 3–4 cards tall; while dragging it opens fully so every slot is reachable. */}
                <div className={`kScroll${drag?.kind !== "card" ? " on" : ""}${count > 3 ? " long" : ""}`}>
                  {cardsFor(key)}
                </div>
                {!count && !over(key) && (
                  <p className="kEmpty">
                    No tasks
                    {scope !== "all"
                      ? ` for ${service.project(scope)?.short ?? (scope === OTHER.id ? OTHER.short : "")}`
                      : ""}
                    .
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {drag && <DragLift drag={drag} board={board} renderCard={renderCard} />}
      <p className="srOnly" aria-live="polite">
        {announce}
      </p>

      {editing && (
        <TaskDialog
          key={`${editing.task.id}:${editing.isNew}`}
          editing={editing}
          service={service}
          columns={board.order}
          currentColumn={KanbanService.columnOf(board, editing.task.id) ?? editing.col}
          cardForPr={(prKey, exceptId) =>
            KanbanService.allTasks(board).find((t) => t.id !== exceptId && t.pr && keyOf(t.pr) === prKey)
          }
          onSave={(task, col, isNew) => {
            setBoard((b) => KanbanService.saveTask(b, task, col, isNew));
            setEditing(null);
          }}
          onDelete={(task) => {
            setBoard((b) => KanbanService.removeTask(b, task));
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

/** The lifted copy that follows the pointer while dragging. */
function DragLift({
  drag,
  board,
  renderCard,
}: {
  drag: NonNullable<ReturnType<typeof useBoardDrag>["drag"]>;
  board: Board;
  renderCard: (task: Task, col: string, ghost: boolean) => React.ReactNode;
}) {
  const pos = { width: drag.w, transform: `translate(${drag.x - drag.dx}px, ${drag.y - drag.dy}px)` };
  if (drag.kind === "col")
    return (
      <div className="kOverlay kLiftCol" aria-hidden="true" style={{ ...pos, height: drag.h }}>
        <div className="kLiftInner">
          <span>{COLUMN_TITLES[drag.id] ?? drag.id}</span>
        </div>
      </div>
    );
  const task = board.cols[drag.from]?.find((t) => t.id === drag.id);
  if (!task) return null;
  return (
    <div className="kOverlay kLift" aria-hidden="true" style={pos}>
      <div className="kLiftInner">{renderCard(task, drag.col, true)}</div>
    </div>
  );
}
