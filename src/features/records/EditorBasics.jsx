import React from "react";
import * as I from "lucide-react";
import { kindLabel, sysLabel } from "../../model";
import { statusOptions } from "../../form-logic";
import AnimatedSelect from "../../AnimatedSelect";
import { AssetArt } from "../../asset-art";

export default function EditorBasics({ draft, errors, change, projects, options }) {
  return <>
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
  </>;
}
