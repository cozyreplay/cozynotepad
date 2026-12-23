import { useMemo } from "react";
import type { Format } from "../lib/files";
import { caretPosition, countWords, documentKind } from "../lib/text";

interface Props {
  name: string | null;
  contents: string;
  caret: number;
  /** Characters selected. */
  selected: number;
  format: Format;
  fontSize: number;
  disabled: boolean;
  onToggleLineEnding: () => void;
  onTrim: () => void;
}

const button = "hover:text-ink disabled:opacity-50 disabled:hover:text-muted";

export function StatusBar({ name, contents, caret, selected, format, fontSize, disabled, onToggleLineEnding, onTrim }: Props) {
  const words = useMemo(() => countWords(contents), [contents]);
  const kind = documentKind(name);
  const { line, column } = useMemo(() => caretPosition(contents, caret), [contents, caret]);

  return (
    <footer className="flex gap-4 border-t border-line bg-chrome px-3 py-1 text-xs whitespace-nowrap text-muted">
      <span>
        Ln {line}, Col {column}
      </span>
      <span>{words} words</span>
      <span>{contents.length} characters</span>
      {selected > 0 && <span>{selected} selected</span>}
      <button
        type="button"
        className={`ml-auto ${button}`}
        disabled={disabled}
        title="Remove spaces and tabs at the end of every line"
        onClick={onTrim}
      >
        Trim trailing spaces
      </button>
      <span>{fontSize}px</span>
      {kind ? (
        <span title="Only the text is shown and saved, without formatting">{kind}, text only</span>
      ) : (
        <>
          <button
            type="button"
            className={button}
            disabled={disabled}
            title="Change the line ending used when saving"
            onClick={onToggleLineEnding}
          >
            {format.crlf ? "CRLF" : "LF"}
          </button>
          <span>{format.bom ? "UTF-8 with BOM" : "UTF-8"}</span>
        </>
      )}
    </footer>
  );
}
