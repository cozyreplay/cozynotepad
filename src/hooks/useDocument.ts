import { getCurrentWindow } from "@tauri-apps/api/window";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  closeDocument,
  type Format,
  openDocument,
  type OpenedFile,
  openPendingDocument,
  openRecent,
  reopenDocument,
  saveDocument,
  saveSession,
  type Session,
} from "../lib/files";
import * as history from "../lib/history";
import { documentKind, documentTitle } from "../lib/text";

export interface Doc {
  /** Identifies the tab here and in Rust. Never reused. */
  id: number;
  name: string | null;
  contents: string;
  saved: string;
  format: Format;
  /** The line ending was changed since the last save, which counts as an unsaved change. */
  formatChanged?: boolean;
  /** Its file changed on disk under unsaved text. Auto-save leaves it until it is saved by hand. */
  conflict?: boolean;
  /** Saving would remove its file's formatting. Auto-save leaves it, as with a conflict. */
  formatted?: boolean;
  history: history.History;
}

/** What is waiting on the unsaved-changes prompt, which is about the tab `id`. */
interface Pending {
  /** "new" and "open" replace the tab, which only happens with tabs turned off. */
  action: "closeTab" | "closeWindow" | "new" | "open";
  id: number;
  /** For "open": the Recent entry to open, rather than asking for a file. */
  recent?: number;
  /** Tabs already dealt with while closing the window. */
  done: number[];
  /** For "closeTab" with several tabs: the unsaved ones still to ask about... */
  queue?: number[];
  /** ...and the ones without changes, closed once every question is answered. */
  clean?: number[];
}

/** A closed tab that Ctrl+Shift+T can bring back, and where it was. */
interface Closed {
  doc: Doc;
  index: number;
}

/** How many closed tabs are remembered. */
const CLOSED_LIMIT = 20;

const blank = (id: number): Doc => ({
  id,
  name: null,
  contents: "",
  saved: "",
  // Windows Notepad's defaults.
  format: { bom: false, crlf: true },
  history: history.emptyHistory,
});

export const isDirty = (doc: Doc) => doc.contents !== doc.saved || doc.formatChanged === true;

/** An empty, never-edited tab, which opening a file may take over. */
const isUntouched = (doc: Doc) =>
  doc.name === null && doc.contents === "" && doc.history === history.emptyHistory;

/** How often auto-save looks for changes, and how long typing must have paused for it. */
const AUTO_SAVE_EVERY = 10_000;
const AUTO_SAVE_PAUSE = 1_500;

/** How long typing must pause before the session is written. */
const SESSION_DELAY = 500;

function initialState({ tabs, active }: Session): { tabs: Doc[]; activeId: number } {
  if (tabs.length === 0) return { tabs: [blank(0)], activeId: 0 };
  return { tabs: tabs.map((t) => ({ ...t, history: history.emptyHistory })), activeId: active };
}

/** With `tabsEnabled` off, new and opened documents take the place of the current one. */
export function useDocument(session: Session, tabsEnabled: boolean, autoSave: boolean) {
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
  /** Recently closed tabs, the latest last. Not kept between runs. */
  const closed = useRef<Closed[]>([]);
  const [closedCount, setClosedCount] = useState(0);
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
        conflict: t.conflict === true,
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

  /** Writes a tab to its file. To be run through `exclusive`. */
  const store = useCallback(
    async (id: number, saveAs: boolean, ask: boolean) => {
      const target = stateRef.current.tabs.find((t) => t.id === id);
      if (!target) return null;
      const { contents, format } = target;
      const outcome = await saveDocument(id, contents, format, saveAs, ask);
      if (outcome.status === "saved") {
        const { name } = outcome;
        update(id, (d) => ({
          ...d,
          name,
          saved: contents,
          formatChanged: false,
          conflict: false,
          formatted: false,
        }));
      } else if (outcome.status === "changed") {
        update(id, (d) => ({ ...d, conflict: true }));
      } else if (outcome.status === "formatted") {
        update(id, (d) => ({ ...d, formatted: true }));
      }
      return outcome;
    },
    [update],
  );

  const save = useCallback(
    (saveAs = false, id = stateRef.current.activeId) =>
      exclusive(async () => (await store(id, saveAs, true))?.status === "saved"),
    [exclusive, store],
  );

  /** The error auto-save showed last, which its next success takes away again. */
  const autoSaveError = useRef<string | null>(null);

  /**
   * Saves every changed tab that has a file, one after the other, without asking
   * anything. Stops at a failure, but only skips files that need a decision.
   */
  const saveAll = useCallback(async () => {
    const conflicts: string[] = [];
    let failure: string | null = null;
    let tried = false;
    for (const t of stateRef.current.tabs) {
      if (blocked() || failure !== null) break;
      if (t.name === null || t.conflict || t.formatted || !isDirty(t)) continue;
      tried = true;
      // Keeps the message showing, which may be about something else.
      await exclusive(async () => {
        try {
          const outcome = await store(t.id, false, false);
          if (outcome?.status === "changed") {
            conflicts.push(
              `${outcome.name} was changed by another program, so it was not auto-saved. ` +
                "Save it yourself to choose what to keep.",
            );
          } else if (outcome?.status === "formatted") {
            conflicts.push(
              `${outcome.name} may have formatting that saving would remove, so it was not ` +
                "auto-saved. Save it yourself to choose what to keep.",
            );
          }
        } catch (e) {
          failure = String(e);
        }
        return failure === null;
      }, true);
    }
    if (!tried) return;
    const previous = autoSaveError.current;
    const message = [...conflicts, ...(failure === null ? [] : [failure])].join(" ");
    autoSaveError.current = failure === null ? null : message;
    if (message) setError(message);
    else if (previous !== null) setError((shown) => (shown === previous ? null : shown));
  }, [exclusive, store]);

  // Auto-save: when the window loses focus, and while typing goes on. The editor is
  // read-only during a save, so a timed one waits for a pause in typing.
  const lastEdit = useRef(0);
  useEffect(() => {
    lastEdit.current = Date.now();
  }, [state]);
  useEffect(() => {
    if (!autoSave) return;
    const onBlur = () => void saveAll();
    const timer = setInterval(() => {
      if (Date.now() - lastEdit.current >= AUTO_SAVE_PAUSE) void saveAll();
    }, AUTO_SAVE_EVERY);
    window.addEventListener("blur", onBlur);
    return () => {
      clearInterval(timer);
      window.removeEventListener("blur", onBlur);
    };
  }, [autoSave, saveAll]);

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

  /**
   * Shows the file dialog, or opens the Recent entry `recent`. The file gets its
   * own tab, or the current one's place. `discard` is a tab whose changes the user
   * gave up; opening its own file again then shows what is on disk.
   */
  const openFile = useCallback(
    (recent?: number, discard: number | null = null) =>
      exclusive(async () => {
        const requested = ++lastId.current;
        const file =
          recent === undefined
            ? await openDocument(requested, discard)
            : await openRecent(requested, recent, discard);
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

  const open = useCallback((recent?: number) => {
    if (blocked()) return;
    const { tabs, activeId } = stateRef.current;
    const current = tabs.find((t) => t.id === activeId)!;
    if (!tabsEnabledRef.current && isDirty(current)) {
      setPending({ action: "open", id: activeId, done: [], recent });
    } else {
      void openFile(recent);
    }
  }, [openFile]);

  /** Removes tabs without asking. If none is left, an empty tab takes over. */
  const discard = useCallback(
    (ids: number[]) =>
      exclusive(async () => {
        const before = stateRef.current.tabs;
        for (const id of ids) await closeDocument(id);
        const gone = before
          .map((doc, index) => ({ doc, index }))
          .filter(({ doc }) => ids.includes(doc.id) && !isUntouched(doc));
        if (gone.length) {
          closed.current = [...closed.current, ...gone].slice(-CLOSED_LIMIT);
          setClosedCount(closed.current.length);
        }
        const spare = blank(++lastId.current);
        setState((s) => {
          const rest = s.tabs.filter((t) => !ids.includes(t.id));
          if (rest.length === s.tabs.length) return s;
          const tabs = rest.length ? rest : [spare];
          if (!ids.includes(s.activeId)) return { tabs, activeId: s.activeId };
          // The nearest tab that stays, looking right first.
          const at = s.tabs.findIndex((t) => t.id === s.activeId);
          const after = s.tabs.slice(at).find((t) => !ids.includes(t.id));
          const prior = s.tabs.slice(0, at).reverse().find((t) => !ids.includes(t.id));
          return { tabs, activeId: (after ?? prior ?? spare).id };
        });
        return true;
      }),
    [exclusive],
  );

  /** Closes tabs, asking about the unsaved ones first. Cancelling stops there. */
  const closeTabs = useCallback(
    (ids: number[]) => {
      if (blocked()) return;
      const targets = stateRef.current.tabs.filter((t) => ids.includes(t.id));
      const [first, ...queue] = targets.filter(isDirty).map((t) => t.id);
      const clean = targets.filter((t) => !isDirty(t)).map((t) => t.id);
      if (first === undefined) {
        if (clean.length) void discard(clean);
        return;
      }
      activate(first);
      setPending({ action: "closeTab", id: first, done: [], queue, clean });
    },
    [activate, discard],
  );

  const closeTab = useCallback((id: number) => closeTabs([id]), [closeTabs]);

  /** Brings back the tab closed last, with its text and undo history. */
  const reopen = useCallback(() => {
    if (blocked()) return;
    const entry = closed.current.pop();
    if (!entry) return;
    setClosedCount(closed.current.length);
    void exclusive(async () => {
      const id = ++lastId.current;
      const kept = await reopenDocument(entry.doc.id, id);
      // Without its file the text comes back as an unsaved, unnamed document.
      const base = kept || entry.doc.name === null ? entry.doc : { ...entry.doc, name: null, saved: "" };
      const doc = { ...base, id };
      setState((s) => {
        // An empty tab that is all there is makes way, as it does for an opened file.
        if (s.tabs.length === 1 && isUntouched(s.tabs[0])) return { tabs: [doc], activeId: id };
        const tabs = [...s.tabs];
        tabs.splice(Math.min(entry.index, tabs.length), 0, doc);
        return { tabs, activeId: id };
      });
      return true;
    }).then((ok) => {
      if (ok) return;
      closed.current.push(entry);
      setClosedCount(closed.current.length);
    });
  }, [exclusive]);

  /** Moves a tab so that `to` others come before it. */
  const moveTab = useCallback((id: number, to: number) => {
    setState((s) => {
      const tab = s.tabs.find((t) => t.id === id);
      if (!tab) return s;
      const others = s.tabs.filter((t) => t !== tab);
      others.splice(Math.max(0, Math.min(to, others.length)), 0, tab);
      return others.every((t, i) => t === s.tabs[i]) ? s : { ...s, tabs: others };
    });
  }, []);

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
        if (!(await discard([id]))) return;
        const [next, ...queue] = current.queue ?? [];
        if (next === undefined) {
          if (current.clean?.length) await discard(current.clean);
          return;
        }
        activate(next);
        setPending({ ...current, id: next, queue });
      } else if (action === "new") {
        await replaceWithBlank(id);
      } else if (action === "open") {
        await openFile(current.recent, choice === "discard" ? id : null);
      } else if (!askBeforeClosing([...current.done, id])) {
        await exclusive(async () => {
          await getCurrentWindow().destroy();
          return true;
        });
      }
    },
    [save, discard, replaceWithBlank, openFile, askBeforeClosing, exclusive, activate],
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

  /**
   * Runs `task`, which ends the app, once the tabs are remembered for the next run.
   * Files stay as they are meanwhile. Rejects if unsaved text would be lost.
   */
  const holdForRestart = useCallback(
    async (task: () => Promise<void>) => {
      if (blocked()) throw new Error("Another file operation is still running. Try again in a moment.");
      busyRef.current = true;
      setBusy(true);
      try {
        await remember().catch(() => {
          if (stateRef.current.tabs.some(isDirty)) {
            throw new Error("Your unsaved text cannot be kept through a restart. Save it first, then try again.");
          }
        });
        await task();
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [remember],
  );

  /** Saves the active document with the other line ending. */
  const setLineEnding = useCallback(
    (crlf: boolean) => {
      if (blocked()) return;
      update(stateRef.current.activeId, (d) =>
        documentKind(d.name) || d.format.crlf === crlf ? d : { ...d, format: { ...d.format, crlf }, formatChanged: true },
      );
    },
    [update],
  );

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
    setLineEnding,
    undo: () => travel(history.undo),
    redo: () => travel(history.redo),
    setError,
    save,
    newTab,
    open,
    select,
    cycle,
    closeTab,
    closeTabs,
    reopen,
    canReopen: closedCount > 0,
    moveTab,
    resolvePending,
    holdForRestart,
  };
}
