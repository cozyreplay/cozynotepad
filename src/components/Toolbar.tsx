import type { Settings } from "../hooks/useSettings";
import type { RecentFile } from "../lib/files";
import { Button } from "./Button";
import { Menu, type MenuItem } from "./Menu";

interface Props {
  settings: Settings;
  disabled: boolean;
  onNew: () => void;
  onOpen: () => void;
  /** Where the Recent menu is showing, in window coordinates, and what it lists. */
  recent: { x: number; y: number; files: RecentFile[] } | null;
  onRecent: () => void;
  onOpenRecent: (key: number) => void;
  onClearRecent: () => void;
  onCloseRecent: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onFind: () => void;
  onReplace: () => void;
  onPrint: () => void;
  onToggleWrap: () => void;
  onTogglePin: () => void;
  onToggleTheme: () => void;
  onSettings: () => void;
}

export function Toolbar(props: Props) {
  const { settings, disabled, recent } = props;
  const recentItems = (files: RecentFile[]): MenuItem[] => [
    ...(files.length
      ? files.map((f) => ({
          label: f.name,
          hint: f.folder,
          onSelect: () => props.onOpenRecent(f.key),
        }))
      : [{ label: "No recent files", disabled: true, onSelect: () => {} }]),
    {
      label: "Clear Recent Files",
      separatorBefore: true,
      disabled: files.length === 0,
      onSelect: props.onClearRecent,
    },
  ];
  return (
    <header className="flex flex-wrap items-center gap-1 border-b border-line bg-chrome px-2 py-1.5 text-sm">
      <Button disabled={disabled} onClick={props.onNew} title="Ctrl+N">
        New
      </Button>
      <Button disabled={disabled} onClick={props.onOpen} title="Ctrl+O">
        Open
      </Button>
      <Button
        id="recent-button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={recent !== null}
        onClick={props.onRecent}
        title="Ctrl+Shift+O"
      >
        Recent
      </Button>
      <Button disabled={disabled} onClick={props.onSave} title="Ctrl+S">
        Save
      </Button>
      <Button disabled={disabled} onClick={props.onSaveAs} title="Ctrl+Shift+S">
        Save as
      </Button>
      <span aria-hidden className="mx-1 h-4 border-l border-line" />
      <Button onClick={props.onFind} title="Ctrl+F">
        Find
      </Button>
      <Button onClick={props.onReplace} title="Ctrl+H">
        Replace
      </Button>
      <Button onClick={props.onPrint} title="Ctrl+P">
        Print
      </Button>
      <div className="ml-auto flex gap-1">
        <Button
          aria-pressed={settings.alwaysOnTop}
          onClick={props.onTogglePin}
          title="Keep this window above others (Ctrl+T)"
        >
          Pin
        </Button>
        <Button aria-pressed={settings.wrap} onClick={props.onToggleWrap} title="Alt+Z">
          Wrap
        </Button>
        <Button onClick={props.onToggleTheme}>
          {settings.theme === "dark" ? "Light" : "Dark"}
        </Button>
        <Button onClick={props.onSettings} title="Ctrl+,">
          Settings
        </Button>
      </div>
      {recent && (
        <Menu
          label="Recent files"
          x={recent.x}
          y={recent.y}
          items={recentItems(recent.files)}
          onClose={props.onCloseRecent}
        />
      )}
    </header>
  );
}
