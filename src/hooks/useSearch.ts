import { useEffect, useMemo, useRef, useState } from "react";
import { isSmallEdit, replaceRange, scrollToOffset } from "../lib/editor";
import { findMatches, matchFrom, replaceAllEdit, type SearchOptions, stepMatch } from "../lib/search";

export type Panel = "find" | "replace" | "goto" | null;

export function useSearch(
  editor: HTMLTextAreaElement | null,
  text: string,
  setText: (text: string) => void,
  readOnly: boolean,
) {
  const [panel, setPanel] = useState<Panel>(null);
  /** Bumped by every shortcut, so an open panel takes focus again. */
  const [focusRequest, setFocusRequest] = useState(0);
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [options, setOptions] = useState<SearchOptions>({ matchCase: false, wholeWord: false });
  /** The current match is the first one at or after this offset. */
  const [from, setFrom] = useState(0);
  /** Bumped when the current match should be selected and scrolled to. */
  const [revealRequest, setRevealRequest] = useState(0);

  const searching = panel === "find" || panel === "replace";
  const matches = useMemo(
    () => (searching ? findMatches(text, query, options) : []),
    [searching, text, query, options],
  );
  const current = matchFrom(matches, from);
  const reveal = () => setRevealRequest((n) => n + 1);

  // Only explicit search actions move the view, never typing in the document.
  const revealed = useRef(0);
  useEffect(() => {
    if (revealed.current === revealRequest) return;
    revealed.current = revealRequest;
    const match = matches[current];
    if (!editor || !match) return;
    editor.setSelectionRange(match.start, match.end);
    scrollToOffset(editor, match.start);
  });

  function open(next: Exclude<Panel, null>) {
    if (editor && next !== "goto") {
      const selected = editor.value.slice(editor.selectionStart, editor.selectionEnd);
      // With the bar already open, the selection is usually just the highlighted match.
      const chosen = !searching || document.activeElement === editor;
      if (chosen && selected && !selected.includes("\n")) setQuery(selected);
      setFrom(editor.selectionStart);
      reveal();
    }
    setPanel(next);
    setFocusRequest((n) => n + 1);
  }

  function close() {
    setPanel(null);
    editor?.focus({ preventScroll: true });
  }

  function step(direction: 1 | -1) {
    if (!searching) {
      if (!editor || !query) return open("find");
      // Repeat the last search from the caret without reopening on the selection.
      const all = findMatches(text, query, options);
      const target =
        direction === 1
          ? all[matchFrom(all, editor.selectionEnd)]
          : (all.findLast((m) => m.start < editor.selectionStart) ?? all.at(-1));
      if (target) setFrom(target.start);
      setPanel("find");
      setFocusRequest((n) => n + 1);
    } else {
      if (!editor || current < 0) return;
      const selection = { start: editor.selectionStart, end: editor.selectionEnd };
      setFrom(matches[stepMatch(matches, current, direction, selection)].start);
    }
    reveal();
  }

  function replace() {
    const match = matches[current];
    if (!editor || !match || readOnly) return;
    replaceRange(editor, match.start, match.end, replacement);
    // Resume after the new text, so a replacement containing the query is not matched again.
    setFrom(match.start + replacement.length);
    reveal();
  }

  function replaceAll() {
    const edit = replaceAllEdit(text, matches, replacement);
    if (!editor || !edit || readOnly) return;
    if (isSmallEdit(edit.text)) {
      replaceRange(editor, edit.start, edit.end, edit.text);
    } else {
      setText(text.slice(0, edit.start) + edit.text + text.slice(edit.end));
    }
  }

  return {
    panel,
    focusRequest,
    query,
    replacement,
    options,
    matches,
    current,
    searching,
    open,
    close,
    step,
    replace,
    replaceAll,
    setReplacement,
    /** Follows the caret when the user moves it. */
    setFrom,
    setQuery: (value: string) => {
      setQuery(value);
      reveal();
    },
    toggle: (option: keyof SearchOptions) => {
      setOptions((o) => ({ ...o, [option]: !o[option] }));
      reveal();
    },
  };
}

export type Search = ReturnType<typeof useSearch>;
