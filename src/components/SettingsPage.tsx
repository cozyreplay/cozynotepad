import { type Dispatch, type ReactNode, type SetStateAction, useEffect, useRef, useState } from "react";
// Not inlined: the CSP does not allow data: images.
import icon from "../../app-icon.svg?no-inline";
import { clampFontSize, DEFAULT_FONT_SIZE, type Settings } from "../hooks/useSettings";
import type { Updates } from "../hooks/useUpdates";
import { Button } from "./Button";

interface Props {
  settings: Settings;
  onChange: Dispatch<SetStateAction<Settings>>;
  updates: Updates;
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

const LOGO_CLICKS = 5;
/** A longer pause between clicks starts the count over. */
const LOGO_PAUSE = 2000;

/** The app's logo. Five quick clicks turn developer mode on or off. */
function Logo({ developerMode, onToggle }: { developerMode: boolean; onToggle: () => void }) {
  const clicks = useRef({ count: 0, last: 0 });
  const [toggled, setToggled] = useState(false);

  function click() {
    const now = Date.now();
    const { count, last } = clicks.current;
    const next = now - last > LOGO_PAUSE ? 1 : count + 1;
    clicks.current = { count: next % LOGO_CLICKS, last: now };
    if (next < LOGO_CLICKS) return;
    setToggled(true);
    onToggle();
  }

  return (
    <footer className="flex flex-col items-center gap-2 pt-8 pb-4">
      <button type="button" aria-label="CozyNotepad" onClick={click} className="outline-accent">
        <img src={icon} alt="" draggable={false} className="size-8" />
      </button>
      <p role="status" className="min-h-4 text-xs text-muted">
        {developerMode ? "Developer mode is on" : toggled && "Developer mode is off"}
      </p>
    </footer>
  );
}

/** A full-window page. As a modal dialog, it keeps focus and input off the editor behind it. */
export function SettingsPage({ settings, onChange, updates, onClose }: Props) {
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

  const toggle = (key: "wrap" | "tabs" | "statusBar" | "spellCheck" | "superCozy" | "autoSave" | "typewriter", label: string) => (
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
        <Row label="Ambient sound" hint="Soft rain, a crackling fire or a fire in a storm, made on the fly">
          <select
            aria-label="Ambient sound"
            value={settings.ambient}
            onChange={(e) => set("ambient", e.target.value as Settings["ambient"])}
            className={SELECT}
          >
            <option value="off">Off</option>
            <option value="rain">Rain</option>
            <option value="fire">Fireplace</option>
            <option value="storm-fire">Fireplace during a Thunderstorm</option>
          </select>
          <input
            type="range"
            aria-label="Ambient volume"
            min={0}
            max={1}
            step={0.05}
            value={settings.ambientVolume}
            disabled={settings.ambient === "off"}
            onChange={(e) => set("ambientVolume", Number(e.target.value))}
            className="ml-2 w-24 accent-accent disabled:opacity-50"
          />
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
        <Row
          label="Typewriter scrolling"
          hint="Keeps the line you are typing on in the middle of the window"
        >
          {toggle("typewriter", "Typewriter scrolling")}
        </Row>
        <Row
          label="Auto-save"
          hint="Saves open files when the window loses focus and every few seconds while you type. Untitled tabs are not saved."
        >
          {toggle("autoSave", "Auto-save")}
        </Row>
        <Row label="Updates" hint={updates.status ?? `You have version ${updates.version}`}>
          <Button disabled={updates.checking} onClick={updates.checkNow}>
            {updates.checking ? "Checking…" : "Check for updates"}
          </Button>
        </Row>
        {settings.developerMode && (
          <Row label="Example update popup" hint="Developer mode. Nothing is downloaded or installed.">
            <Button onClick={updates.showExample}>Show</Button>
          </Row>
        )}
        <Logo
          developerMode={settings.developerMode}
          onToggle={() => set("developerMode", !settings.developerMode)}
        />
      </div>
    </dialog>
  );
}
