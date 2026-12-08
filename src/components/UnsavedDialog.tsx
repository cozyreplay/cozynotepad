import { useEffect, useRef } from "react";

interface Props {
  name: string;
  onChoose: (choice: "save" | "discard" | "cancel") => void;
}

export function UnsavedDialog({ name, onChoose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const button = "rounded-md border border-line px-3 py-1.5 hover:bg-line";

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onChoose("cancel");
      }}
      className="m-auto max-w-sm rounded-xl border border-line bg-chrome p-5 text-sm text-ink shadow-xl backdrop:bg-black/40"
    >
      <p className="mb-4 break-words">Save changes to {name}?</p>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          autoFocus
          className="rounded-md bg-accent px-3 py-1.5 text-paper"
          onClick={() => onChoose("save")}
        >
          Save
        </button>
        <button type="button" className={button} onClick={() => onChoose("discard")}>
          Don't save
        </button>
        <button type="button" className={button} onClick={() => onChoose("cancel")}>
          Cancel
        </button>
      </div>
    </dialog>
  );
}
