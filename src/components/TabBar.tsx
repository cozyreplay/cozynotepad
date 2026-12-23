import { useCallback, useEffect, useRef, useState } from "react";
import { type Doc, isDirty } from "../hooks/useDocument";
import { documentTitle } from "../lib/text";
import { Menu, type MenuItem } from "./Menu";

interface Props {
  tabs: Doc[];
  activeId: number;
  disabled: boolean;
  canReopen: boolean;
  onSelect: (id: number) => void;
  onClose: (id: number) => void;
  onCloseMany: (ids: number[]) => void;
  onReopen: () => void;
  /** Moves a tab so that `to` other tabs come before it. */
  onMove: (id: number, to: number) => void;
}

/** How far the pointer must travel before a press on a tab becomes a drag. */
const DRAG_THRESHOLD = 5;

interface Drag {
  id: number;
  pointer: number;
  startX: number;
  moving: boolean;
}

type Popup = { kind: "tab"; id: number; x: number; y: number } | { kind: "list"; x: number; y: number };

export function TabBar({
  tabs,
  activeId,
  disabled,
  canReopen,
  onSelect,
  onClose,
  onCloseMany,
  onReopen,
  onMove,
}: Props) {
  const list = useRef<HTMLDivElement>(null);
  const active = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  const [popup, setPopup] = useState<Popup | null>(null);
  const closePopup = useCallback(() => setPopup(null), []);

  // Drag to reorder. Pointer events, as the window's file drop handling in
  // Tauri takes over the webview's own drag and drop.
  const drag = useRef<Drag | null>(null);
  const [dragging, setDragging] = useState<{ id: number; slot: number } | null>(null);
  const justDragged = useRef(false);

  useEffect(() => {
    active.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeId, tabs.length]);

  useEffect(() => {
    const element = list.current!;
    const measure = () => setOverflowing(element.scrollWidth > element.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    for (const child of element.children) observer.observe(child);
    return () => observer.disconnect();
  }, [tabs]);

  /** Where the dragged tab would land: how many of the other tabs lie left of the pointer. */
  function slotAt(id: number, x: number) {
    let slot = 0;
    for (const element of list.current!.querySelectorAll<HTMLElement>("[data-tab]")) {
      if (Number(element.dataset.tab) === id) continue;
      const box = element.getBoundingClientRect();
      if (x > box.left + box.width / 2) slot++;
    }
    return slot;
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || e.pointerId !== current.pointer) return;
    // Released outside the tab before it became a drag, so no pointerup came here.
    if (!(e.buttons & 1)) {
      drag.current = null;
      setDragging(null);
      return;
    }
    if (!current.moving) {
      if (Math.abs(e.clientX - current.startX) < DRAG_THRESHOLD) return;
      current.moving = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const box = list.current!.getBoundingClientRect();
    // Keep scrolling while the pointer rests near an edge.
    if (e.clientX < box.left + 24) list.current!.scrollLeft -= 16;
    else if (e.clientX > box.right - 24) list.current!.scrollLeft += 16;
    setDragging({ id: current.id, slot: slotAt(current.id, e.clientX) });
  }

  function endDrag(e: React.PointerEvent<HTMLDivElement>, drop: boolean) {
    const current = drag.current;
    if (!current || e.pointerId !== current.pointer) return;
    drag.current = null;
    setDragging(null);
    if (!current.moving) return;
    // The click that follows a drag must not select the tab it ended on.
    justDragged.current = true;
    setTimeout(() => (justDragged.current = false), 0);
    if (drop) onMove(current.id, slotAt(current.id, e.clientX));
  }

  function itemsFor(id: number): MenuItem[] {
    const index = tabs.findIndex((t) => t.id === id);
    return [
      { label: "Close", hint: "Ctrl+W", disabled, onSelect: () => onClose(id) },
      {
        label: "Close Others",
        disabled: disabled || tabs.length < 2,
        onSelect: () => onCloseMany(tabs.filter((t) => t.id !== id).map((t) => t.id)),
      },
      {
        label: "Close to the Right",
        disabled: disabled || index === tabs.length - 1,
        onSelect: () => onCloseMany(tabs.slice(index + 1).map((t) => t.id)),
      },
      {
        label: "Reopen Closed Tab",
        hint: "Ctrl+Shift+T",
        separatorBefore: true,
        disabled: disabled || !canReopen,
        onSelect: onReopen,
      },
    ];
  }

  const listItems: MenuItem[] = tabs.map((tab) => ({
    label: `${isDirty(tab) ? "• " : ""}${documentTitle(tab.name, tab.contents)}`,
    current: tab.id === activeId,
    disabled,
    onSelect: () => onSelect(tab.id),
  }));

  const others = dragging ? tabs.filter((t) => t.id !== dragging.id) : [];

  return (
    <div className="flex shrink-0 border-b border-line bg-chrome text-sm">
      <div
        ref={list}
        role="tablist"
        // The wheel scrolls the tabs sideways, as in browsers. Ctrl+wheel is text zoom.
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey || e.deltaX !== 0 || e.deltaY === 0) return;
          list.current!.scrollLeft += e.deltaY;
        }}
        className="flex min-w-0 flex-1 overflow-x-auto [scrollbar-width:thin]"
      >
        {tabs.map((tab) => {
          const selected = tab.id === activeId;
          const name = documentTitle(tab.name, tab.contents);
          // A bar on the edge of the tab that the dragged one would go before (or after the last).
          const before = dragging && others[dragging.slot]?.id === tab.id;
          const after = dragging && dragging.slot === others.length && others.at(-1)?.id === tab.id;
          return (
            <div
              key={tab.id}
              data-tab={tab.id}
              ref={selected ? active : undefined}
              onPointerDown={(e) => {
                if (e.button !== 0 || disabled || (e.target as HTMLElement).closest("[data-close]")) return;
                drag.current = { id: tab.id, pointer: e.pointerId, startX: e.clientX, moving: false };
              }}
              onPointerMove={onPointerMove}
              onPointerUp={(e) => endDrag(e, true)}
              onPointerCancel={(e) => endDrag(e, false)}
              onContextMenu={(e) => {
                e.preventDefault();
                setPopup({ kind: "tab", id: tab.id, x: e.clientX, y: e.clientY });
              }}
              // Middle click closes, as in browsers.
              onMouseDown={(e) => e.button === 1 && e.preventDefault()}
              onAuxClick={(e) => e.button === 1 && !disabled && onClose(tab.id)}
              className={`flex shrink-0 touch-pan-x items-center border-r border-line pr-1 select-none ${selected ? "bg-paper" : "text-muted hover:bg-line"} ${dragging?.id === tab.id ? "opacity-50" : ""} ${before ? "shadow-[inset_2px_0_0_var(--color-accent)]" : ""} ${after ? "shadow-[inset_-2px_0_0_var(--color-accent)]" : ""}`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={selected}
                disabled={disabled}
                onClick={() => !justDragged.current && onSelect(tab.id)}
                title={name}
                className="max-w-48 truncate py-1.5 pr-1 pl-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
              >
                {isDirty(tab) && <span className="text-accent">• </span>}
                {name}
              </button>
              <button
                type="button"
                data-close
                aria-label={`Close ${name}`}
                title="Close (Ctrl+W)"
                disabled={disabled}
                onClick={() => onClose(tab.id)}
                className="rounded px-1.5 text-muted hover:bg-line hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
              >
                ×
              </button>
            </div>
          );
        })}
      </div>

      {overflowing && (
        <button
          type="button"
          aria-label="All tabs"
          aria-haspopup="menu"
          title="All tabs"
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            setPopup({ kind: "list", x: box.right, y: box.bottom });
          }}
          className="shrink-0 border-l border-line px-2.5 text-muted hover:bg-line hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        >
          ▾
        </button>
      )}

      {popup?.kind === "tab" && (
        <Menu label="Tab" x={popup.x} y={popup.y} items={itemsFor(popup.id)} onClose={closePopup} />
      )}
      {popup?.kind === "list" && (
        <Menu label="All tabs" x={popup.x} y={popup.y} alignRight items={listItems} onClose={closePopup} />
      )}
    </div>
  );
}
