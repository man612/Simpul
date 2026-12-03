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
import MSheet from "../mobile/components/MSheet";
import { SheetFrame, SheetHeading, SheetCloseContext } from "../SheetFrame";
import { AssetArt } from "../asset-art";
import { kinds, kindLabel, uid } from "../model";
import { Button } from "../components/ActionButton";
const DeviceModelImport = React.lazy(() =>
  import("../design-controls").then((m) => ({ default: m.DeviceModelImport })),
);
const WiringVisual = React.lazy(() =>
  import("../engineering").then((m) => ({ default: m.WiringVisual })),
);
import Editor from "../features/records/RecordEditor";
import Detail from "../features/records/RecordDetail";
export default function WorkspaceOverlays({
  modal,
  editor,
  showEditor,
  editorMemory,
  active,
  displayedDetail,
  deleteId,
  data,
  saving,
  A,
}) {
  const {
    setModal,
    create,
    setEditor,
    save,
    setDetail,
    by,
    saveMany,
    setDeleteId,
    remove,
  } = A;
  return (
    <>
      <MSheet
        open={modal === "create"}
        onClose={() => setModal("")}
        ariaLabel="Tambah data"
        variant="bottom"
        className="ds-framed"
      >
        <SheetCloseContext.Provider value={() => setModal("")}>
          <SheetFrame
            header={
              <SheetHeading
                title="Tambah data"
                subtitle="Pilih jenis dokumentasi"
              />
            }
          >
            <div className="creategrid">
              {Object.entries(kinds).map(([k, [n, C]]) => (
                <button key={k} className="surface" onClick={() => create(k)}>
                  <AssetArt record={{ kind: k }} size={58} />
                  <b>{n}</b>
                </button>
              ))}
            </div>
          </SheetFrame>
        </SheetCloseContext.Provider>
      </MSheet>
      {(editor || showEditor) && editorMemory.current && (
        <Editor
          key={editorMemory.current.id}
          open={!!editor}
          value={editorMemory.current}
          data={data}
          close={() => setEditor(null)}
          save={save}
          saving={saving}
        />
      )}
      <MSheet
        open={!!active}
        onClose={() => setDetail(null)}
        ariaLabel="Detail"
        className="ds-framed"
      >
        <SheetCloseContext.Provider value={() => setDetail(null)}>
          {displayedDetail && (
            <SheetFrame
              header={
                <SheetHeading
                  title={displayedDetail.name}
                  subtitle={
                    kindLabel(displayedDetail.kind) +
                    " · " +
                    (displayedDetail.status || "")
                  }
                />
              }
              footer={
                <>
                  <Button
                    onClick={() => {
                      setEditor({ ...active });
                      setDetail(null);
                    }}
                  >
                    Sunting
                  </Button>
                  <div className="two">
                    <Button
                      secondary
                      onClick={() => {
                        setEditor({
                          ...active,
                          id: uid(),
                          name: active.name + " (salinan)",
                        });
                        setDetail(null);
                      }}
                    >
                      Duplikasi
                    </Button>
                    <Button
                      secondary
                      danger
                      onClick={() => setDeleteId(active.id)}
                    >
                      Hapus
                    </Button>
                  </div>
                </>
              }
            >
              <div className="detail-hero" data-system={displayedDetail.system}>
                <AssetArt record={displayedDetail} size={105} />
                <div>
                  <small>
                    {displayedDetail.role || kindLabel(displayedDetail.kind)}
                  </small>
                  <b>{displayedDetail.model || displayedDetail.name}</b>
                  <small>{displayedDetail.status}</small>
                </div>
              </div>
              <Detail
                item={displayedDetail}
                data={data}
                by={by}
                onOpen={setDetail}
                create={create}
                saveMany={saveMany}
              />
              <React.Suspense
                fallback={
                  <div className="page-loading">Memuat alat lanjutan…</div>
                }
              >
                {displayedDetail.kind === "device" && (
                  <DeviceModelImport
                    key={displayedDetail.id}
                    item={displayedDetail}
                    save={save}
                  />
                )}{" "}
                {displayedDetail.kind === "wiring" && (
                  <WiringVisual
                    key={displayedDetail.id}
                    item={displayedDetail}
                    save={save}
                  />
                )}
              </React.Suspense>
            </SheetFrame>
          )}
        </SheetCloseContext.Provider>
      </MSheet>
      <MSheet
        open={!!deleteId}
        onClose={() => setDeleteId("")}
        ariaLabel="Konfirmasi hapus"
      >
        <SheetCloseContext.Provider value={() => setDeleteId("")}>
          <SheetFrame
            header={<SheetHeading title="Hapus data?" />}
            footer={
              <>
                <Button secondary onClick={() => setDeleteId("")}>
                  Batal
                </Button>
                <Button onClick={() => remove(deleteId)}>Hapus permanen</Button>
              </>
            }
          >
            <p>Data ini akan dihapus dari ruang kerja.</p>
          </SheetFrame>
        </SheetCloseContext.Provider>
      </MSheet>
    </>
  );
}
