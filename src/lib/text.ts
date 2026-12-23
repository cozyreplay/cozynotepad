export function countWords(text: string): number {
  return text.match(/\S+/g)?.length ?? 0;
}

/** The most characters of a first line used as a tab's name. */
export const TITLE_LIMIT = 30;

/**
 * What to call a document: its file name or, until it has one, the start of the
 * first line with any text on it.
 */
export function documentTitle(name: string | null, contents: string): string {
  if (name !== null) return name;
  // Cut before splitting into characters, as a line can be megabytes long.
  const line = contents.match(/\S.*/)?.[0].slice(0, TITLE_LIMIT * 2 + 2);
  if (!line) return "Untitled";
  // By code point, so an emoji is never cut in half.
  const chars = Array.from(line.trimEnd().replace(/\s+/g, " "));
  if (chars.length <= TITLE_LIMIT) return chars.join("");
  return `${chars.slice(0, TITLE_LIMIT).join("").trimEnd()}…`;
}

/** "ODT" or "DOCX" for a word processor document, which has no line endings or encoding to show. */
export function documentKind(name: string | null): string | null {
  return name?.match(/[^.]\.(odt|docx)$/i)?.[1].toUpperCase() ?? null;
}

/** The short time and date, in the user's own format, as Windows Notepad inserts them. */
export function timeAndDate(now: Date, locale?: string): string {
  const time = now.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  return `${time} ${now.toLocaleDateString(locale)}`;
}

/** 1-based line and column of a caret offset. */
export function caretPosition(text: string, offset: number) {
  const lines = text.slice(0, offset).split("\n");
  return { line: lines.length, column: lines[lines.length - 1].length + 1 };
}

const URL_PATTERN = /https?:\/\/[^\s<>"`]+/gi;

/** The web link at a caret offset, if any. Trailing punctuation and unmatched brackets are not part of it. */
export function urlAt(text: string, offset: number): string | null {
  // Look only at the line, as one can be megabytes long.
  const lineStart = offset === 0 ? 0 : text.lastIndexOf("\n", offset - 1) + 1;
  const next = text.indexOf("\n", offset);
  const line = text.slice(lineStart, next === -1 ? text.length : next);
  const at = offset - lineStart;
  for (const match of line.matchAll(URL_PATTERN)) {
    let url = match[0];
    for (;;) {
      const last = url[url.length - 1];
      const open = { ")": "(", "]": "[", "}": "{" }[last];
      const unmatched = open !== undefined && url.split(last).length > url.split(open).length;
      if (/[.,;:!?'"*]/.test(last) || unmatched) url = url.slice(0, -1);
      else break;
    }
    if (/^https?:\/\/$/i.test(url)) continue;
    if (at >= match.index && at <= match.index + url.length) return url;
  }
  return null;
}

/**
 * Removes the spaces and tabs at the end of every line. Null if there are none.
 * `map` gives where an offset in the old text ends up in the new.
 */
export function trimTrailing(text: string): { text: string; map: (offset: number) => number } | null {
  const runs = Array.from(text.matchAll(/[ \t]+(?=\n|$)/g), (m) => ({ at: m.index, length: m[0].length }));
  if (runs.length === 0) return null;
  let result = "";
  let from = 0;
  for (const { at, length } of runs) {
    result += text.slice(from, at);
    from = at + length;
  }
  result += text.slice(from);
  const map = (offset: number) =>
    offset - runs.reduce((sum, { at, length }) => sum + Math.min(length, Math.max(0, offset - at)), 0);
  return { text: result, map };
}
