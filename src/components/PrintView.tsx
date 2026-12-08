import { useEffect, useState } from "react";
import { createPortal, flushSync } from "react-dom";

/**
 * What goes on paper. A textarea prints only what is showing, so the whole text is
 * put beside the app while printing. Listening for the print events, rather than
 * wrapping window.print, also covers printing from the webview's own menu.
 */
export function PrintView({ text, fontClass }: { text: string; fontClass: string }) {
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    // Rendered at once: the page is captured as soon as the handler returns.
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);

  if (!printing) return null;
  return createPortal(
    <pre className={`wrap-break-word whitespace-pre-wrap ${fontClass}`}>{text}</pre>,
    document.body,
  );
}
