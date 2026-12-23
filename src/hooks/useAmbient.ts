import { useEffect, useRef } from "react";
import { type Ambience, type Ambient, createAmbient } from "../lib/ambient";

/** Plays the chosen ambient sound for as long as the app is open. */
export function useAmbient(kind: Ambience, volume: number) {
  const ambient = useRef<Ambient | null>(null);

  useEffect(() => {
    ambient.current ??= createAmbient();
    ambient.current.set(kind, volume);
  }, [kind, volume]);

  useEffect(() => {
    // A sound chosen in an earlier run may be held back until the first click or key.
    const resume = () => ambient.current?.resume();
    window.addEventListener("pointerdown", resume);
    window.addEventListener("keydown", resume);
    return () => {
      window.removeEventListener("pointerdown", resume);
      window.removeEventListener("keydown", resume);
      ambient.current?.close();
      ambient.current = null;
    };
  }, []);
}
