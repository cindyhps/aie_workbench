"use client";

import { useEffect, useRef, useState } from "react";
import type { Board, Task } from "./board";

/* Dragging cards and columns with pointer events. The dragged item follows the pointer as a lifted copy
 * while the board shows where it will land. A press that does not move is a click. Escape cancels. */

/** Pointer travel (px) before a press becomes a drag, so a click still opens the card. */
const DRAG_THRESHOLD = 5;

/** Size and pointer offset of the lifted copy. */
type Lift = { id: string; w: number; h: number; dx: number; dy: number; x: number; y: number };
/** `col`/`index`: where the card would land now. `from`: the column it was picked up in. */
export type Drag =
  (Lift & { kind: "card"; from: string; col: string; index: number }) | (Lift & { kind: "col"; index: number });
type Press = { kind: "card" | "col"; id: string; col?: string; x: number; y: number; el: HTMLElement };

type Options = {
  board: Board;
  /** The cards of a column that the current filter shows. */
  visibleIn: (col: string) => Task[];
  onMoveCard: (id: string, from: string, to: string, index: number) => void;
  onMoveColumn: (id: string, index: number) => void;
  onClickCard: (task: Task, col: string) => void;
};

export function useBoardDrag({ board, visibleIn, onMoveCard, onMoveColumn, onClickCard }: Options) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const press = useRef<Press | null>(null);
  const columns = useRef<Record<string, HTMLDivElement | null>>({});
  const bodies = useRef<Record<string, HTMLDivElement | null>>({});

  /** Drop target for a card: the column under the pointer, and the slot among its visible cards. */
  function cardTarget(x: number, y: number, id: string): { col: string; index: number } | null {
    for (const key of board.order) {
      const r = columns.current[key]?.getBoundingClientRect();
      if (!r || x < r.left || x > r.right) continue;
      const cards = Array.from(bodies.current[key]?.querySelectorAll<HTMLElement>("[data-card]") ?? []).filter(
        (c) => c.dataset.card !== id,
      );
      const above = cards.filter((c) => {
        const b = c.getBoundingClientRect();
        return b.top + b.height / 2 < y;
      });
      return { col: key, index: above.length };
    }
    return null;
  }

  /** Drop slot for a column: how many other columns sit left of the pointer. */
  function columnTarget(x: number, id: string) {
    return board.order.filter((k) => {
      const r = columns.current[k]?.getBoundingClientRect();
      return k !== id && r && r.left + r.width / 2 < x;
    }).length;
  }

  /* Listeners live on window so a drag keeps working when the pointer leaves the board. They are re-bound on
   * every render, so they always see the current board and drag. */
  useEffect(() => {
    function move(e: PointerEvent) {
      const p = press.current;
      if (!p) return;
      if (!drag) {
        if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_THRESHOLD) return;
        const r = p.el.getBoundingClientRect();
        const lift = {
          id: p.id,
          w: r.width,
          h: r.height,
          dx: p.x - r.left,
          dy: p.y - r.top,
          x: e.clientX,
          y: e.clientY,
        };
        if (p.kind === "card") {
          const index = visibleIn(p.col!).findIndex((t) => t.id === p.id);
          setDrag({ ...lift, kind: "card", from: p.col!, col: p.col!, index });
        } else setDrag({ ...lift, kind: "col", index: board.order.indexOf(p.id) });
        return;
      }
      if (drag.kind === "card")
        setDrag({ ...drag, x: e.clientX, y: e.clientY, ...(cardTarget(e.clientX, e.clientY, drag.id) ?? {}) });
      else setDrag({ ...drag, x: e.clientX, y: e.clientY, index: columnTarget(e.clientX, drag.id) });
    }
    function up() {
      const p = press.current;
      press.current = null;
      if (!drag) {
        const task = p?.kind === "card" ? board.cols[p.col!].find((t) => t.id === p.id) : undefined;
        if (task) onClickCard(task, p!.col!);
        return;
      }
      if (drag.kind === "card") onMoveCard(drag.id, drag.from, drag.col, drag.index);
      else onMoveColumn(drag.id, drag.index);
      setDrag(null);
    }
    function key(e: KeyboardEvent) {
      if (e.key === "Escape" && (drag || press.current)) {
        press.current = null;
        setDrag(null);
      }
    }
    const events: [string, EventListener][] = [
      ["pointermove", move as EventListener],
      ["pointerup", up],
      ["pointercancel", up],
      ["keydown", key as EventListener],
    ];
    events.forEach(([name, fn]) => window.addEventListener(name, fn));
    return () => events.forEach(([name, fn]) => window.removeEventListener(name, fn));
  });

  return {
    drag,
    /** onPointerDown for a card. */
    pressCard(e: React.PointerEvent<HTMLElement>, id: string, col: string) {
      if (e.button === 0) press.current = { kind: "card", id, col, x: e.clientX, y: e.clientY, el: e.currentTarget };
    },
    /** onPointerDown for a column's drag handle; the whole column is lifted. */
    pressColumn(e: React.PointerEvent<HTMLElement>, id: string) {
      if (e.button === 0) press.current = { kind: "col", id, x: e.clientX, y: e.clientY, el: columns.current[id]! };
    },
    /** Ref for a column's outer box (used to find the column under the pointer). */
    columnRef: (key: string) => (el: HTMLDivElement | null) => {
      columns.current[key] = el;
    },
    /** Ref for a column's card list (used to find the slot under the pointer). */
    bodyRef: (key: string) => (el: HTMLDivElement | null) => {
      bodies.current[key] = el;
    },
  };
}
