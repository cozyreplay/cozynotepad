import { useLayoutEffect, useRef, useState } from "react";

export interface MenuItem {
  label: string;
  /** Shown at the right, e.g. a shortcut. */
  hint?: string;
  disabled?: boolean;
  /** Marks the item for the current choice in a list. */
  current?: boolean;
  separatorBefore?: boolean;
  onSelect: () => void;
}

interface Props {
  label: string;
  /** Where to open it, in window coordinates. It is kept inside the window. */
  x: number;
  y: number;
  /** Put the menu's right edge at `x`, rather than its left. */
  alignRight?: boolean;
  items: MenuItem[];
  onClose: () => void;
}

/** A small popup menu. Closes on a click elsewhere, Esc, resizing or losing focus. */
export function Menu({ label, x, y, alignRight, items, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ x, y });

  useLayoutEffect(() => {
    const menu = ref.current!;
    const { width, height } = menu.getBoundingClientRect();
    const left = alignRight ? x - width : x;
    setAt({
      x: Math.max(4, Math.min(left, window.innerWidth - width - 4)),
      y: Math.max(4, Math.min(y, window.innerHeight - height - 4)),
    });
    // Hand focus back to where it was once the menu has gone.
    const previous = document.activeElement;
    // The menu itself if there is nothing to choose, so that Esc still reaches it.
    (menu.querySelector<HTMLElement>("button:not(:disabled)") ?? menu).focus();
    return () => {
      if (previous instanceof HTMLElement && document.hasFocus()) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [x, y, alignRight]);

  useLayoutEffect(() => {
    const away = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("blur", onClose);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("blur", onClose);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  function onKeyDown(e: React.KeyboardEvent) {
    const buttons = [...ref.current!.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const move = (to: number) => buttons[(to + buttons.length) % buttons.length]?.focus();
    if (e.key === "ArrowDown") move(index + 1);
    else if (e.key === "ArrowUp") move(index < 0 ? -1 : index - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(-1);
    else if (e.key === "Escape" || e.key === "Tab") onClose();
    else return;
    // Keep these away from the window's shortcuts.
    e.preventDefault();
    e.stopPropagation();
  }

  return (
    <div
      ref={ref}
      role="menu"
      tabIndex={-1}
      aria-label={label}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: at.x, top: at.y }}
      className="fixed z-50 max-h-[70vh] min-w-44 max-w-xs overflow-y-auto rounded-lg border border-line bg-chrome py-1 text-sm text-ink shadow-xl outline-none"
    >
      {items.map((item, i) => (
        <div key={i}>
          {item.separatorBefore && <div role="separator" className="my-1 border-t border-line" />}
          <button
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
            className="flex w-full items-center gap-4 px-3 py-1.5 text-left hover:bg-line focus-visible:bg-line focus-visible:outline-none disabled:text-muted disabled:hover:bg-transparent"
          >
            <span className="min-w-0 flex-1 truncate">
              {item.current ? "✓ " : ""}
              {item.label}
            </span>
            {item.hint && <span className="max-w-[45%] shrink-0 truncate text-xs text-muted">{item.hint}</span>}
          </button>
        </div>
      ))}
    </div>
  );
}
