/** Undo and redo for one document, stored as the changed ranges only. */

export interface Step {
  start: number;
  removed: string;
  inserted: string;
}

export interface History {
  undo: Step[];
  redo: Step[];
}

export const emptyHistory: History = { undo: [], redo: [] };

/** The single range that differs. `caret` (after the edit) settles repeated characters. */
function diff(before: string, after: string, caret: number): Step {
  const shortest = Math.min(before.length, after.length);
  let tail = 0;
  const maxTail = Math.min(shortest, after.length - caret);
  while (tail < maxTail && before[before.length - 1 - tail] === after[after.length - 1 - tail]) {
    tail++;
  }
  let start = 0;
  while (start < shortest - tail && before[start] === after[start]) start++;
  return {
    start,
    removed: before.slice(start, before.length - tail),
    inserted: after.slice(start, after.length - tail),
  };
}

/** Joins consecutive typing or deleting, so one undo removes about a word. */
function merge(last: Step, next: Step): Step | null {
  if (!next.removed && next.inserted.length === 1 && next.inserted !== "\n") {
    const adjacent = last.inserted && next.start === last.start + last.inserted.length;
    const newWord = /\s$/.test(last.inserted) && /\S/.test(next.inserted);
    return adjacent && !newWord ? { ...last, inserted: last.inserted + next.inserted } : null;
  }
  if (!next.inserted && next.removed.length === 1 && !last.inserted && next.removed !== "\n") {
    // Backspace moves left; the Delete key stays put.
    if (next.start === last.start - 1) return { ...next, removed: next.removed + last.removed };
    if (next.start === last.start) return { ...last, removed: last.removed + next.removed };
  }
  return null;
}

/** An input method rewrites its own pending text, which should undo as one step. */
function compose(last: Step, next: Step): Step | null {
  const from = next.start - last.start;
  const to = from + next.removed.length;
  if (from < 0 || to > last.inserted.length) return null;
  return {
    ...last,
    inserted: last.inserted.slice(0, from) + next.inserted + last.inserted.slice(to),
  };
}

export function record(
  history: History,
  before: string,
  after: string,
  caret = after.length,
  composing = false,
): History {
  if (before === after) return history;
  const next = diff(before, after, caret);
  // After an undo, a new edit starts its own step.
  const last = history.redo.length === 0 ? history.undo.at(-1) : undefined;
  const joined = last && ((composing && compose(last, next)) || merge(last, next));
  return {
    undo: joined ? [...history.undo.slice(0, -1), joined] : [...history.undo, next],
    redo: [],
  };
}

/** Result of an undo or redo: the new text and what to select in it. */
export interface Travel {
  history: History;
  text: string;
  start: number;
  end: number;
}

export function undo(history: History, text: string): Travel | null {
  const step = history.undo.at(-1);
  if (!step) return null;
  const { start, removed, inserted } = step;
  return {
    history: { undo: history.undo.slice(0, -1), redo: [...history.redo, step] },
    text: text.slice(0, start) + removed + text.slice(start + inserted.length),
    start,
    end: start + removed.length,
  };
}

export function redo(history: History, text: string): Travel | null {
  const step = history.redo.at(-1);
  if (!step) return null;
  const { start, removed, inserted } = step;
  const end = start + inserted.length;
  return {
    history: { undo: [...history.undo, step], redo: history.redo.slice(0, -1) },
    text: text.slice(0, start) + inserted + text.slice(start + removed.length),
    start: end,
    end,
  };
}
