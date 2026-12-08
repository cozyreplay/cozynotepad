import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { restoreSession } from "./lib/files";

// Restoring also resets the file paths Rust holds, so they match the tabs shown here
// even after a webview reload. It must finish before anything can save the session.
restoreSession()
  .catch((e) => ({ tabs: [], active: 0, warnings: [`Could not restore your tabs: ${e}`] }))
  .then((session) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <App session={session} />
      </StrictMode>,
    );
  });
