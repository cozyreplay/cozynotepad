import { useEffect, useRef } from "react";
import type { Doc } from "../hooks/useDocument";
import { documentTitle } from "../lib/text";

interface Props {
  tabs: Doc[];
  activeId: number;
  disabled: boolean;
  onSelect: (id: number) => void;
  onClose: (id: number) => void;
}

export function TabBar({ tabs, activeId, disabled, onSelect, onClose }: Props) {
  const active = useRef<HTMLDivElement>(null);
  useEffect(() => {
    active.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeId]);

  return (
    <div
      role="tablist"
      className="flex shrink-0 overflow-x-auto border-b border-line bg-chrome text-sm"
    >
      {tabs.map((tab) => {
        const selected = tab.id === activeId;
        const name = documentTitle(tab.name, tab.contents);
        return (
          <div
            key={tab.id}
            ref={selected ? active : undefined}
            // Middle click closes, as in browsers.
            onMouseDown={(e) => e.button === 1 && e.preventDefault()}
            onAuxClick={(e) => e.button === 1 && !disabled && onClose(tab.id)}
            className={`flex shrink-0 items-center border-r border-line pr-1 ${selected ? "bg-paper" : "text-muted hover:bg-line"}`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={selected}
              disabled={disabled}
              onClick={() => onSelect(tab.id)}
              title={name}
              className="max-w-48 truncate py-1.5 pr-1 pl-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
            >
              {tab.contents !== tab.saved && <span className="text-accent">• </span>}
              {name}
            </button>
            <button
              type="button"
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
  );
}
