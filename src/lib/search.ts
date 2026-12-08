export interface SearchOptions {
  matchCase: boolean;
  wholeWord: boolean;
}

export interface Match {
  start: number;
  end: number;
}

const WORD = "[\\p{L}\\p{M}\\p{N}_]";

/** All non-overlapping occurrences of a literal query, in document order. */
export function findMatches(text: string, query: string, options: SearchOptions): Match[] {
  if (!query) return [];
  let source = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (options.wholeWord) source = `(?<!${WORD})${source}(?!${WORD})`;
  const pattern = new RegExp(source, options.matchCase ? "gu" : "giu");
  return Array.from(text.matchAll(pattern), (m) => ({
    start: m.index,
    end: m.index + m[0].length,
  }));
}

/** Index of the first match at or after an offset, wrapping to the top. -1 if there are none. */
export function matchFrom(matches: Match[], offset: number): number {
  if (matches.length === 0) return -1;
  return Math.max(
    0,
    matches.findIndex((m) => m.start >= offset),
  );
}

/**
 * The single edit that replaces every match: the span from the first match to
 * the last, with its new text. One edit means one undo step.
 */
export function replaceAllEdit(text: string, matches: Match[], replacement: string) {
  if (matches.length === 0) return null;
  const start = matches[0].start;
  const end = matches[matches.length - 1].end;
  let result = "";
  let copied = start;
  for (const match of matches) {
    result += text.slice(copied, match.start) + replacement;
    copied = match.end;
  }
  return { start, end, text: result };
}

/** Offset of the start of a 1-based line, clamped to the document. */
export function lineStart(text: string, line: number): number {
  let offset = 0;
  for (let n = 1; n < line; n++) {
    const next = text.indexOf("\n", offset);
    if (next === -1) break;
    offset = next + 1;
  }
  return offset;
}
