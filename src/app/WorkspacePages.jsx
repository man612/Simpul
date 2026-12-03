import React, {
  useState,
  useEffect,
  useRef,
  useLayoutEffect,
  useMemo,
  useCallback,
} from "react";
import { motion, AnimatePresence } from "motion/react";
import * as I from "lucide-react";
import {
  ContextHome,
  ContextBrowse,
  LocationOverview,
  ProjectOverview,
} from "../context-ui";
import { SystemGallery } from "../polished-ui";
import { PageMotion, AnimatedText } from "../motion-system";
import { Button } from "../components/ActionButton";
import { ConflictPanel } from "../form-controls";
import { seed, kinds } from "../model";
import { exportFile } from "../store";
import RecordBrowser from "../features/records/RecordBrowser";
const VisualWorkspace = React.lazy(() =>
  import("../visual-workspace").then((m) => ({ default: m.VisualWorkspace })),
);
const MapStudio = React.lazy(() =>
  import("../studio").then((m) => ({ default: m.MapStudio })),
);
import Tools from "../features/tools/Tools";
export default React.memo(function WorkspacePages({
  page,
  current,
  idx,
  data,
  recentId,
  browseMode,
  locationId,
  startFloor,
  startView,
  startLayer,
  scope,
  filter,
  query,
  floor,
  toolProject,
  tool,
  status,
  ws,
  dark,
  A,
}) {
  const {
    openProject,
    openLocation,
    openBrowse,
    create,
    setDetail,
    go,
    setBrowseMode,
    openWorkspace,
    setEditor,
    openTools,
    save,
    setFloor,
    notify,
    setTool,
    sync,
    resolve,
    mutate,
    setDark,
    setFilter,
    setQuery,
    setToolProject,
  } = A;
  const title = {
    home: "Buku kerja.",
    projects: "Proyek",
    workspace: current?.name || "Ruang kerja",
    tools: "Toolbox",
    library: "Pustaka",
    more: "Pengaturan",
    map: "Denah",
    all: "Semua data",
  }[page];
  return (
    <main className="page-shell">
      <PageMotion page={page}>
        <React.Suspense
          fallback={
            <div className="page-loading" role="status">
              Menyiapkan ruang kerja…
            </div>
          }
        >
          {![
            "workspace",
            "home",
            "projects",
            "projectOverview",
            "locationOverview",
          ].includes(page) && (
            <div className="pagehead">
              <div className="eyebrow">
                SIMPUL / {page === "workspace" ? "RUANG KERJA" : "FIELD BOOK"}
              </div>
              <h1>
                <AnimatedText value={title} />
              </h1>
              <p className="muted">
                <AnimatedText
                  value={
                    page === "home"
                      ? "Seluruh pekerjaan teknis dalam satu tempat."
                      : page === "workspace"
                        ? "Dokumentasi, perangkat dan koneksi."
                        : page === "tools"
                          ? "Hitung, periksa dan dokumentasikan."
                          : status
                  }
                />
              </p>
            </div>
          )}
          {page === "home" && (
            <>
              <ContextHome
                idx={idx}
                data={data}
                recentId={recentId}
                openProject={openProject}
                openLocation={openLocation}
                openBrowse={openBrowse}
                create={create}
                onDetail={setDetail}
                onSearch={() => go("all")}
                openTools={() => openTools("")}
                openLibrary={() => go("library")}
              />
              <div className="sectionhead">
                <h2>Jelajahi sistem</h2>
                <small>Lintas proyek</small>
              </div>
              <SystemGallery
                data={data}
                onSelect={(k) => {
                  go("all");
                  setFilter(k);
                }}
              />
            </>
          )}
          {page === "projects" && (
            <ContextBrowse
              idx={idx}
              mode={browseMode}
              setMode={setBrowseMode}
              openProject={openProject}
              openLocation={openLocation}
              create={create}
            />
          )}{" "}
          {page === "projectOverview" && current && (
            <ProjectOverview
              p={current}
              idx={idx}
              openWorkspace={openWorkspace}
              openLocation={(id) => openLocation(id, current.id)}
              create={create}
              onDetail={setDetail}
              edit={(r) => setEditor({ ...r })}
              openTools={openTools}
              save={save}
            />
          )}{" "}
          {page === "locationOverview" && (
            <LocationOverview
              g={idx.locations.find((g) => g.id === locationId)}
              idx={idx}
              openProject={openProject}
              openWorkspace={openWorkspace}
              onDetail={setDetail}
              create={create}
              edit={(r) => setEditor({ ...r })}
            />
          )}
          {page === "workspace" && current && (
            <VisualWorkspace
              key={
                current.id +
                ":" +
                startFloor +
                ":" +
                startView +
                ":" +
                startLayer
              }
              initialFloor={startFloor}
              initialView={startView}
              initialLayer={startLayer}
              project={current}
              scope={scope}
              create={create}
              save={save}
              openDetail={setDetail}
              editProject={() => setEditor({ ...current })}
              editMap={(id) => {
                setFloor(id);
                go("map");
              }}
              notify={notify}
            />
          )}
          {(page === "all" || page === "library") && (
            <RecordBrowser
              key={page}
              page={page}
              data={data}
              idx={idx}
              filter={filter}
              setFilter={setFilter}
              query={query}
              setQuery={setQuery}
              openProject={A.openProject}
              openLocation={A.openLocation}
              onDetail={A.setDetail}
              onCreate={() => A.setModal("create")}
            />
          )}
          {page === "map" && (
            <MapStudio
              data={data}
              scope={scope}
              floor={floor}
              setFloor={setFloor}
              create={create}
              save={save}
              detail={setDetail}
              notify={notify}
            />
          )}
          {page === "tools" && (
            <>
              {toolProject && (
                <div className="ctx-tool-context">
                  <I.Folder size={17} />
                  <span>
                    Hasil untuk <b>{idx.by.get(toolProject)?.name}</b>
                  </span>
                  <button onClick={() => setToolProject("")}>Lepaskan</button>
                </div>
              )}
              <Tools
                tool={tool}
                setTool={setTool}
                onSave={(t) =>
                  create("note", {
                    name: "Hasil kalkulator",
                    notes: t,
                    projectId: toolProject || "",
                  })
                }
              />
            </>
          )}
          {page === "more" && (
            <>
              <div className="surface settings">
                <h2>Ruang kerja lokal</h2>
                <p>
                  <AnimatedText value={status} />
                </p>
                <ConflictPanel
                  conflicts={ws.conflicts || []}
                  resolve={resolve}
                />
                <Button onClick={sync}>
                  <I.RefreshCw size={17} /> Sinkronisasi
                </Button>
                <Button
                  secondary
                  onClick={() =>
                    exportFile(
                      "simpul-backup.json",
                      JSON.stringify({ version: 1, data }, null, 2),
                    )
                  }
                >
                  <I.Download size={17} /> Ekspor backup JSON
                </Button>
                <label className="action secondary">
                  Impor backup (gabungkan)
                  <input
                    hidden
                    type="file"
                    accept=".json"
                    onChange={async (e) => {
                      try {
                        const j = JSON.parse(await e.target.files[0].text());
                        if (
                          !Array.isArray(j.data) ||
                          j.data.some(
                            (r) =>
                              !r.id ||
                              !kinds[r.kind] ||
                              typeof r.name !== "string",
                          )
                        )
                          throw Error();
                        await mutate((old) => [
                          ...new Map(
                            [...old, ...j.data].map((r) => [r.id, r]),
                          ).values(),
                        ]);
                        notify("Backup digabung");
                      } catch {
                        notify("Backup tidak valid");
                      }
                      e.target.value = "";
                    }}
                  />
                </label>
                <Button
                  secondary
                  onClick={async () => {
                    if (data.length) {
                      notify(
                        "Contoh hanya dapat ditambah ke ruang kerja kosong",
                      );
                      return;
                    }
                    try {
                      await mutate(() => seed());
                    } catch {}
                  }}
                >
                  Muat contoh proyek
                </Button>
                <Button secondary onClick={() => setDark(!dark)}>
                  Tema {dark ? "terang" : "gelap"}
                </Button>
              </div>
              <div className="surface">
                <h2>Tentang Simpul</h2>
                <p>
                  Versi 0.1 · Local workspace. AGPL-3.0, UI turunan TREK /
                  Langkah. Jangan publikasikan layanan ini tanpa autentikasi.
                  Referensi keselamatan wajib diverifikasi dengan manual dan
                  teknisi kompeten.
                </p>
              </div>
            </>
          )}
        </React.Suspense>
      </PageMotion>
    </main>
  );
});
