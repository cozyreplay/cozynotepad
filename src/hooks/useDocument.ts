import { getCurrentWindow } from "@tauri-apps/api/window";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  closeDocument,
  type Format,
  openDocument,
  type OpenedFile,
  openPendingDocument,
  saveDocument,
  saveSession,
  type Session,
} from "../lib/files";
import * as history from "../lib/history";
import { documentTitle } from "../lib/text";

export interface Doc {
  /** Identifies the tab here and in Rust. Never reused. */
  id: number;
  name: string | null;
  contents: string;
  saved: string;
  format: Format;
  history: history.History;
}

/** What is waiting on the unsaved-changes prompt, which is about the tab `id`. */
interface Pending {
  /** "new" and "open" replace the tab, which only happens with tabs turned off. */
  action: "closeTab" | "closeWindow" | "new" | "open";
  id: number;
  /** Tabs already dealt with while closing the window. */
  done: number[];
}

const blank = (id: number): Doc => ({
  id,
  name: null,
  contents: "",
  saved: "",
  // Windows Notepad's defaults.
  format: { bom: false, crlf: true },
  history: history.emptyHistory,
});

const isDirty = (doc: Doc) => doc.contents !== doc.saved;

/** An empty, never-edited tab, which opening a file may take over. */
const isUntouched = (doc: Doc) =>
  doc.name === null && doc.contents === "" && doc.history === history.emptyHistory;

/** How long typing must pause before the session is written. */
const SESSION_DELAY = 500;

function initialState({ tabs, active }: Session) {
  if (tabs.length === 0) return { tabs: [blank(0)], activeId: 0 };
  return { tabs: tabs.map((t) => ({ ...t, history: history.emptyHistory })), activeId: active };
}

/** With `tabsEnabled` off, new and opened documents take the place of the current one. */
export function useDocument(session: Session, tabsEnabled: boolean) {
  const [state, setState] = useState(() => initialState(session));
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(session.warnings.join(" ") || null);
  const doc = state.tabs.find((t) => t.id === state.activeId)!;
  const dirty = isDirty(doc);

  // Refs keep the callbacks below stable and never stale.
  const stateRef = useRef(state);
  stateRef.current = state;
  const busyRef = useRef(false);
  const tabsEnabledRef = useRef(tabsEnabled);
  tabsEnabledRef.current = tabsEnabled;
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const lastId = useRef(Math.max(...state.tabs.map((t) => t.id)));
  /** The latest session write. Each waits for the one before, so they land in order. */
  const written = useRef(Promise.resolve());

  const remember = useCallback(() => {
    const write = () => {
      const { tabs, activeId } = stateRef.current;
      const entries = tabs.map((t) => ({
        id: t.id,
        format: t.format,
        draft: isDirty(t) ? { contents: t.contents, saved: t.saved } : null,
      }));
      return saveSession(entries, activeId);
    };
    written.current = written.current.then(write, write);
    return written.current;
  }, []);

  // Written as you go, so a crash or shutdown loses little. Failures are handled on close.
  useEffect(() => {
    const timer = setTimeout(() => void remember().catch(() => {}), SESSION_DELAY);
    return () => clearTimeout(timer);
  }, [state, remember]);

  const blocked = () => busyRef.current || pendingRef.current !== null;

  const update = useCallback(
    (id: number, change: (doc: Doc) => Doc) =>
      setState((s) => ({ ...s, tabs: s.tabs.map((t) => (t.id === id ? change(t) : t)) })),
    [],
  );

  const activate = useCallback((id: number) => setState((s) => ({ ...s, activeId: id })), []);

  /** Runs one file operation at a time. Resolves to false if it did not run or failed. */
  const exclusive = useCallback(async (task: () => Promise<boolean>, keepError = false) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    if (!keepError) setError(null);
    try {
      return await task();
    } catch (e) {
      setError(String(e));
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  const save = useCallback(
    (saveAs = false, id = stateRef.current.activeId) =>
      exclusive(async () => {
        const target = stateRef.current.tabs.find((t) => t.id === id);
        if (!target) return false;
        const { contents, format } = target;
        const name = await saveDocument(id, contents, format, saveAs);
        if (name === null) return false;
        update(id, (d) => ({ ...d, name, saved: contents }));
        return true;
      }),
    [exclusive, update],
  );

  /** Puts an empty document in place of a tab, without asking. */
  const replaceWithBlank = useCallback(
    (id: number) =>
      exclusive(async () => {
        await closeDocument(id);
        const spare = blank(++lastId.current);
        setState((s) => ({
          tabs: s.tabs.map((t) => (t.id === id ? spare : t)),
          activeId: spare.id,
        }));
        return true;
      }),
    [exclusive],
  );

  /**
   * Shows a file just read by Rust under the id `requested`, in a new tab or,
   * with `replace`, in place of the current one.
   */
  const show = useCallback(
    async (file: OpenedFile, requested: number, replace: (current: Doc) => boolean) => {
      const { id, name, contents, format } = file;
      // Already open: show that tab and keep its unsaved changes.
      if (id !== requested) {
        stateRef.current = { ...stateRef.current, activeId: id };
        activate(id);
        return;
      }
      const { tabs, activeId } = stateRef.current;
      const previous = tabs.find((t) => t.id === activeId)!;
      const replacing = replace(previous);
      if (replacing) await closeDocument(previous.id);
      const opened = { ...blank(id), name, contents, saved: contents, format };
      const next = {
        tabs: replacing ? tabs.map((t) => (t === previous ? opened : t)) : [...tabs, opened],
        activeId: id,
      };
      // Also set here, as the next file may arrive before React renders this one.
      stateRef.current = next;
      setState(next);
    },
    [activate],
  );

  /** Shows the file dialog. The file gets its own tab, or the current one's place. */
  const openFile = useCallback(
    () =>
      exclusive(async () => {
        const requested = ++lastId.current;
        const file = await openDocument(requested);
        if (file === null) return false;
        await show(file, requested, (current) => !tabsEnabledRef.current || isUntouched(current));
        return true;
      }),
    [exclusive, show],
  );

  /**
   * Opens files dropped on the window or named on the command line. It cannot ask
   * about unsaved changes for each, so unsaved text is never replaced: such a file
   * gets a tab even with tabs turned off.
   */
  const openPending = useCallback(
    () =>
      exclusive(async () => {
        const failures: string[] = [];
        for (;;) {
          const requested = ++lastId.current;
          try {
            const file = await openPendingDocument(requested);
            if (file === null) break;
            await show(file, requested, (current) =>
              tabsEnabledRef.current ? isUntouched(current) : !isDirty(current),
            );
          } catch (e) {
            failures.push(String(e));
          }
        }
        if (failures.length) setError(failures.join(" "));
        return failures.length === 0;
        // Usually there is nothing waiting, so leave any startup warning showing.
      }, true),
    [exclusive, show],
  );

  /** Counts reasons to look for waiting files. Starts at one, for the command line. */
  const [arrivals, setArrivals] = useState(1);
  const handled = useRef(0);
  useEffect(() => {
    const unlisten = getCurrentWindow().listen("files-pending", () => setArrivals((n) => n + 1));
    return () => void unlisten.then((off) => off());
  }, []);
  // Files that arrive during another operation or a prompt wait for it to finish.
  useEffect(() => {
    if (busy || pending || handled.current === arrivals) return;
    handled.current = arrivals;
    void openPending();
  }, [arrivals, busy, pending, openPending]);

  const newTab = useCallback(() => {
    if (blocked()) return;
    if (!tabsEnabledRef.current) {
      const { tabs, activeId } = stateRef.current;
      const current = tabs.find((t) => t.id === activeId)!;
      if (isDirty(current)) setPending({ action: "new", id: activeId, done: [] });
      else if (!isUntouched(current)) void replaceWithBlank(activeId);
      return;
    }
    const id = ++lastId.current;
    setState((s) => ({ tabs: [...s.tabs, blank(id)], activeId: id }));
  }, [replaceWithBlank]);

  const open = useCallback(() => {
    if (blocked()) return;
    const { tabs, activeId } = stateRef.current;
    const current = tabs.find((t) => t.id === activeId)!;
    if (!tabsEnabledRef.current && isDirty(current)) {
      setPending({ action: "open", id: activeId, done: [] });
    } else {
      void openFile();
    }
  }, [openFile]);

  /** Removes a tab without asking. The last one is replaced by an empty tab. */
  const discard = useCallback(
    (id: number) =>
      exclusive(async () => {
        await closeDocument(id);
        const spare = blank(++lastId.current);
        setState((s) => {
          const index = s.tabs.findIndex((t) => t.id === id);
          if (index < 0) return s;
          const rest = s.tabs.filter((t) => t.id !== id);
          const tabs = rest.length ? rest : [spare];
          const neighbor = tabs[Math.min(index, tabs.length - 1)].id;
          return { tabs, activeId: s.activeId === id ? neighbor : s.activeId };
        });
        return true;
      }),
    [exclusive],
  );

  const closeTab = useCallback(
    (id: number) => {
      if (blocked()) return;
      const target = stateRef.current.tabs.find((t) => t.id === id);
      if (!target) return;
      if (!isDirty(target)) return void discard(id);
      activate(id);
      setPending({ action: "closeTab", id, done: [] });
    },
    [activate, discard],
  );

  /** Asks about the next unsaved tab. Returns false if there is none left. */
  const askBeforeClosing = useCallback(
    (done: number[]) => {
      const next = stateRef.current.tabs.find((t) => isDirty(t) && !done.includes(t.id));
      if (!next) return false;
      activate(next.id);
      setPending({ action: "closeWindow", id: next.id, done });
      return true;
    },
    [activate],
  );

  const resolvePending = useCallback(
    async (choice: "save" | "discard" | "cancel") => {
      const current = pendingRef.current;
      setPending(null);
      if (!current || choice === "cancel") return;
      const { action, id } = current;
      if (choice === "save" && !(await save(false, id))) return;
      if (action === "closeTab") {
        await discard(id);
      } else if (action === "new") {
        await replaceWithBlank(id);
      } else if (action === "open") {
        await openFile();
      } else if (!askBeforeClosing([...current.done, id])) {
        await exclusive(async () => {
          await getCurrentWindow().destroy();
          return true;
        });
      }
    },
    [save, discard, replaceWithBlank, openFile, askBeforeClosing, exclusive],
  );

  useEffect(() => {
    // The window closes once this resolves, unless the event was prevented.
    const unlisten = getCurrentWindow().onCloseRequested(async (event) => {
      if (busyRef.current) return event.preventDefault();
      try {
        await remember();
      } catch {
        // The tabs cannot be remembered, so unsaved text needs a decision now.
        if (askBeforeClosing([])) event.preventDefault();
      }
    });
    return () => void unlisten.then((off) => off());
  }, [remember, askBeforeClosing]);

  const heading = documentTitle(doc.name, doc.contents);
  useEffect(() => {
    const title = `${dirty ? "• " : ""}${heading} - CozyNotepad`;
    document.title = title;
    void getCurrentWindow().setTitle(title);
  }, [dirty, heading]);

  const select = useCallback(
    (id: number) => {
      if (!blocked()) activate(id);
    },
    [activate],
  );

  const cycle = useCallback(
    (direction: 1 | -1) => {
      const { tabs, activeId } = stateRef.current;
      const index = tabs.findIndex((t) => t.id === activeId);
      select(tabs[(index + direction + tabs.length) % tabs.length].id);
    },
    [select],
  );

  /** Edits the active tab. `caret` and `composing` only shape its undo history. */
  const setContents = useCallback(
    (contents: string, caret?: number, composing?: boolean) =>
      update(stateRef.current.activeId, (d) => ({
        ...d,
        contents,
        history: history.record(d.history, d.contents, contents, caret, composing),
      })),
    [update],
  );

  /** Applies an undo or redo to the active tab and returns what to select. */
  const travel = useCallback(
    (step: typeof history.undo) => {
      const { tabs, activeId } = stateRef.current;
      const target = tabs.find((t) => t.id === activeId)!;
      const result = step(target.history, target.contents);
      if (!result) return null;
      update(activeId, (d) => ({ ...d, contents: result.text, history: result.history }));
      return { start: result.start, end: result.end };
    },
    [update],
  );

  return {
    tabs: state.tabs,
    doc,
    busy,
    error,
    pending,
    setContents,
    undo: () => travel(history.undo),
    redo: () => travel(history.redo),
    setError,
    save,
    newTab,
    open,
    select,
    cycle,
    closeTab,
    resolvePending,
  };
}
