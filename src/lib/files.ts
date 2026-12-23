import { invoke } from "@tauri-apps/api/core";

/** Mirrors the structs in src-tauri/src/document.rs. */
export interface Format {
  bom: boolean;
  crlf: boolean;
}

export interface OpenedFile {
  /** The tab holding the file: the one asked for, unless it was already open. */
  id: number;
  name: string;
  contents: string;
  format: Format;
}

// Rust remembers the file behind each tab id; paths never cross into the webview.

/**
 * Resolves to null if the user cancels the dialog. `discard` is a tab whose changes
 * the user gave up: if it holds the chosen file, that is read again into `id`.
 */
export const openDocument = (id: number, discard: number | null) =>
  invoke<OpenedFile | null>("open_document", { id, discard });

/**
 * Neither "changed" (by another program) nor "formatted" (a document with formatting
 * that saving would remove) overwrote the file.
 */
export type SaveOutcome =
  | { status: "saved"; name: string }
  | { status: "cancelled" }
  | { status: "changed"; name: string }
  | { status: "formatted"; name: string };

/** With `ask`, Rust asks whether to overwrite such a file. */
export const saveDocument = (
  id: number,
  contents: string,
  format: Format,
  saveAs: boolean,
  ask: boolean,
) => invoke<SaveOutcome>("save_document", { id, contents, format, saveAs, ask });

/**
 * Opens the next file that was dropped on the window or named on the command line.
 * Resolves to null once there are none left.
 */
export const openPendingDocument = (id: number) =>
  invoke<OpenedFile | null>("open_pending_document", { id });

/** A file in the Recent list. `key` names it for `openRecent`; Rust keeps the path. */
export interface RecentFile {
  key: number;
  name: string;
  /** Name of the folder it is in, to tell apart files of the same name. */
  folder: string;
}

export const listRecent = () => invoke<RecentFile[]>("list_recent_files");

/** Rejects if the file cannot be read, and then leaves the list if it is gone. */
export const openRecent = (id: number, key: number, discard: number | null) =>
  invoke<OpenedFile>("open_recent_document", { id, key, discard });

export const clearRecent = () => invoke<void>("clear_recent_files");

export const closeDocument = (id: number) => invoke<void>("close_document", { id });

/**
 * Gives the file of the closed tab `old` to the tab `id`. Resolves to false if it
 * is no longer remembered or is open in another tab, so the tab has no file.
 */
export const reopenDocument = (old: number, id: number) =>
  invoke<boolean>("reopen_document", { old, new: id });

/** A tab to remember for the next run. `draft` is null when nothing is unsaved. */
export interface SessionTab {
  id: number;
  format: Format;
  draft: { contents: string; saved: string } | null;
  conflict: boolean;
}

/** Mirrors the structs in src-tauri/src/session.rs. */
export interface Session {
  tabs: {
    id: number;
    name: string | null;
    contents: string;
    saved: string;
    format: Format;
    formatChanged: boolean;
    conflict: boolean;
  }[];
  active: number;
  warnings: string[];
}

export const restoreSession = () => invoke<Session>("restore_session");

/** Rejects if the tabs cannot be remembered. */
export const saveSession = (tabs: SessionTab[], active: number) =>
  invoke<void>("save_session", { tabs, active });

/** Opens an http(s) link in the default browser. Rust refuses anything else. */
export const openLink = (url: string) => invoke<void>("open_link", { url });
