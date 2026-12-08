import type { Settings } from "../hooks/useSettings";
import { Button } from "./Button";

interface Props {
  settings: Settings;
  disabled: boolean;
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onFind: () => void;
  onReplace: () => void;
  onPrint: () => void;
  onToggleWrap: () => void;
  onToggleTheme: () => void;
  onSettings: () => void;
}

export function Toolbar(props: Props) {
  const { settings, disabled } = props;
  return (
    <header className="flex flex-wrap items-center gap-1 border-b border-line bg-chrome px-2 py-1.5 text-sm">
      <Button disabled={disabled} onClick={props.onNew} title="Ctrl+N">
        New
      </Button>
      <Button disabled={disabled} onClick={props.onOpen} title="Ctrl+O">
        Open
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
    </header>
  );
}
