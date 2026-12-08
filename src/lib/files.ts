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

/** Resolves to null if the user cancels the dialog. */
export const openDocument = (id: number) => invoke<OpenedFile | null>("open_document", { id });

/** Resolves to the file name, or null if the user cancels the dialog. */
export const saveDocument = (id: number, contents: string, format: Format, saveAs: boolean) =>
  invoke<string | null>("save_document", { id, contents, format, saveAs });

/**
 * Opens the next file that was dropped on the window or named on the command line.
 * Resolves to null once there are none left.
 */
export const openPendingDocument = (id: number) =>
  invoke<OpenedFile | null>("open_pending_document", { id });

export const closeDocument = (id: number) => invoke<void>("close_document", { id });

/** A tab to remember for the next run. `draft` is null when nothing is unsaved. */
export interface SessionTab {
  id: number;
  format: Format;
  draft: { contents: string; saved: string } | null;
}

/** Mirrors the structs in src-tauri/src/session.rs. */
export interface Session {
  tabs: { id: number; name: string | null; contents: string; saved: string; format: Format }[];
  active: number;
  warnings: string[];
}

export const restoreSession = () => invoke<Session>("restore_session");

/** Rejects if the tabs cannot be remembered. */
export const saveSession = (tabs: SessionTab[], active: number) =>
  invoke<void>("save_session", { tabs, active });
