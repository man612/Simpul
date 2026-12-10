import React from "react";
import * as I from "lucide-react";
import { FormField } from "../../form-controls";
import { AssetArt } from "../../asset-art";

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
export default function FormSection({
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
