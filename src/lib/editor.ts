/** DOM helpers for the editor textarea. */

/** Text layout shared by the textarea and its copies, so they wrap identically. */
export const TEXT_LAYOUT = "px-5 py-4 leading-relaxed";

/**
 * Typewriter mode adds room above and below the text, so that even the first and
 * last lines can be brought to the middle. Shared like TEXT_LAYOUT, as it changes
 * how the text lays out.
 */
export const TYPEWRITER_PADDING = { paddingTop: "50vh", paddingBottom: "50vh" } as const;

/** Texts longer than this are not re-centred on every keystroke, as measuring is too slow. */
export const TYPEWRITER_MAX_CHARS = 300_000;

/** The document fonts on offer. The textarea and its highlight copy must use the same one. */
export const FONTS = { mono: "font-mono", sans: "font-sans", serif: "font-serif" };

/** Replaces a range through the browser's editing commands, which keeps the caret in place. */
export function replaceRange(editor: HTMLTextAreaElement, start: number, end: number, text: string) {
  const previous = document.activeElement as HTMLElement | null;
  const { scrollTop, scrollLeft } = editor;
  editor.focus({ preventScroll: true });
  editor.setSelectionRange(start, end);
  // insertText ignores an empty string, so deleting needs its own command.
  document.execCommand(text ? "insertText" : "delete", false, text);
  editor.scrollTo(scrollLeft, scrollTop);
  previous?.focus({ preventScroll: true });
}

/** Replaces the selection as typing would, scrolling to keep the caret in view. */
export function typeText(editor: HTMLTextAreaElement, text: string) {
  editor.focus({ preventScroll: true });
  document.execCommand("insertText", false, text);
}

/**
 * The webview's insert command slows down quadratically with the number of lines
 * (seconds for a few thousand), so bigger edits should set the text directly.
 */
const NATIVE_EDIT_LINES = 500;

export const isSmallEdit = (text: string) => text.split("\n").length <= NATIVE_EDIT_LINES;

/** Where an offset lies in the editor's scrollable area. A textarea cannot say, so this measures a copy. */
function measure(editor: HTMLTextAreaElement, offset: number) {
  const copy = document.createElement("div");
  const style = getComputedStyle(editor);
  for (const property of ["font", "letter-spacing", "line-height", "padding", "tab-size"]) {
    copy.style.setProperty(property, style.getPropertyValue(property));
  }
  Object.assign(copy.style, {
    position: "absolute",
    visibility: "hidden",
    boxSizing: "border-box",
    width: `${editor.clientWidth}px`,
    whiteSpace: editor.wrap === "off" ? "pre" : "pre-wrap",
    overflowWrap: "break-word",
  });
  const marker = document.createElement("span");
  marker.textContent = "\u200b";
  copy.append(editor.value.slice(0, offset), marker);
  document.body.append(copy);
  const { offsetTop: top, offsetLeft: left, offsetHeight: height } = marker;
  copy.remove();
  return { top, left, height };
}

/** Scrolls an offset into view, to the middle if it was out of sight. */
export function scrollToOffset(editor: HTMLTextAreaElement, offset: number) {
  const { top, left, height } = measure(editor, offset);
  if (top < editor.scrollTop || top + height > editor.scrollTop + editor.clientHeight) {
    editor.scrollTop = top - editor.clientHeight / 2;
  }
  if (left < editor.scrollLeft || left > editor.scrollLeft + editor.clientWidth - 40) {
    editor.scrollLeft = left - editor.clientWidth / 2;
  }
}

/** Scrolls so the line holding `offset` is in the vertical middle. */
export function centerOffset(editor: HTMLTextAreaElement, offset: number) {
  const { top, height } = measure(editor, offset);
  const target = Math.round(top + height / 2 - editor.clientHeight / 2);
  if (Math.abs(editor.scrollTop - target) >= 1) editor.scrollTop = target;
}
