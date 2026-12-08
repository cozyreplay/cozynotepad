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
