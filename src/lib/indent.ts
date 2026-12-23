/** Indenting as an editor does it. Each function describes one edit without applying it. */

export interface Edit {
  /** The range being replaced, and what goes there. */
  start: number;
  end: number;
  text: string;
  /** What to select afterwards. */
  selectionStart: number;
  selectionEnd: number;
}

/** One level of indentation at the start of a line: a tab, or up to four spaces. */
const LEVEL = /^(\t| {1,4})/;

const startOfLine = (text: string, offset: number) =>
  offset === 0 ? 0 : text.lastIndexOf("\n", offset - 1) + 1;

/** The whole lines a selection touches. One ending at the start of a line leaves it out. */
function selectedLines(text: string, start: number, end: number) {
  const from = startOfLine(text, start);
  const last = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const next = text.indexOf("\n", last);
  const to = next === -1 ? text.length : next;
  return { from, to, lines: text.slice(from, to).split("\n") };
}

/** Indents every line of a selection that spans lines; otherwise types a tab. */
export function indent(text: string, start: number, end: number): Edit {
  if (!text.slice(start, end).includes("\n")) {
    return { start, end, text: "\t", selectionStart: start + 1, selectionEnd: start + 1 };
  }
  const { from, to, lines } = selectedLines(text, start, end);
  const result = lines.map((line) => (line ? `\t${line}` : line)).join("\n");
  return {
    start: from,
    end: to,
    text: result,
    selectionStart: from,
    selectionEnd: from + result.length,
  };
}

/** Removes one level of indentation from the selected lines. Null if there is none. */
export function outdent(text: string, start: number, end: number): Edit | null {
  const { from, to, lines } = selectedLines(text, start, end);
  const result = lines.map((line) => line.replace(LEVEL, "")).join("\n");
  const removed = to - from - result.length;
  if (removed === 0) return null;
  const edit = { start: from, end: to, text: result };
  if (lines.length > 1) {
    return { ...edit, selectionStart: from, selectionEnd: from + result.length };
  }
  // On a single line, the selection stays on the same characters.
  const move = (offset: number) => Math.max(from, offset - removed);
  return { ...edit, selectionStart: move(start), selectionEnd: move(end) };
}

/** Swaps the selected lines with the line above or below, keeping the selection on them. Null at the edge. */
export function moveLines(text: string, start: number, end: number, direction: -1 | 1): Edit | null {
  const { from, to } = selectedLines(text, start, end);
  const block = text.slice(from, to);
  if (direction === -1) {
    if (from === 0) return null;
    const previousFrom = startOfLine(text, from - 1);
    const previous = text.slice(previousFrom, from - 1);
    const shift = previous.length + 1;
    return {
      start: previousFrom,
      end: to,
      text: `${block}\n${previous}`,
      selectionStart: start - shift,
      selectionEnd: end - shift,
    };
  }
  if (to === text.length) return null;
  const nextEnd = text.indexOf("\n", to + 1);
  const next = text.slice(to + 1, nextEnd === -1 ? text.length : nextEnd);
  const shift = next.length + 1;
  return {
    start: from,
    end: to + 1 + next.length,
    text: `${next}\n${block}`,
    selectionStart: start + shift,
    selectionEnd: end + shift,
  };
}

/** Copies the selected lines just below themselves and selects the copy. */
export function duplicateLines(text: string, start: number, end: number): Edit {
  const { from, to } = selectedLines(text, start, end);
  const shift = to - from + 1;
  return {
    start: to,
    end: to,
    text: `\n${text.slice(from, to)}`,
    selectionStart: start + shift,
    selectionEnd: end + shift,
  };
}

/** A line break that carries the current line's indentation. Null if there is none to carry. */
export function newLine(text: string, start: number, end: number): Edit | null {
  const spaces = text.slice(startOfLine(text, start), start).match(/^[\t ]*/)![0];
  if (!spaces) return null;
  const caret = start + 1 + spaces.length;
  return { start, end, text: `\n${spaces}`, selectionStart: caret, selectionEnd: caret };
}
