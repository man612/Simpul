import React, { useState, useId, useMemo } from "react";
import {
  Check,
  Plus,
  Minus,
  Tag,
  Network,
  Hash,
  MapPin,
  Link2,
  Calendar,
  Type,
  ScanLine,
} from "lucide-react";
import AnimatedSelect from "../../AnimatedSelect";
import { DateField } from "../../components/DateField";
import { refOptions } from "../../form-logic";
import { AssetArt, systemAssets } from "../../asset-art";
import { selectionHaptic } from "../../native/haptics";
const normalize = (o) => (typeof o === "string" ? { value: o, label: o } : o);
const visuals = new Set(["system", "role", "formFactor"]);
const shortChoices = new Set([
  "technology",
  "ipMode",
  "poe",
  "mountType",
  "fiberMode",
  "targetType",
  "portRole",
  "readerProtocol",
  "connectorFamily",
]);
const textIcons = {
  ip: Network,
  mac: Network,
  subnet: Network,
  gateway: Network,
  dns: Network,
  serverHost: Link2,
  sip: Link2,
  address: MapPin,
  serial: ScanLine,
  imei: ScanLine,
  brand: Tag,
  model: Tag,
  extension: Hash,
  channel: Hash,
  zone: Hash,
  loop: Hash,
  number: Hash,
  name: Tag,
};
function ChoiceCards({ f, v, options, change, draft, graphic, id }) {
  function onKey(e, i) {
    if (
      ![
        "ArrowLeft",
        "ArrowRight",
        "ArrowUp",
        "ArrowDown",
        "Home",
        "End",
      ].includes(e.key)
    )
      return;
    e.preventDefault();
    const j =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? options.length - 1
          : (i +
              (["ArrowLeft", "ArrowUp"].includes(e.key) ? -1 : 1) +
              options.length) %
            options.length;
    const next = e.currentTarget.parentElement.children[j];
    next?.focus();
    if (options[j]) {
      selectionHaptic();
      change(f.key, options[j].value);
    }
  }
  return (
    <>
      <div id={id} className="field-title">
        {f.label}
      </div>
      <div
        role="radiogroup"
        aria-labelledby={id}
        className={"form-choice-grid " + (graphic ? "" : "compact")}
      >
        {options.map((o, i) => {
          const rec =
            f.key === "role"
              ? { kind: "device", system: draft.system, role: o.value }
              : f.key === "formFactor"
                ? {
                    kind: "device",
                    system: draft.system || "cctv",
                    role: "Kamera",
                    formFactor: o.value,
                  }
                : null;
          return (
            <button
              type="button"
              key={o.value}
              role="radio"
              aria-checked={v === o.value}
              tabIndex={
                v === o.value ||
                (!options.some((x) => x.value === v) && i === 0)
                  ? 0
                  : -1
              }
              data-system={f.key === "system" ? o.value : draft.system}
              className="form-choice"
              onKeyDown={(e) => onKey(e, i)}
              onClick={() => {
                if (v !== o.value) {
                  selectionHaptic();
                  change(f.key, o.value);
                }
              }}
            >
              {graphic && (
                <AssetArt
                  name={f.key === "system" ? systemAssets[o.value] : undefined}
                  record={rec}
                  size={36}
                />
              )}
              <span className="choice-label">{o.label}</span>
              <span className="choice-mark">
                {v === o.value && <Check size={12} />}
              </span>
            </button>
          );
        })}
      </div>
      {v !== "" && (
        <button
          type="button"
          className="form-choice-clear"
          onClick={() => change(f.key, "")}
        >
          Kosongkan pilihan
        </button>
      )}
    </>
  );
}
const unitFor = (key, label) => {
  const m = label.match(/\((m|mm|m²|W|V|A|VA|Wh|TB|Mbps|Rp|%|ohm)\)/i);
  return (
    m?.[1] ||
    {
      width: "m",
      height: "m",
      physicalSizeM: "m",
      estimate: "m",
      actual: "m",
      slack: "m",
      bitrate: "Mbps",
      voltage: "V",
      current: "A",
      watt: "W",
      watts: "W",
      capacityW: "W",
      capacityVA: "VA",
      hddCapacity: "TB",
      poeBudget: "W",
      reserve: "%",
      price: "Rp",
    }[key] ||
    ""
  );
};
export function FormField({ f, draft, data, change, error }) {
  const id = useId(),
    v = draft[f.key] ?? "",
    [custom, C] = useState(false);
  const isRef = f.type.startsWith("ref:"),
    isSelect = f.type === "select";
  const opts = useMemo(
    () =>
      isSelect
        ? (f.options || []).map(normalize)
        : isRef
          ? refOptions(draft, f, data)
          : [],
    [f.options, f.key, f.type, isRef, isSelect, draft, data],
  );
  const missing = v !== "" && !opts.some((x) => x.value === v),
    allowCustom =
      isSelect &&
      !["system", "role", "technology", "formFactor"].includes(f.key);
  const inline =
    isSelect &&
    (visuals.has(f.key) || (shortChoices.has(f.key) && opts.length <= 7)) &&
    !missing &&
    !custom;
  const useCustom = allowCustom && (custom || missing);
  const unit = unitFor(f.key, f.label),
    step =
      f.key === "physicalSizeM"
        ? 0.01
        : [
              "height",
              "width",
              "estimate",
              "actual",
              "slack",
              "voltage",
              "current",
              "bitrate",
            ].includes(f.key)
          ? 0.1
          : 1;
  const TextIcon = textIcons[f.key] || null;
  return (
    <div
      className={"form-field " + (error ? "invalid" : "")}
      data-field-error={error ? true : undefined}
    >
      {f.type === "date" ? (
        <DateField
          label={f.label}
          value={v}
          onChange={(x) => change(f.key, x)}
        />
      ) : isRef ? (
        <AnimatedSelect
          label={f.label}
          value={v}
          onChange={(x) => change(f.key, x)}
          options={[
            { value: "", label: "Belum diketahui / tidak dipilih" },
            ...opts,
            ...(missing
              ? [
                  {
                    value: v,
                    label: "Pilihan lama tidak sesuai",
                    disabled: true,
                  },
                ]
              : []),
          ]}
          description={
            opts.length
              ? ""
              : "Belum ada pilihan yang sesuai. Tambahkan data terkait terlebih dahulu, atau lanjutkan tanpa memilih."
          }
        />
      ) : inline ? (
        <ChoiceCards
          id={id}
          f={f}
          v={v}
          options={opts}
          change={change}
          draft={draft}
          graphic={visuals.has(f.key)}
        />
      ) : isSelect ? (
        <>
          <AnimatedSelect
            label={f.label}
            value={useCustom ? "__custom" : v}
            onChange={(x) => {
              if (x === "__custom") {
                C(true);
                if (!missing) change(f.key, "");
              } else {
                C(false);
                change(f.key, x);
              }
            }}
            options={[
              { value: "", label: "Belum diketahui" },
              ...opts,
              ...(allowCustom
                ? [{ value: "__custom", label: "Isi sendiri" }]
                : missing
                  ? [{ value: v, label: "Pilihan lama: " + v, disabled: true }]
                  : []),
            ]}
          />
          {useCustom && (
            <label className="fieldlabel">
              Isi {f.label.toLowerCase()}
              <div className="form-input-wrap">
                <input
                  className="field"
                  value={v}
                  onChange={(e) => change(f.key, e.target.value)}
                  placeholder="Masukkan detail sendiri"
                />
              </div>
            </label>
          )}
        </>
      ) : f.type === "number" ? (
        <div className="fieldlabel">
          <label htmlFor={id}>{f.label}</label>
          <div className="numberfield">
            <button
              type="button"
              aria-label={"Kurangi " + f.label}
              className="form-number-step"
              onClick={() =>
                change(
                  f.key,
                  String(
                    Math.max(
                      0,
                      Math.round(((Number(v) || 0) - step) * 100) / 100,
                    ),
                  ),
                )
              }
              disabled={v === "" || Number(v) <= 0}
            >
              <Minus size={17} />
            </button>
            <input
              id={id}
              className="field"
              type="text"
              inputMode="decimal"
              aria-invalid={!!error}
              value={v}
              onChange={(e) => {
                const x = e.target.value.replace(",", ".");
                if (/^[0-9]*\.?[0-9]*$/.test(x)) change(f.key, x);
              }}
              placeholder="—"
            />
            {unit && <span className="form-unit">{unit}</span>}
            <button
              type="button"
              aria-label={"Tambah " + f.label}
              className="form-number-step"
              onClick={() =>
                change(
                  f.key,
                  String(Math.round(((Number(v) || 0) + step) * 100) / 100),
                )
              }
            >
              <Plus size={17} />
            </button>
          </div>
        </div>
      ) : (
        <label className="fieldlabel" htmlFor={id}>
          {f.label}
          <div className="form-input-wrap">
            {TextIcon && <TextIcon size={17} />}
            <input
              id={id}
              className="field"
              type="text"
              aria-invalid={!!error}
              value={v}
              onChange={(e) => change(f.key, e.target.value)}
              placeholder={
                f.key === "ip"
                  ? "192.168.1.20"
                  : f.key === "mac"
                    ? "AA:BB:CC:DD:EE:FF"
                    : f.key === "serial"
                      ? "Nomor pada label perangkat"
                      : "Belum diisi"
              }
              autoComplete="off"
            />
          </div>
        </label>
      )}
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : f.help ? (
        <small className="field-help">{f.help}</small>
      ) : null}
    </div>
  );
}
