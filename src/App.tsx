import { getCurrentWindow } from "@tauri-apps/api/window";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { CozyGlow, CozyShelf } from "./components/Cozy";
import { Highlights } from "./components/Highlights";
import { PrintView } from "./components/PrintView";
import { GoToLine, SearchPanel } from "./components/SearchPanel";
import { SettingsPage } from "./components/SettingsPage";
import { StatusBar } from "./components/StatusBar";
import { TabBar } from "./components/TabBar";
import { Toolbar } from "./components/Toolbar";
import { UnsavedDialog } from "./components/UnsavedDialog";
import { UpdateDialog } from "./components/UpdateDialog";
import { useAmbient } from "./hooks/useAmbient";
import { useDocument } from "./hooks/useDocument";
import { useSearch } from "./hooks/useSearch";
import { clampFontSize, DEFAULT_FONT_SIZE, useSettings } from "./hooks/useSettings";
import { useUpdates } from "./hooks/useUpdates";
import {
  centerOffset,
  FONTS,
  isSmallEdit,
  replaceRange,
  scrollToOffset,
  TEXT_LAYOUT,
  typeText,
  TYPEWRITER_MAX_CHARS,
  TYPEWRITER_PADDING,
} from "./lib/editor";
import { clearRecent, listRecent, openLink, type RecentFile, type Session } from "./lib/files";
import { type Edit, duplicateLines, indent, moveLines, newLine, outdent } from "./lib/indent";
import { lineStart } from "./lib/search";
import { documentTitle, timeAndDate, trimTrailing, urlAt } from "./lib/text";
import { wheelZoom } from "./lib/zoom";

const RELEASES = "https://github.com/cozyreplay/cozynotepad/releases/latest";

interface View {
  start: number;
  end: number;
  top: number;
  left: number;
}

export default function App({ session }: { session: Session }) {
  const [settings, setSettings] = useSettings();
  const {
    tabs,
    doc,
    busy,
    error,
    pending,
    setContents,
    setLineEnding,
    undo,
    redo,
    setError,
    save,
    newTab,
    open,
    select,
    cycle,
    closeTab,
    closeTabs,
    reopen,
    canReopen,
    moveTab,
    resolvePending,
    holdForRestart,
  } = useDocument(session, settings.tabs, settings.autoSave);
  useAmbient(settings.ambient, settings.ambientVolume);
  const updates = useUpdates(holdForRestart);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const setCaret = (start: number, end = start) => setSelection({ start, end });
  const [editor, setEditor] = useState<HTMLTextAreaElement | null>(null);
  const search = useSearch(editor, doc.contents, setContents, busy);

  const toggleWrap = () => setSettings((s) => ({ ...s, wrap: !s.wrap }));
  const zoom = (delta: number) =>
    setSettings((s) => ({ ...s, fontSize: clampFontSize(s.fontSize + delta) }));

  const closeSettings = () => setSettingsOpen(false);

  const togglePin = () => setSettings((s) => ({ ...s, alwaysOnTop: !s.alwaysOnTop }));
  useEffect(() => {
    getCurrentWindow()
      .setAlwaysOnTop(settings.alwaysOnTop)
      .catch((e) => setError(`Could not change always on top: ${e}`));
  }, [settings.alwaysOnTop]);

  const [recent, setRecent] = useState<{ x: number; y: number; files: RecentFile[] } | null>(null);
  const closeRecent = useCallback(() => setRecent(null), []);
  // Shows the menu under its button, with the list as it is now.
  function showRecent() {
    if (busy || pending) return;
    const box = document.getElementById("recent-button")?.getBoundingClientRect();
    listRecent()
      .then((files) => setRecent({ x: box?.left ?? 8, y: box?.bottom ?? 40, files }))
      .catch((e) => setError(String(e)));
  }

  // The editor can only take focus once the settings and update dialogs have gone.
  const pageCovered = settingsOpen || updates.offer !== null;
  const pageWasCovered = useRef(false);
  useEffect(() => {
    if (pageWasCovered.current && !pageCovered) editor?.focus({ preventScroll: true });
    pageWasCovered.current = pageCovered;
  }, [pageCovered]);

  // Ctrl+wheel (and trackpad pinch) resizes the text. Not passive, so that the
  // webview neither scrolls nor zooms the whole page.
  const wheelRemainder = useRef(0);
  useEffect(() => {
    function onWheel(e: WheelEvent) {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (pending) return;
      // Some devices report lines rather than pixels.
      const delta = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? e.deltaY : e.deltaY * 40;
      const { step, remainder } = wheelZoom(wheelRemainder.current, delta);
      wheelRemainder.current = remainder;
      if (step) zoom(step);
    }
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => window.removeEventListener("wheel", onWheel);
  });

  /** Caret and scroll position of each tab, restored when it is shown again. */
  const views = useRef(new Map<number, View>());
  const remember = (e: HTMLTextAreaElement) =>
    views.current.set(doc.id, {
      start: e.selectionStart,
      end: e.selectionEnd,
      top: e.scrollTop,
      left: e.scrollLeft,
    });

  useLayoutEffect(() => {
    if (!editor) return;
    const view = views.current.get(doc.id) ?? { start: 0, end: 0, top: 0, left: 0 };
    editor.setSelectionRange(view.start, view.end);
    editor.scrollTo(view.left, view.top);
    setCaret(view.start, view.end);
    search.setFrom(view.start);
  }, [editor]);

  // Typewriter scrolling: keep the caret's line in the middle as you type or move
  // with the keys. Not while the mouse is placing the caret, which would move the
  // text out from under it.
  const pointerDown = useRef(false);
  useEffect(() => {
    const release = () => setTimeout(() => (pointerDown.current = false), 0);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
  }, []);
  useLayoutEffect(() => {
    if (!settings.typewriter || !editor || pointerDown.current) return;
    if (document.activeElement !== editor || doc.contents.length > TYPEWRITER_MAX_CHARS) return;
    centerOffset(editor, editor.selectionEnd);
  }, [settings.typewriter, editor, doc.contents, selection.end]);

  /** Selection to put back once an undo or redo has been rendered. */
  const restore = useRef<{ start: number; end: number } | null>(null);
  useLayoutEffect(() => {
    const selection = restore.current;
    restore.current = null;
    if (!editor || !selection) return;
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(selection.start, selection.end);
    scrollToOffset(editor, selection.start);
    setCaret(selection.start, selection.end);
    search.setFrom(selection.start);
  });

  function travel(direction: "undo" | "redo") {
    if (busy || pending || pageCovered) return;
    restore.current = direction === "undo" ? undo() : redo();
  }

  /**
   * Applies an indentation edit to the editor, as one undo step. `follow` scrolls to
   * the new selection, for edits that move the caret to another line.
   */
  function applyEdit(target: HTMLTextAreaElement, edit: Edit, follow = false) {
    const { start, end, text, selectionStart, selectionEnd } = edit;
    if (isSmallEdit(text)) {
      if (text && start === target.selectionStart && end === target.selectionEnd) {
        typeText(target, text);
      } else {
        replaceRange(target, start, end, text);
      }
      target.setSelectionRange(selectionStart, selectionEnd);
      if (follow) scrollToOffset(target, selectionStart);
    } else {
      restore.current = { start: selectionStart, end: selectionEnd };
      setContents(doc.contents.slice(0, start) + text + doc.contents.slice(end));
    }
  }

  function duplicateCurrentLines() {
    // Only in the editor, not in a search box.
    if (!editor || busy || document.activeElement !== editor) return;
    applyEdit(editor, duplicateLines(editor.value, editor.selectionStart, editor.selectionEnd), true);
  }

  function trimWhitespace() {
    if (!editor || busy) return;
    const trimmed = trimTrailing(editor.value);
    if (!trimmed) return;
    const { selectionStart: start, selectionEnd: end } = editor;
    applyEdit(editor, {
      start: 0,
      end: editor.value.length,
      text: trimmed.text,
      selectionStart: trimmed.map(start),
      selectionEnd: trimmed.map(end),
    });
  }

  function insertTimeAndDate() {
    if (!editor || busy) return;
    typeText(editor, timeAndDate(new Date()));
  }

  // The webview keeps one undo history for the whole window, which cannot follow
  // tabs. Block it (this also catches the context menu) and use the tab's own.
  useEffect(() => {
    function onBeforeInput(e: InputEvent) {
      if (e.inputType !== "historyUndo" && e.inputType !== "historyRedo") return;
      // Search boxes keep their native undo.
      if (e.target instanceof HTMLInputElement) return;
      e.preventDefault();
      travel(e.inputType === "historyUndo" ? "undo" : "redo");
    }
    document.addEventListener("beforeinput", onBeforeInput, true);
    return () => document.removeEventListener("beforeinput", onBeforeInput, true);
  });

  function goToLine(line: number) {
    if (!editor) return;
    const offset = lineStart(doc.contents, line);
    search.close();
    editor.setSelectionRange(offset, offset);
    scrollToOffset(editor, offset);
    setCaret(offset);
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const key = e.key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;

      // Reloading the webview would throw away unsaved text. Plain F5 is handled below.
      const modified = ctrl || e.shiftKey || e.altKey;
      if ((key === "f5" && modified) || (ctrl && key === "r")) return e.preventDefault();
      // Ctrl+Alt is AltGr on many keyboards, so leave it for typing.
      if (e.altKey && ctrl) return;

      // Both dialogs handle Esc themselves. Only text size shortcuts reach past the
      // settings page, and none past the update popup.
      if (pageCovered && key === "escape") return;

      let run: (() => void) | undefined;
      let repeatable = false;
      let inSettings = false;
      if (e.altKey && e.code === "KeyZ") run = toggleWrap;
      else if (ctrl && !e.shiftKey && key === "t") run = togglePin;
      else if (ctrl && key === ",") {
        run = settingsOpen ? closeSettings : () => setSettingsOpen(true);
        inSettings = true;
      }
      else if (key === "escape" && search.panel) run = search.close;
      else if (key === "f5") run = insertTimeAndDate;
      else if (ctrl && key === "d") {
        run = duplicateCurrentLines;
        repeatable = true;
      } else if (ctrl && key === "p") run = () => window.print();
      else if (key === "f3") {
        run = () => search.step(e.shiftKey ? -1 : 1);
        repeatable = true;
      } else if (ctrl && key === "f") run = () => search.open("find");
      else if (ctrl && key === "h") run = () => search.open("replace");
      else if (ctrl && key === "g") run = () => search.open("goto");
      else if (ctrl && (key === "z" || key === "y")) {
        // Inside a search box, these belong to that box.
        if (!(e.target instanceof HTMLInputElement)) {
          run = () => travel(key === "y" || e.shiftKey ? "redo" : "undo");
          repeatable = true;
        }
      } else if (ctrl && key === "tab") run = () => cycle(e.shiftKey ? -1 : 1);
      else if (ctrl && e.shiftKey && key === "t") run = reopen;
      else if (ctrl && key === "w") run = () => closeTab(doc.id);
      else if (ctrl && key === "n") run = newTab;
      else if (ctrl && e.shiftKey && key === "o") run = showRecent;
      else if (ctrl && key === "o") run = () => void open();
      else if (ctrl && key === "s") run = () => void save(e.shiftKey);
      else if (ctrl && (key === "=" || key === "+")) {
        run = () => zoom(1);
        inSettings = true;
      } else if (ctrl && key === "-") {
        run = () => zoom(-1);
        inSettings = true;
      } else if (ctrl && key === "0") {
        run = () => setSettings((s) => ({ ...s, fontSize: DEFAULT_FONT_SIZE }));
        inSettings = true;
      }

      if (!run) return;
      e.preventDefault();
      if (pending || updates.offer || (settingsOpen && !inSettings)) return;
      if (repeatable || !e.repeat) run();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <div className="app-shell flex h-full flex-col bg-paper text-ink">
      <Toolbar
        settings={settings}
        disabled={busy}
        onNew={newTab}
        onOpen={() => void open()}
        recent={recent}
        onRecent={showRecent}
        onOpenRecent={open}
        onClearRecent={() => clearRecent().catch((e) => setError(String(e)))}
        onCloseRecent={closeRecent}
        onSave={() => void save()}
        onSaveAs={() => void save(true)}
        onFind={() => search.open("find")}
        onReplace={() => search.open("replace")}
        onPrint={() => window.print()}
        onToggleWrap={toggleWrap}
        onTogglePin={togglePin}
        onToggleTheme={() =>
          setSettings((s) => ({ ...s, theme: s.theme === "dark" ? "light" : "dark" }))
        }
        onSettings={() => setSettingsOpen(true)}
      />

      {/* Tabs left over from before tabs were turned off stay reachable. */}
      {(settings.tabs || tabs.length > 1) && (
        <TabBar
          tabs={tabs}
          activeId={doc.id}
          disabled={busy}
          canReopen={canReopen}
          onSelect={select}
          onClose={closeTab}
          onCloseMany={closeTabs}
          onReopen={reopen}
          onMove={moveTab}
        />
      )}

      {error && (
        <div role="alert" className="flex gap-3 border-b border-line px-3 py-2 text-sm text-accent">
          <span className="break-all">{error}</span>
          <button type="button" className="ml-auto underline" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}

      {search.searching && <SearchPanel search={search} readOnly={busy} />}
      {search.panel === "goto" && (
        <GoToLine focusRequest={search.focusRequest} onGo={goToLine} onClose={search.close} />
      )}

      <div className="editor-frame relative min-h-0 flex-1">
        {editor && search.searching && (
          <Highlights
            key={`highlights-${doc.id}`}
            editor={editor}
            text={doc.contents}
            matches={search.matches}
            current={search.current}
            wrap={settings.wrap}
            fontSize={settings.fontSize}
            fontClass={FONTS[settings.font]}
            typewriter={settings.typewriter}
          />
        )}
        <textarea
          ref={setEditor}
          // A fresh element per tab, so no editor state carries over between documents.
          key={doc.id}
          autoFocus
          aria-label="Document text"
          spellCheck={settings.spellCheck}
          readOnly={busy}
          wrap={settings.wrap ? "soft" : "off"}
          value={doc.contents}
          onChange={(e) => {
            const composing = (e.nativeEvent as InputEvent).isComposing;
            setContents(e.target.value, e.target.selectionEnd, composing);
            setCaret(e.target.selectionStart, e.target.selectionEnd);
          }}
          // Search moves the selection while the editor is unfocused, which fires no select event.
          onFocus={(e) => setCaret(e.currentTarget.selectionStart, e.currentTarget.selectionEnd)}
          onSelect={(e) => {
            setCaret(e.currentTarget.selectionStart, e.currentTarget.selectionEnd);
            remember(e.currentTarget);
            // Not while a search box is in use: only the user's own caret moves count.
            if (document.activeElement === e.currentTarget) {
              search.setFrom(e.currentTarget.selectionStart);
            }
          }}
          onPointerDown={() => (pointerDown.current = true)}
          onScroll={(e) => remember(e.currentTarget)}
          onClick={(e) => {
            if (!e.ctrlKey && !e.metaKey) return;
            // The click has placed the caret, which says what was clicked.
            const { value, selectionStart, selectionEnd } = e.currentTarget;
            const url = selectionStart === selectionEnd ? urlAt(value, selectionStart) : null;
            if (url) openLink(url).catch((err) => setError(String(err)));
          }}
          onKeyDown={(e) => {
            if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !busy && !e.nativeEvent.isComposing) {
              if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                e.preventDefault();
                const { value, selectionStart: start, selectionEnd: end } = e.currentTarget;
                const edit = moveLines(value, start, end, e.key === "ArrowUp" ? -1 : 1);
                if (edit) applyEdit(e.currentTarget, edit, true);
                return;
              }
            }
            if (e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing || busy) return;
            const { value, selectionStart: start, selectionEnd: end } = e.currentTarget;
            let edit: Edit | null = null;
            if (e.key === "Tab") {
              // With nothing to outdent, Shift+Tab still moves focus out of the editor.
              edit = e.shiftKey ? outdent(value, start, end) : indent(value, start, end);
            } else if (e.key === "Enter" && !e.shiftKey) {
              edit = newLine(value, start, end);
            }
            if (!edit) return;
            e.preventDefault();
            applyEdit(e.currentTarget, edit);
          }}
          style={{ fontSize: settings.fontSize, ...(settings.typewriter ? TYPEWRITER_PADDING : {}) }}
          className={`absolute inset-0 size-full resize-none bg-transparent caret-accent outline-none ${TEXT_LAYOUT} ${FONTS[settings.font]}`}
        />
      </div>

      {settings.superCozy && <CozyShelf />}

      {settings.statusBar && (
        <StatusBar
          name={doc.name}
          contents={doc.contents}
          caret={selection.start}
          selected={selection.end - selection.start}
          format={doc.format}
          fontSize={settings.fontSize}
          disabled={busy || !!pending}
          onToggleLineEnding={() => setLineEnding(!doc.format.crlf)}
          onTrim={trimWhitespace}
        />
      )}

      {settings.superCozy && <CozyGlow />}

      <PrintView text={doc.contents} fontClass={FONTS[settings.font]} />

      {settingsOpen && !pending && (
        <SettingsPage
          settings={settings}
          onChange={setSettings}
          updates={updates}
          onClose={closeSettings}
        />
      )}

      {/* After the settings page, so that it opens on top of it. */}
      {updates.offer && !pending && (
        <UpdateDialog
          offer={updates.offer}
          install={updates.install}
          onAccept={updates.accept}
          onClose={updates.close}
          onReleasePage={() => openLink(RELEASES).catch((e) => setError(String(e)))}
        />
      )}

      {pending && (
        <UnsavedDialog key={pending.id} name={documentTitle(doc.name, doc.contents)} onChoose={resolvePending} />
      )}
    </div>
  );
}
