import React, { useState } from "react";
import { motion } from "motion/react";
import { AnimatedText, ease } from "../motion-system";
import { ChevronLeft, ChevronRight, Calendar } from "lucide-react";
import MSheet from "../mobile/components/MSheet";
import { SheetFrame, SheetHeading } from "../SheetFrame";
const btn = (text, fn, disabled = false) => (
  <button
    type="button"
    className="action secondary"
    onClick={fn}
    disabled={disabled}
  >
    {text}
  </button>
);
export function DateField({ label, value, onChange }) {
  const [open, setOpen] = useState(false),
    [month, setMonth] = useState(() => {
      const d = value ? new Date(value + "T12:00:00") : new Date();
      return isNaN(d) ? new Date() : d;
    });
  const y = month.getFullYear(),
    m = month.getMonth(),
    start = new Date(y, m, 1).getDay(),
    days = new Date(y, m + 1, 0).getDate();
  const iso = (d) =>
    [y, String(m + 1).padStart(2, "0"), String(d).padStart(2, "0")].join("-");
  return (
    <div className="fieldlabel">
      {label}
      <button
        type="button"
        className="animated-select-trigger"
        onClick={() => setOpen(true)}
      >
        <AnimatedText value={value || "Pilih tanggal"} />
        <Calendar size={18} />
      </button>
      <MSheet
        open={open}
        onClose={() => setOpen(false)}
        ariaLabel={label}
        className="ds-framed"
      >
        <SheetFrame
          header={<SheetHeading title={label} />}
          footer={btn("Kosongkan tanggal", () => {
            onChange("");
            setOpen(false);
          })}
        >
          <div className="calendarhead">
            <button
              onClick={() => setMonth(new Date(y, m - 1, 1))}
              aria-label="Bulan sebelumnya"
            >
              <ChevronLeft />
            </button>
            <b>
              <AnimatedText
                value={month.toLocaleDateString("id-ID", {
                  month: "long",
                  year: "numeric",
                })}
              />
            </b>
            <button
              onClick={() => setMonth(new Date(y, m + 1, 1))}
              aria-label="Bulan berikutnya"
            >
              <ChevronRight />
            </button>
          </div>
          <motion.div
            key={y + "-" + m}
            className="calendargrid"
            initial={{ opacity: 0, x: 5 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.18, ease }}
          >
            {["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"].map((x) => (
              <small key={x}>{x}</small>
            ))}
            {Array.from({ length: start }, (_, i) => (
              <span key={"blank" + i} />
            ))}
            {Array.from({ length: days }, (_, i) => (
              <button
                className={value === iso(i + 1) ? "selected" : ""}
                key={i}
                onClick={() => {
                  onChange(iso(i + 1));
                  setOpen(false);
                }}
              >
                {i + 1}
              </button>
            ))}
          </motion.div>
        </SheetFrame>
      </MSheet>
    </div>
  );
}
