import { type Dispatch, type ReactNode, type SetStateAction, useEffect, useRef } from "react";
import { clampFontSize, DEFAULT_FONT_SIZE, type Settings } from "../hooks/useSettings";
import { Button } from "./Button";

interface Props {
  settings: Settings;
  onChange: Dispatch<SetStateAction<Settings>>;
  onClose: () => void;
}

const SELECT = "rounded-md border border-line bg-paper px-2 py-1 outline-accent";

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line py-3">
      <div>
        <div>{label}</div>
        {hint && <div className="text-xs text-muted">{hint}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-1">{children}</div>
    </div>
  );
}

/** A full-window page. As a modal dialog, it keeps focus and input off the editor behind it. */
export function SettingsPage({ settings, onChange, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    onChange((s) => ({ ...s, [key]: value }));
  const resize = (delta: number) =>
    onChange((s) => ({ ...s, fontSize: clampFontSize(s.fontSize + delta) }));

  const toggle = (key: "wrap" | "tabs" | "statusBar" | "spellCheck" | "superCozy", label: string) => (
    <input
      type="checkbox"
      aria-label={label}
      checked={settings[key]}
      onChange={(e) => set(key, e.target.checked)}
      className="size-4 accent-accent"
    />
  );

  return (
    <dialog
      ref={ref}
      aria-labelledby="settings-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-0 size-full max-h-none max-w-none overflow-y-auto bg-paper text-sm text-ink"
    >
      <div className="mx-auto max-w-lg px-5 py-4">
        <div className="flex items-center justify-between">
          <h1 id="settings-title" className="text-lg font-semibold">
            Settings
          </h1>
          <Button autoFocus onClick={onClose} title="Esc">
            Done
          </Button>
        </div>

        <Row label="Theme">
          <select
            aria-label="Theme"
            value={settings.theme}
            onChange={(e) => set("theme", e.target.value as Settings["theme"])}
            className={SELECT}
          >
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </Row>
        <Row label="Super Cozy Mode" hint="Candlelight, drifting embers and a sleeping cat">
          {toggle("superCozy", "Super Cozy Mode")}
        </Row>
        <Row label="Font">
          <select
            aria-label="Font"
            value={settings.font}
            onChange={(e) => set("font", e.target.value as Settings["font"])}
            className={SELECT}
          >
            <option value="mono">Monospace</option>
            <option value="sans">Sans serif</option>
            <option value="serif">Serif</option>
          </select>
        </Row>
        <Row label="Text size" hint="Also Ctrl+scroll wheel, or Ctrl+= and Ctrl+-">
          <Button aria-label="Smaller text" onClick={() => resize(-1)}>
            −
          </Button>
          <span aria-live="polite" className="w-12 text-center">
            {settings.fontSize}px
          </span>
          <Button aria-label="Larger text" onClick={() => resize(1)}>
            +
          </Button>
          <Button onClick={() => set("fontSize", DEFAULT_FONT_SIZE)}>Reset</Button>
        </Row>
        <Row label="Word wrap">{toggle("wrap", "Word wrap")}</Row>
        <Row label="Spell check">{toggle("spellCheck", "Spell check")}</Row>
        <Row label="Status bar" hint="Line, column, word count and file format">
          {toggle("statusBar", "Status bar")}
        </Row>
        <Row
          label="Tabs"
          hint="When off, New and Open replace the current document. Tabs already open stay until you close them."
        >
          {toggle("tabs", "Tabs")}
        </Row>
      </div>
    </dialog>
  );
}
