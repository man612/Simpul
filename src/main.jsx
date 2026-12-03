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
const RecordSyncApp = import.meta.env.MODE === "record-sync-test"
  ? React.lazy(() => import("./record-sync/RecordSyncApp"))
  : null;
const AssetStudio = React.lazy(() => import("./asset-studio"));
createRoot(document.getElementById("root")).render(
  new URLSearchParams(location.search).has("assetstudio") ? (
    <React.Suspense fallback={<div>Memuat aset…</div>}>
      <AssetStudio />
    </React.Suspense>
  ) : RecordSyncApp ? (
    <React.Suspense fallback={null}>
      <RecordSyncApp />
    </React.Suspense>
  ) : (
    <App />
  ),
);
