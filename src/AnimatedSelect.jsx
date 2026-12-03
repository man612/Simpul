import React, {
  useId,
  useState,
  useRef,
  useMemo,
  useDeferredValue,
} from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import MSheet from "./mobile/components/MSheet";
import { SheetFrame, SheetHeading } from "./SheetFrame";
import { selectionHaptic } from "./native/haptics";
function SelectPanel({ label, options, value, onChoose }) {
  const [query, Q] = useState(""),
    [limit, L] = useState(48),
    refs = useRef([]),
    deferred = useDeferredValue(query);
  const visible = useMemo(() => {
    const q = deferred.trim().toLowerCase();
    return q
      ? options.filter((o) =>
          [o.label, o.description]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(q),
        )
      : options;
  }, [options, deferred]);
  const shown = visible.slice(0, limit);
  function navigate(e, i) {
    const key = e.key;
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(key)) return;
    e.preventDefault();
    let j =
      key === "Home"
        ? 0
        : key === "End"
          ? shown.length - 1
          : i + (key === "ArrowDown" ? 1 : -1);
    const step = key === "ArrowUp" || key === "End" ? -1 : 1;
    while (j >= 0 && j < shown.length && shown[j].disabled) j += step;
    refs.current[j]?.focus();
  }
  return (
    <SheetFrame
      header={
        <>
          <SheetHeading title={label || "Pilih opsi"} />
          {options.length > 8 && (
            <div className="search select-search">
              <Search size={17} />
              <input
                type="text"
                aria-label="Cari pilihan"
                placeholder="Cari pilihan…"
                value={query}
                onChange={(e) => {
                  Q(e.target.value);
                  L(48);
                }}
              />
              {query && (
                <button
                  type="button"
                  aria-label="Hapus pencarian"
                  onClick={() => {
                    Q("");
                    L(48);
                  }}
                >
                  <X size={16} />
                </button>
              )}
            </div>
          )}
        </>
      }
    >
      <div
        role="listbox"
        aria-label={label || "Pilihan"}
        className="ds-options"
        aria-busy={query !== deferred}
      >
        {shown.map((o, i) => (
          <button
            ref={(el) => (refs.current[i] = el)}
            type="button"
            role="option"
            aria-selected={o.value === value}
            disabled={o.disabled}
            key={o.value}
            className={
              "animated-select-option asset-select-option " +
              (o.value === value ? "selected" : "")
            }
            onKeyDown={(e) => navigate(e, i)}
            onClick={() => onChoose(o)}
          >
            <span>
              <b>{o.label}</b>
              {o.description && <small>{o.description}</small>}
            </span>
            {o.value === value && <Check size={18} />}
          </button>
        ))}
      </div>
      {visible.length > limit && (
        <button
          type="button"
          className="action secondary"
          onClick={() => L((n) => n + 48)}
        >
          Tampilkan {Math.min(48, visible.length - limit)} pilihan lagi
        </button>
      )}
      {!visible.length && (
        <div className="empty">
          <Search size={24} />
          <b>Tidak ada pilihan</b>
          <small>Coba kata pencarian lain.</small>
        </div>
      )}
    </SheetFrame>
  );
}
export default function AnimatedSelect({
  label,
  value,
  onChange,
  options,
  description,
  disabled = false,
}) {
  const id = useId(),
    [open, O] = useState(false),
    [session, S] = useState(0),
    current = options.find((o) => o.value === value);
  function choose(o) {
    if (o.disabled) return;
    if (o.value !== value) selectionHaptic();
    onChange(o.value);
    O(false);
  }
  return (
    <div className="animated-select">
      {label && (
        <label className="animated-select-label" id={id + "-label"}>
          {label}
        </label>
      )}
      <button
        type="button"
        data-motion="press"
        className="animated-select-trigger"
        disabled={disabled}
        aria-labelledby={label ? id + "-label" : undefined}
        aria-label={!label ? "Pilih opsi" : undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          S((n) => n + 1);
          O(true);
        }}
      >
        <span className="animated-select-value">
          <b>{current?.label ?? (value || "Pilih")}</b>
          {current?.description && <small>{current.description}</small>}
        </span>
        <ChevronDown size={18} />
      </button>
      {description && <p className="animated-select-help">{description}</p>}
      <MSheet
        open={open}
        onClose={() => O(false)}
        variant="card"
        ariaLabel={label || "Pilih opsi"}
        className="ds-framed"
      >
        <SelectPanel
          key={session}
          label={label}
          options={options}
          value={value}
          onChoose={choose}
        />
      </MSheet>
    </div>
  );
}
