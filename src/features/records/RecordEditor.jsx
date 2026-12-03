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
import { Button } from "../../components/ActionButton";
import { kindLabel, uid } from "../../model";
import {
  fieldGroups,
  changeField,
  validate,
  warnings,
  statusOptions,
} from "../../form-logic";
import { FormField } from "../../form-controls";
import { TemplateBuilder } from "../../technical-controls";
import { Wiring } from "../wiring/Wiring";
import MSheet from "../../mobile/components/MSheet";
import { SheetFrame, SheetHeading, SheetCloseContext } from "../../SheetFrame";
import AnimatedSelect from "../../AnimatedSelect";
import { selectionHaptic } from "../../native/haptics";
import { ease } from "../../motion-system";
import { AssetArt } from "../../asset-art";
import { sysLabel } from "../../model";
const groupAsset = (g, r) =>
  g.title === "Jenis perangkat"
    ? null
    : g.title.includes("Posisi") || g.title.includes("denah")
      ? "room"
      : g.title.includes("Sumber daya")
        ? "power"
        : g.title.includes("Sambungan")
          ? "port"
          : g.title.includes("Panjang")
            ? "spool"
            : g.title.includes("Identitas")
              ? "note"
              : g.title.includes("Spesifikasi")
                ? null
                : "folder";
function FormSection({
  group,
  draft,
  data,
  change,
  errors,
  expanded,
  onToggle,
  index,
}) {
  const count = group.fields.filter(
    (f) =>
      draft[f.key] !== undefined &&
      draft[f.key] !== null &&
      draft[f.key] !== "",
  ).length;
  const hasError = group.fields.some((f) => errors[f.key]);
  const id = "editor-section-" + index;
  return (
    <section className="form-group">
      <button
        type="button"
        className="form-section-toggle"
        data-error={hasError}
        aria-expanded={expanded}
        aria-controls={id}
        onClick={onToggle}
      >
        <AssetArt
          name={groupAsset(group, draft) || undefined}
          record={draft}
          size={42}
        />
        <span>
          <b>{group.title}</b>
          <small>
            {count}/{group.fields.length} terisi
            {hasError ? " · Periksa isian" : ""}
          </small>
        </span>
        <I.ChevronDown size={19} />
      </button>
      {expanded && (
        <div className="form-section-body" id={id}>
          {group.fields.map((f) => (
            <FormField
              key={f.key}
              f={f}
              draft={draft}
              data={data}
              change={change}
              error={errors[f.key]}
            />
          ))}
        </div>
      )}
    </section>
  );
}
function sameRecord(a, b) {
  if (a === b) return true;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (a[k] === b[k]) continue;
    if (
      a[k] &&
      b[k] &&
      typeof a[k] === "object" &&
      typeof b[k] === "object" &&
      JSON.stringify(a[k]) === JSON.stringify(b[k])
    )
      continue;
    return false;
  }
  return true;
}
export default function Editor({ open, value, data, close, save, saving }) {
  const [draft, set] = useState(value),
    [ask, setAsk] = useState(false),
    [err, setErr] = useState(""),
    [attempted, setAttempted] = useState(false),
    [expanded, X] = useState({});
  useLayoutEffect(() => {
    if (open) {
      set(value);
      setAsk(false);
      setErr("");
      setAttempted(false);
      X({});
    }
  }, [open, value]);
  const groups = useMemo(() => fieldGroups(draft, data), [draft, data]);
  const dirty = useMemo(() => !sameRecord(value, draft), [value, draft]);
  const errors = useMemo(
    () => (attempted ? validate(draft, data) : {}),
    [attempted, draft, data],
  );
  const change = useCallback(
    (k, v) => set((d) => changeField(d, k, v, data)),
    [data],
  );
  const projects = useMemo(
    () => [
      { value: "", label: "Tanpa proyek" },
      ...data
        .filter((r) => r.kind === "project")
        .map((r) => ({ value: r.id, label: r.name })),
    ],
    [data],
  );
  const existing = useMemo(
    () => data.some((r) => r.id === draft.id),
    [data, draft.id],
  );
  const notices = useMemo(() => warnings(draft, data), [draft, data]);
  const options = (a) => a.map((x) => ({ value: x, label: x }));
  const isExpanded = (g, i) => expanded[g.title] ?? i === 0;
  const all = groups.every(isExpanded);
  const request = () => {
    if (!saving) {
      if (dirty) setAsk(true);
      else close();
    }
  };
  async function submit() {
    const next = validate(draft, data);
    setAttempted(true);
    setErr("");
    if (Object.keys(next).length) {
      setErr(Object.values(next)[0]);
      X((prev) => ({
        ...prev,
        ...Object.fromEntries(
          groups
            .filter((g) => g.fields.some((f) => next[f.key]))
            .map((g) => [g.title, true]),
        ),
      }));
      requestAnimationFrame(() =>
        requestAnimationFrame(() =>
          document
            .querySelector(
              '[data-m-sheet="open"].editor-sheet [data-field-error]',
            )
            ?.scrollIntoView({ block: "center", behavior: "smooth" }),
        ),
      );
      return;
    }
    try {
      await save(draft);
    } catch {
      setErr("Gagal menyimpan ke perangkat. Coba lagi; isian masih tersedia.");
    }
  }
  async function attach(e) {
    try {
      const files = [...e.target.files];
      e.target.value = "";
      if (files.some((f) => f.size > 2 * 1024 * 1024)) {
        setErr("Batas 2 MB per lampiran untuk versi lokal.");
        return;
      }
      const next = await Promise.all(
        files.map(
          (f) =>
            new Promise((res, rej) => {
              const reader = new FileReader();
              reader.onload = () =>
                res({ name: f.name, type: f.type, url: reader.result });
              reader.onerror = rej;
              reader.readAsDataURL(f);
            }),
        ),
      );
      set((d) => ({ ...d, attachments: [...(d.attachments || []), ...next] }));
      setErr("");
    } catch {
      setErr("Lampiran tidak dapat dibaca. Coba pilih ulang.");
    }
  }
  return (
    <>
      <MSheet
        open={open}
        onClose={request}
        ariaLabel="Sunting data"
        className="ds-framed editor-sheet"
        form
      >
        <SheetCloseContext.Provider value={request}>
          <SheetFrame
            header={
              <SheetHeading
                title={
                  value.name
                    ? "Sunting " + kindLabel(value.kind)
                    : "Tambah " + kindLabel(value.kind)
                }
                subtitle="Isi yang diketahui, lengkapi detail kapan saja"
              />
            }
            footer={
              <>
                <Button
                  disabled={saving || (!dirty && existing)}
                  onClick={submit}
                >
                  {saving ? "Menyimpan…" : "Simpan data"}
                </Button>
                <small className="editor-footer-info">
                  {dirty
                    ? "Ada perubahan belum disimpan"
                    : "Nama / kode wajib diisi"}
                </small>
              </>
            }
          >
            <div className="editor-hero" data-system={draft.system}>
              <AssetArt record={draft} size={74} />
              <div>
                <small className="editor-kicker">
                  {kindLabel(draft.kind).toUpperCase()}
                </small>
                <b>{draft.role || draft.name || "Catatan baru"}</b>
                <small>
                  {draft.system
                    ? sysLabel(draft.system)
                    : "Identitas dan spesifikasi"}
                </small>
              </div>
            </div>
            <div className="editor-basics">
              <label className="fieldlabel">
                Nama / kode (wajib)
                <div className="form-input-wrap">
                  <I.Tag size={18} />
                  <input
                    aria-invalid={!!errors.name}
                    data-field-error={errors.name ? true : undefined}
                    className="field"
                    value={draft.name || ""}
                    onChange={(e) => change("name", e.target.value)}
                    placeholder="Contoh: CCTV-01, Gedung A"
                  />
                </div>
                {errors.name && (
                  <small className="field-error">{errors.name}</small>
                )}
              </label>
              {!["project", "location"].includes(draft.kind) && (
                <AnimatedSelect
                  label="Proyek"
                  value={draft.projectId || ""}
                  onChange={(x) => change("projectId", x)}
                  options={projects}
                />
              )}
              <AnimatedSelect
                label="Status"
                value={draft.status || "Rencana"}
                onChange={(x) => change("status", x)}
                options={options([
                  ...new Set([
                    ...statusOptions(draft.kind),
                    draft.status || "Rencana",
                  ]),
                ])}
              />
            </div>
            <div className="form-section-toolbar">
              <small>Detail teknis · {groups.length} bagian</small>
              <button
                type="button"
                onClick={() =>
                  X(Object.fromEntries(groups.map((g) => [g.title, !all])))
                }
              >
                {all ? "Tutup semua" : "Buka semua"}
              </button>
            </div>
            {groups.map((g, i) => (
              <FormSection
                key={g.title}
                group={g}
                draft={draft}
                data={data}
                change={change}
                errors={errors}
                index={i}
                expanded={isExpanded(g, i)}
                onToggle={() =>
                  X((prev) => ({ ...prev, [g.title]: !isExpanded(g, i) }))
                }
              />
            ))}
            {notices.map((w) => (
              <div className="form-hint" key={w}>
                <I.Info size={16} />
                <span>{w}</span>
              </div>
            ))}
            {draft.kind === "template" && (
              <TemplateBuilder
                value={draft.fieldDefs || []}
                onChange={(x) => change("fieldDefs", x)}
              />
            )}
            {draft.kind === "wiring" && (
              <Wiring
                value={draft.wires || []}
                onChange={(x) => change("wires", x)}
                system={draft.system}
                connectorFamily={draft.connectorFamily}
              />
            )}
            <label className="fieldlabel editor-notes">
              Catatan / instruksi
              <textarea
                className="field"
                rows={4}
                value={draft.notes || ""}
                onChange={(e) => change("notes", e.target.value)}
                placeholder="Catat detail pekerjaan…"
              />
            </label>
            {(draft.kind === "note" || draft.kind === "task") && (
              <div className="surface">
                <h2>Checklist</h2>
                <AnimatePresence initial={false} mode="popLayout">
                  {(draft.checklist || []).map((t, i) => (
                    <motion.div
                      key={t.id || i}
                      className="checkrow"
                      initial={{ opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -5 }}
                      transition={{ duration: 0.18, ease }}
                    >
                      <button
                        type="button"
                        className={"motion-check " + (t.done ? "checked" : "")}
                        role="checkbox"
                        aria-checked={t.done}
                        aria-label={"Checklist " + (t.text || i + 1)}
                        onClick={() => {
                          selectionHaptic();
                          change(
                            "checklist",
                            draft.checklist.map((x, j) =>
                              j === i ? { ...x, done: !x.done } : x,
                            ),
                          );
                        }}
                      >
                        <AnimatePresence initial={false}>
                          {t.done && (
                            <motion.span
                              key="check"
                              initial={{ scale: 0.5, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              exit={{ scale: 0.5, opacity: 0 }}
                              transition={{ duration: 0.16 }}
                            >
                              <I.Check size={15} />
                            </motion.span>
                          )}
                        </AnimatePresence>
                      </button>
                      <input
                        className="field"
                        value={t.text}
                        onChange={(e) =>
                          change(
                            "checklist",
                            draft.checklist.map((x, j) =>
                              j === i ? { ...x, text: e.target.value } : x,
                            ),
                          )
                        }
                      />
                      <button
                        onClick={() =>
                          change(
                            "checklist",
                            draft.checklist.filter((_, j) => j !== i),
                          )
                        }
                      >
                        <I.X size={16} />
                      </button>
                    </motion.div>
                  ))}
                </AnimatePresence>
                <Button
                  secondary
                  onClick={() =>
                    change("checklist", [
                      ...(draft.checklist || []),
                      { id: uid(), text: "", done: false },
                    ])
                  }
                >
                  Tambah item
                </Button>
              </div>
            )}
            <label className="action secondary">
              <I.Paperclip size={18} /> Tambah lampiran
              <input
                hidden
                type="file"
                multiple
                accept="image/*,application/pdf,text/plain"
                onChange={attach}
              />
            </label>
            <AnimatePresence initial={false}>
              {(draft.attachments || []).map((a, i) => (
                <motion.div
                  className="record"
                  key={i}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: -5 }}
                  transition={{ duration: 0.18, ease }}
                >
                  <span className="grow">{a.name}</span>
                  <button
                    onClick={() =>
                      change(
                        "attachments",
                        draft.attachments.filter((_, j) => i !== j),
                      )
                    }
                  >
                    <I.X size={18} />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
            {err && (
              <p className="form-error" role="alert">
                {err}
              </p>
            )}
          </SheetFrame>
        </SheetCloseContext.Provider>
      </MSheet>
      <MSheet
        open={open && ask}
        onClose={() => setAsk(false)}
        ariaLabel="Buang perubahan"
      >
        <SheetCloseContext.Provider value={() => setAsk(false)}>
          <SheetFrame
            header={<SheetHeading title="Buang perubahan?" />}
            footer={
              <>
                <Button secondary onClick={() => setAsk(false)}>
                  Lanjut sunting
                </Button>
                <Button
                  danger
                  onClick={() => {
                    setAsk(false);
                    close();
                  }}
                >
                  Buang
                </Button>
              </>
            }
          >
            <p>Perubahan belum disimpan.</p>
          </SheetFrame>
        </SheetCloseContext.Provider>
      </MSheet>
    </>
  );
}
