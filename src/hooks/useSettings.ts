import { useEffect, useState } from "react";
import type { Ambience } from "../lib/ambient";

export interface Settings {
  theme: "light" | "dark";
  wrap: boolean;
  fontSize: number;
  font: "mono" | "sans" | "serif";
  tabs: boolean;
  statusBar: boolean;
  spellCheck: boolean;
  superCozy: boolean;
  autoSave: boolean;
  alwaysOnTop: boolean;
  typewriter: boolean;
  ambient: Ambience;
  /** 0 to 1. */
  ambientVolume: number;
  /** Hidden: turned on and off by clicking the logo in Settings five times. */
  developerMode: boolean;
}

const KEY = "cozy-notepad:settings";
export const DEFAULT_FONT_SIZE = 16;
export const clampFontSize = (size: number) => Math.min(40, Math.max(10, size));

function load(): Settings {
  const defaults: Settings = {
    theme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
    wrap: true,
    fontSize: DEFAULT_FONT_SIZE,
    font: "mono",
    tabs: true,
    statusBar: true,
    spellCheck: false,
    superCozy: false,
    autoSave: false,
    alwaysOnTop: false,
    typewriter: false,
    ambient: "off",
    ambientVolume: 0.4,
    developerMode: false,
  };
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return defaults;
  }
}

export function useSettings() {
  const [settings, setSettings] = useState(load);

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(settings));
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.toggleAttribute("data-cozy", settings.superCozy);
  }, [settings]);

  return [settings, setSettings] as const;
}
