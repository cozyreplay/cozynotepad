import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { TEXT_LAYOUT, TYPEWRITER_PADDING } from "../lib/editor";
import type { Match } from "../lib/search";

/** Most matches drawn at once, centred on the current one. */
const LIMIT = 2000;

interface Props {
  editor: HTMLTextAreaElement;
  text: string;
  matches: Match[];
  current: number;
  wrap: boolean;
  fontSize: number;
  fontClass: string;
  typewriter: boolean;
}

/** An invisible copy of the text behind the textarea that paints match backgrounds. */
export function Highlights({ editor, text, matches, current, wrap, fontSize, fontClass, typewriter }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  const sync = () => {
    const layer = ref.current;
    if (!layer) return;
    // clientWidth excludes the scrollbar, which the copy must not wrap under.
    layer.style.width = `${editor.clientWidth}px`;
    layer.style.height = `${editor.clientHeight}px`;
    layer.scrollTop = editor.scrollTop;
    layer.scrollLeft = editor.scrollLeft;
  };

  useLayoutEffect(sync);
  useEffect(() => {
    const observer = new ResizeObserver(sync);
    observer.observe(editor);
    editor.addEventListener("scroll", sync);
    return () => {
      observer.disconnect();
      editor.removeEventListener("scroll", sync);
    };
  }, [editor]);

  const first = Math.max(0, current - LIMIT / 2);
  const parts: ReactNode[] = [];
  let copied = 0;
  matches.slice(first, first + LIMIT).forEach((match, i) => {
    parts.push(
      text.slice(copied, match.start),
      <mark
        key={match.start}
        data-current={first + i === current || undefined}
        className="rounded-sm bg-accent/25 text-transparent data-current:bg-accent/60"
      >
        {text.slice(match.start, match.end)}
      </mark>,
    );
    copied = match.end;
  });
  parts.push(text.slice(copied));

  return (
    <div
      ref={ref}
      aria-hidden
      style={{ fontSize }}
      className="pointer-events-none absolute top-0 left-0 overflow-hidden text-transparent select-none"
    >
      <div
        style={typewriter ? TYPEWRITER_PADDING : undefined}
        className={`${TEXT_LAYOUT} ${fontClass} ${wrap ? "wrap-break-word whitespace-pre-wrap" : "w-max min-w-full whitespace-pre"}`}
      >
        {parts}
        {/* Gives a trailing newline its own line, as the textarea does. */}
        {"\u200b"}
      </div>
    </div>
  );
}
