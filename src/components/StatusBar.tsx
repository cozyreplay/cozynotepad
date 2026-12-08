import { useMemo } from "react";
import type { Format } from "../lib/files";
import { caretPosition, countWords } from "../lib/text";

interface Props {
  contents: string;
  caret: number;
  /** Characters selected. */
  selected: number;
  format: Format;
  fontSize: number;
}

export function StatusBar({ contents, caret, selected, format, fontSize }: Props) {
  const words = useMemo(() => countWords(contents), [contents]);
  const { line, column } = useMemo(() => caretPosition(contents, caret), [contents, caret]);

  return (
    <footer className="flex gap-4 border-t border-line bg-chrome px-3 py-1 text-xs whitespace-nowrap text-muted">
      <span>
        Ln {line}, Col {column}
      </span>
      <span>{words} words</span>
      <span>{contents.length} characters</span>
      {selected > 0 && <span>{selected} selected</span>}
      <span className="ml-auto">{fontSize}px</span>
      <span>{format.crlf ? "CRLF" : "LF"}</span>
      <span>{format.bom ? "UTF-8 with BOM" : "UTF-8"}</span>
    </footer>
  );
}
