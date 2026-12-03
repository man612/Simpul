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
import { FormField } from "../../form-controls";
import { fmt, money, num } from "../../model";
import { ToolGallery, ToolHeader } from "../../polished-ui";
import { AnimatedText, ease } from "../../motion-system";
import AnimatedHeight from "../../AnimatedHeight";
import { Wiring, standard } from "../wiring/Wiring";
import { Button } from "../../components/ActionButton";
export default function Tools({ tool, setTool, onSave }) {
  const [gallery, setGallery] = useState(true);
  const [v, setV] = useState({
    count: "16",
    length: "32",
    slack: "2",
    reserve: "10",
    roll: "305",
    price: "1650000",
    bitrate: "4",
    days: "30",
    hours: "24",
    voltage: "12",
    current: "1",
    resistance: "12",
    watts: "10",
    capacity: "120",
    ip: "192.168.1.0",
    prefix: "24",
  });
  const field = (k, l) => (
    <FormField
      f={{ key: k, label: l, type: k === "ip" ? "text" : "number" }}
      draft={v}
      data={[]}
      change={(key, val) => setV((old) => ({ ...old, [key]: val }))}
    />
  );
  let result = "",
    input = null;
  const n = (k) => num(v[k]);
  if (tool === "kabel") {
    const total =
        n("count") * (n("length") + n("slack")) * (1 + n("reserve") / 100),
      boxes = n("roll") ? Math.ceil(total / n("roll")) : 0;
    result =
      fmt(total) + " m · " + boxes + " box · " + money(boxes * n("price"));
    input = (
      <>
        {field("count", "Jumlah titik")}
        {field("length", "Rata-rata panjang (m)")}
        {field("slack", "Cadangan ujung (m)")}
        {field("reserve", "Cadangan (%)")}
        {field("roll", "Panjang box (m)")}
        {field("price", "Harga box (Rp)")}
      </>
    );
  }
  if (tool === "cctv") {
    result =
      fmt((n("count") * n("bitrate") * 3600 * n("hours") * n("days")) / 8e6) +
      " TB · " +
      fmt(n("count") * n("bitrate")) +
      " Mbps";
    input = (
      <>
        {field("count", "Kamera")}
        {field("bitrate", "Bitrate per kamera (Mbps)")}
        {field("days", "Hari")}
        {field("hours", "Jam/hari")}
      </>
    );
  }
  if (tool === "poe") {
    result = fmt(n("count") * n("watts") * (1 + n("reserve") / 100)) + " W";
    input = (
      <>
        {field("count", "Perangkat")}
        {field("watts", "Daya per perangkat (W)")}
        {field("reserve", "Cadangan (%)")}
      </>
    );
  }
  if (tool === "ohm") {
    result =
      fmt(n("voltage") * n("current")) +
      " W · " +
      (n("current") ? fmt(n("voltage") / n("current")) : "—") +
      " Ω";
    input = (
      <>
        {field("voltage", "Tegangan V")}
        {field("current", "Arus A")}
      </>
    );
  }
  if (tool === "ups") {
    result = n("watts")
      ? fmt((n("capacity") * 0.8) / n("watts")) + " jam (asumsi 80%)"
      : "—";
    input = (
      <>
        {field("capacity", "Kapasitas Wh")}
        {field("watts", "Beban W")}
      </>
    );
  }
  if (tool === "drop") {
    result =
      fmt(n("current") * n("resistance")) +
      " V · " +
      (n("voltage")
        ? fmt(((n("current") * n("resistance")) / n("voltage")) * 100)
        : "—") +
      "%";
    input = (
      <>
        {field("voltage", "Tegangan sumber V")}
        {field("current", "Arus A")}
        {field("resistance", "Resistansi loop Ω")}
      </>
    );
  }
  if (tool === "subnet") {
    const a = v.ip.split(".").map(Number),
      p = Number(v.prefix);
    if (
      a.length === 4 &&
      a.every((x) => Number.isInteger(x) && x >= 0 && x <= 255) &&
      Number.isInteger(p) &&
      p >= 0 &&
      p <= 32
    ) {
      const ip = a.reduce((x, y) => ((x << 8) | y) >>> 0, 0),
        mask = p === 0 ? 0 : (0xffffffff << (32 - p)) >>> 0,
        net = (ip & mask) >>> 0,
        bcast = (net | ~mask) >>> 0,
        show = (x) => [24, 16, 8, 0].map((s) => (x >>> s) & 255).join(".");
      result =
        show(net) +
        " /" +
        p +
        " · Mask " +
        show(mask) +
        " · Akhir " +
        show(bcast) +
        " · " +
        fmt(2 ** (32 - p)) +
        " alamat";
    } else result = "IP/prefix tidak valid";
    input = (
      <>
        {field("ip", "IPv4")}
        {field("prefix", "Prefix (0–32)")}
      </>
    );
  }
  return (
    <>
      {gallery ? (
        <ToolGallery
          tool={tool}
          onChange={(k) => {
            setTool(k);
            setGallery(false);
            window.scrollTo({ top: 0, behavior: "instant" });
          }}
        />
      ) : (
        <button className="action secondary" onClick={() => setGallery(true)}>
          <I.ArrowLeft size={16} /> Pilih alat lain
        </button>
      )}
      {!gallery && (
        <div>
          <AnimatedHeight className="tool-height">
            <AnimatePresence initial={false} mode="wait">
              <motion.div
                className="tool-content"
                key={tool}
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                transition={{ duration: 0.14, ease }}
              >
                {tool === "rj45" ? (
                  <>
                    <Wiring title="T568A · RJ45" value={standard("A")} />
                    <Wiring title="T568B · RJ45" value={standard("B")} />
                  </>
                ) : (
                  <div className="surface calc" id="tool-instrument">
                    <ToolHeader tool={tool} />
                    <div className="two">{input}</div>
                    <div className="inner calc-result">
                      <small>Estimasi hasil</small>
                      <strong>
                        <AnimatedText value={result} />
                      </strong>
                    </div>
                    <Button onClick={() => onSave(tool + ": " + result)}>
                      Simpan sebagai catatan
                    </Button>
                    <small>
                      Estimasi teoritis, bukan hasil pengukuran lapangan atau
                      sertifikasi keselamatan.
                    </small>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </AnimatedHeight>
        </div>
      )}
    </>
  );
}
