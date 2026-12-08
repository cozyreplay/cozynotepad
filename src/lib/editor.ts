/** DOM helpers for the editor textarea. */

/** Text layout shared by the textarea and its copies, so they wrap identically. */
export const TEXT_LAYOUT = "px-5 py-4 leading-relaxed";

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

/**
 * The webview's insert command slows down quadratically with the number of lines
 * (seconds for a few thousand), so bigger edits should set the text directly.
 */
const NATIVE_EDIT_LINES = 500;

export const isSmallEdit = (text: string) => text.split("\n").length <= NATIVE_EDIT_LINES;

/**
 * Scrolls an offset into view. A textarea cannot report where a character is, so
 * this measures it in a temporary copy.
 */
export function scrollToOffset(editor: HTMLTextAreaElement, offset: number) {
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

  if (top < editor.scrollTop || top + height > editor.scrollTop + editor.clientHeight) {
    editor.scrollTop = top - editor.clientHeight / 2;
  }
  if (left < editor.scrollLeft || left > editor.scrollLeft + editor.clientWidth - 40) {
    editor.scrollLeft = left - editor.clientWidth / 2;
  }
}
