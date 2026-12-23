import { useEffect, useRef } from "react";
// Not inlined: the CSP does not allow data: images.
import icon from "../../app-icon.svg?no-inline";
import type { InstallState, Offer } from "../hooks/useUpdates";

interface Props {
  offer: Offer;
  install: InstallState;
  onAccept: () => void;
  onClose: () => void;
  onReleasePage: () => void;
}

export function UpdateDialog({ offer, install, onAccept, onClose, onReleasePage }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const busy = install.step === "downloading" || install.step === "installing";
  const percent =
    install.step === "downloading" && install.fraction !== null
      ? Math.round(install.fraction * 100)
      : null;
  /** Null while the size is unknown. */
  const shown = install.step === "installing" ? 100 : percent;

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  // showModal() focuses the first control, which is the link.
  useEffect(() => primary.current?.focus(), [install.step]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="update-title"
      onKeyDown={(e) => {
        // Stops the webview from closing the dialog by itself during an installation.
        if (e.key === "Escape" && busy) e.preventDefault();
      }}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      className="m-auto w-96 max-w-[calc(100%-2rem)] rounded-2xl border border-line bg-chrome p-6 text-center text-sm text-ink shadow-xl backdrop:bg-black/40"
    >
      <img src={icon} alt="" draggable={false} className="mx-auto size-16" />
      <h2 id="update-title" className="mt-3 text-lg font-semibold">
        Update available
      </h2>
      <p className="mt-1 text-muted">
        CozyNotepad {offer.version} is ready. You have {offer.currentVersion}.
      </p>
      {offer.example && <p className="mt-1 text-xs text-accent">Example only</p>}
      {offer.notes && (
        <div className="mt-4 max-h-40 overflow-y-auto rounded-lg border border-line bg-paper p-3 text-left break-words whitespace-pre-wrap">
          {offer.notes}
        </div>
      )}

      {busy ? (
        <div className="mt-5">
          {/* Not a <progress>, which WebKitGTK paints green whatever the accent color. */}
          <div
            role="progressbar"
            aria-label="Update progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={shown ?? undefined}
            className="h-2 overflow-hidden rounded-full bg-line"
          >
            <div
              className={`h-full rounded-full bg-accent ${shown === null ? "w-full animate-pulse" : ""}`}
              style={shown === null ? undefined : { width: `${shown}%` }}
            />
          </div>
          <p role="status" className="mt-2 text-muted">
            {install.step === "installing"
              ? "Installing. CozyNotepad will restart."
              : `Downloading${percent === null ? "" : ` ${percent}%`}`}
          </p>
        </div>
      ) : (
        <>
          {install.step === "failed" && (
            <p role="alert" className="mt-4 break-words text-accent">
              The update was not installed: {install.message}
            </p>
          )}
          <button type="button" className="mt-4 text-muted underline outline-accent" onClick={onReleasePage}>
            {install.step === "failed" ? "Download it from GitHub" : "See the release on GitHub"}
          </button>
          <div className="mt-5 flex justify-center gap-2">
            <button
              type="button"
              className="rounded-md border border-line px-4 py-1.5 hover:bg-line"
              onClick={onClose}
            >
              Later
            </button>
            <button
              type="button"
              ref={primary}
              className="rounded-md bg-accent px-4 py-1.5 text-paper"
              onClick={onAccept}
            >
              {install.step === "failed" ? "Try again" : "Update now"}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
