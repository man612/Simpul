import React from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/geist-sans/500.css";
import "./mobile/mobile.css";
import "./style.css";
import "./ui-refinement.css";
import "./context-ui.css";
import "./industrial-soft.css";
import "./responsive-forms.css";
import App from "./app/App";
const modeKey = "simpul-workspace-mode";
const AssetStudio = React.lazy(() => import("./asset-studio"));

async function workspaceApp() {
  const lastMode = localStorage.getItem(modeKey);
  let mode;
  try {
    const response = await fetch("/api/workspace/mode", {
      cache: "no-store", signal: AbortSignal.timeout(1500),
    });
    if (response.ok) mode = await response.json();
  } catch {
    // Offline reloads reopen the workspace already stored in this browser.
  }
  if (import.meta.env.MODE === "record-sync-test" || mode?.mode === "records"
      || lastMode === "records") {
    const { default: RecordSyncApp, finishBrowserRollback } = await import("./record-sync/RecordSyncApp");
    if (import.meta.env.MODE !== "record-sync-test" && mode?.mode === "legacy" && mode.rollbackSource) {
      try {
        if (await finishBrowserRollback(mode.rollbackSource)) {
          localStorage.setItem(modeKey, "legacy");
          return <App />;
        }
      } catch {
        // Keep the record workspace available for exporting local changes.
      }
    }
    localStorage.setItem(modeKey, "records");
    return <RecordSyncApp />;
  }
  return <App />;
}

const root = createRoot(document.getElementById("root"));
if (new URLSearchParams(location.search).has("assetstudio")) {
  root.render(<React.Suspense fallback={<div>Memuat aset…</div>}><AssetStudio /></React.Suspense>);
} else {
  root.render(<div className="page-loading" role="status">Memuat data…</div>);
  void workspaceApp().then(element => root.render(element)).catch(() => {
    root.render(<div className="page-loading" role="alert">Ruang kerja belum dapat dibuka. Muat ulang halaman untuk mencoba lagi.</div>);
  });
}
