import { getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { useCallback, useEffect, useRef, useState } from "react";

/** The first look after starting, and how often to look again while the app is open. */
const FIRST_CHECK = 5_000;
const CHECK_EVERY = 6 * 60 * 60 * 1000;
const TIMEOUT = 20_000;

export interface Offer {
  version: string;
  currentVersion: string;
  notes: string;
  /** Made up, from developer mode: nothing is downloaded or installed. */
  example: boolean;
}

export type InstallState =
  | { step: "ready" }
  /** `fraction` is null while the size is unknown. */
  | { step: "downloading"; fraction: number | null }
  | { step: "installing" }
  | { step: "failed"; message: string };

/**
 * Looks for new versions on GitHub (`plugins.updater` in tauri.conf.json) and installs
 * them when the user agrees. `holdForRestart` runs the installation once the open tabs
 * are safely remembered, and rejects if they cannot be.
 */
export function useUpdates(holdForRestart: (task: () => Promise<void>) => Promise<void>) {
  const [version, setVersion] = useState("");
  const [checking, setChecking] = useState(false);
  /** Result of the last check the user asked for. */
  const [status, setStatus] = useState<string | null>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [install, setInstall] = useState<InstallState>({ step: "ready" });
  const update = useRef<Update | null>(null);
  /** True while the popup is up, so that a check cannot swap the update under it. */
  const open = useRef(false);
  /** Versions answered with "Later", not offered again by themselves until a restart. */
  const postponed = useRef(new Set<string>());
  const exampleTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    getVersion().then(setVersion, () => {});
    return () => exampleTimers.current.forEach(clearTimeout);
  }, []);

  function present(next: Offer) {
    open.current = true;
    setInstall({ step: "ready" });
    setOffer(next);
  }

  const look = useCallback(async (asked: boolean) => {
    if (open.current) return;
    if (asked) {
      setChecking(true);
      setStatus(null);
    }
    try {
      const found = await check({ timeout: TIMEOUT });
      if (asked) {
        setStatus(found ? `Version ${found.version} is available.` : "You have the latest version.");
      }
      if (!found || open.current || (!asked && postponed.current.has(found.version))) return;
      update.current = found;
      present({
        version: found.version,
        currentVersion: found.currentVersion,
        notes: found.body?.trim() ?? "",
        example: false,
      });
    } catch (e) {
      // Being offline is not worth a message unless the user is waiting for an answer.
      if (asked) setStatus(`Could not check for updates: ${e}`);
    } finally {
      if (asked) setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (import.meta.env.DEV) return;
    const first = setTimeout(() => void look(false), FIRST_CHECK);
    const repeat = setInterval(() => void look(false), CHECK_EVERY);
    return () => {
      clearTimeout(first);
      clearInterval(repeat);
    };
  }, [look]);

  function close() {
    exampleTimers.current.forEach(clearTimeout);
    exampleTimers.current = [];
    if (offer && !offer.example) postponed.current.add(offer.version);
    open.current = false;
    setOffer(null);
  }

  /** Acts out an installation, so that every state of the popup can be seen. */
  function playExample() {
    const at = (ms: number, run: () => void) => exampleTimers.current.push(setTimeout(run, ms));
    for (let i = 0; i <= 20; i++) {
      at(i * 120, () => setInstall({ step: "downloading", fraction: i / 20 }));
    }
    at(2600, () => setInstall({ step: "installing" }));
    at(4200, close);
  }

  async function accept() {
    if (!offer) return;
    setInstall({ step: "downloading", fraction: null });
    if (offer.example) return playExample();
    const found = update.current!;
    try {
      let total = 0;
      let done = 0;
      await found.download((e) => {
        if (e.event === "Started") total = e.data.contentLength ?? 0;
        else if (e.event === "Progress") {
          done += e.data.chunkLength;
          setInstall({ step: "downloading", fraction: total ? Math.min(1, done / total) : null });
        }
      });
      setInstall({ step: "installing" });
      await holdForRestart(async () => {
        // On Windows the installer closes and reopens the app itself.
        await found.install();
        await relaunch();
      });
    } catch (e) {
      setInstall({ step: "failed", message: e instanceof Error ? e.message : String(e) });
    }
  }

  function showExample() {
    if (open.current) return;
    const [major, minor] = version.split(".").map(Number);
    present({
      version: `${major || 0}.${(minor || 0) + 1}.0`,
      currentVersion: version,
      notes:
        "This is an example of the update popup.\n" +
        "• Notes about the new version appear here\n" +
        "• Nothing is downloaded or installed",
      example: true,
    });
  }

  return {
    version,
    checking,
    status,
    offer,
    install,
    checkNow: () => void look(true),
    showExample,
    accept: () => void accept(),
    close,
  };
}

export type Updates = ReturnType<typeof useUpdates>;
