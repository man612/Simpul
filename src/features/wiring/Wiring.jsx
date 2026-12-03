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
import MSegmented from "../../mobile/components/MSegmented";
import WireColor from "../../WireColor";
import { Button } from "../../components/ActionButton";
import { ease } from "../../motion-system";
const colors = [
  "#f48b30",
  "#329e65",
  "#3978cb",
  "#86563e",
  "#d6273b",
  "#111111",
  "#fafafa",
  "#e8a13a",
];
export const standard = (t) => {
  const a = t === "A" ? [1, 1, 0, 2, 2, 0, 3, 3] : [0, 0, 1, 2, 2, 1, 3, 3];
  return a.map((c, i) => ({
    color: colors[c],
    stripe: [0, 2, 4, 6].includes(i),
    a: String(i + 1),
    b: String(i + 1),
    signal: "",
  }));
};
export function Wiring({
  value,
  onChange,
  system,
  connectorFamily,
  title = "Wiring / terminal",
}) {
  const editable = !!onChange;
  return (
    <div className="surface">
      <h2>{title}</h2>
      {editable &&
        (connectorFamily === "RJ45" ||
          (!connectorFamily &&
            (!system || system === "lan" || system === "cctv"))) && (
          <MSegmented
            options={[
              { value: "A", label: "T568A" },
              { value: "B", label: "T568B" },
              { value: "custom", label: "Custom" },
            ]}
            value={
              ["A", "B"].find(
                (t) => JSON.stringify(standard(t)) === JSON.stringify(value),
              ) || "custom"
            }
            onChange={(t) => {
              if (t !== "custom") onChange(standard(t));
              else if (value.length === 0)
                onChange([{ color: "#d6273b", a: "", b: "", signal: "" }]);
            }}
          />
        )}
      <div className="wirehead">
        <small>Ujung A</small>
        <small>Ujung B</small>
      </div>
      <AnimatePresence initial={false}>
        {value.map((w, i) => (
          <motion.div
            className="wire"
            layout="position"
            key={i}
            initial={{ opacity: 0, x: -5 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 5 }}
            transition={{ duration: 0.18, ease }}
          >
            {editable ? (
              <input
                value={w.a}
                onChange={(e) =>
                  onChange(
                    value.map((x, j) =>
                      j === i ? { ...x, a: e.target.value } : x,
                    ),
                  )
                }
              />
            ) : (
              <b>{w.a}</b>
            )}
            <span className="wire-track">
              <AnimatePresence initial={false}>
                <motion.i
                  key={w.color + String(w.stripe)}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18, ease }}
                  style={{
                    background: w.stripe
                      ? "repeating-linear-gradient(45deg,#fff 0 6px," +
                        w.color +
                        " 6px 12px)"
                      : w.color,
                  }}
                />
              </AnimatePresence>
            </span>
            {editable ? (
              <>
                <WireColor
                  value={w.color}
                  index={i}
                  onChange={(color) =>
                    onChange(
                      value.map((x, j) => (j === i ? { ...x, color } : x)),
                    )
                  }
                />
                <button
                  aria-label="Garis putih / strip"
                  className={"wirestripe " + (w.stripe ? "chosen" : "")}
                  onClick={() =>
                    onChange(
                      value.map((x, j) =>
                        j === i ? { ...x, stripe: !x.stripe } : x,
                      ),
                    )
                  }
                >
                  ±
                </button>
                <input
                  value={w.b}
                  onChange={(e) =>
                    onChange(
                      value.map((x, j) =>
                        j === i ? { ...x, b: e.target.value } : x,
                      ),
                    )
                  }
                />
                <button
                  onClick={() => onChange(value.filter((_, j) => j !== i))}
                >
                  <I.X size={14} />
                </button>
              </>
            ) : (
              <b>{w.b}</b>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
      {editable && value.length > 0 && (
        <div className="wire-signals">
          <h3>Fungsi konduktor (opsional)</h3>
          {value.map((w, i) => (
            <label key={i} className="fieldlabel">
              {w.a || i + 1} → {w.b || "?"}
              <input
                className="field"
                placeholder="Contoh: COM, data, sinyal dari manual"
                value={w.signal || ""}
                onChange={(e) =>
                  onChange(
                    value.map((x, j) =>
                      j === i ? { ...x, signal: e.target.value } : x,
                    ),
                  )
                }
              />
            </label>
          ))}
        </div>
      )}
      {editable && (
        <Button
          secondary
          onClick={() =>
            onChange([...value, { color: "#d6273b", a: "", b: "", signal: "" }])
          }
        >
          Tambah konduktor
        </Button>
      )}
      <small>
        Warna kabel custom bukan jaminan fungsi terminal. Verifikasi manual
        model.
      </small>
    </div>
  );
}
