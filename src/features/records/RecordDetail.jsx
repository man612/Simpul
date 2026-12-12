import React, {
  useState,
  useEffect,
  useRef,
  useLayoutEffect,
  useMemo,
  useCallback,
  useContext,
} from "react";
import { motion, AnimatePresence } from "motion/react";
import * as I from "lucide-react";
import { Icon } from "../../components/RecordIcon";
import { Button } from "../../components/ActionButton";
import { kindLabel, sysLabel, kinds } from "../../model";
import { fieldGroups } from "../../form-logic";
import MListRow from "../../mobile/components/MListRow";
import { PhysicalTrace, PortBuilder } from "../../technical-controls";
import { AttachmentImageContext } from './AttachmentImage.jsx';
import { Wiring } from "../wiring/Wiring";
import { cableEstimateNotice, estimateContext } from "../../domain/cable-estimate.js";
export default function Detail({ item, data, by, onOpen, create, saveMany }) {
  const AttachmentImage = useContext(AttachmentImageContext);
  const [qr, setQr] = useState(""),
    [showQR, setShowQR] = useState(false);
  useEffect(() => {
    setShowQR(false);
    setQr("");
  }, [item.id]);
  useEffect(() => {
    if (!showQR) return;
    let active = true;
    import("qrcode")
      .then((m) => m.default.toDataURL("simpul:" + item.id, { width: 200 }))
      .then((x) => {
        if (active) setQr(x);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [item.id, showQR]);
  const linked = data.filter(
    (r) =>
      r.id !== item.id &&
      Object.entries(r).some(([k, v]) => k !== "id" && v === item.id),
  );
  return (
    <>
      <div className="detail-sections">
        <div className="detailtitle">
          <Icon kind={item.kind} system={item.system} />
          <h2>Informasi {kindLabel(item.kind).toLowerCase()}</h2>
        </div>
        {fieldGroups(item, data).map((g) => {
          const rows = g.fields.filter(
            (f) =>
              item[f.key] !== undefined &&
              item[f.key] !== null &&
              item[f.key] !== "",
          );
          return rows.length ? (
            <section className="detail-section" key={g.title}>
              <h3>{g.title}</h3>
              {rows.map((f) => (
                <div className="kv" key={f.key}>
                  <small>{f.label}</small>
                  <b>
                    {f.type.startsWith("ref:")
                      ? by(item[f.key])?.name || "Tidak ditemukan"
                      : f.key === "system"
                        ? sysLabel(item[f.key])
                        : f.options?.find(
                            (o) =>
                              typeof o === "object" && o.value === item[f.key],
                          )?.label || String(item[f.key])}
                  </b>
                </div>
              ))}
            </section>
          ) : null;
        })}
      </div>
      {item.kind === "cable" && <p className="muted" role="status">{cableEstimateNotice(item, ...estimateContext(item, by))}</p>}
      {item.inactiveSpecs && Object.keys(item.inactiveSpecs).length > 0 && (
        <div className="surface">
          <h2>Arsip spesifikasi sebelumnya</h2>
          <small>
            Informasi ini tidak lagi aktif pada pilihan perangkat saat ini.
          </small>
          {Object.entries(item.inactiveSpecs).map(([k, v]) => (
            <div className="kv" key={k}>
              <small>{k}</small>
              <b>{String(v)}</b>
            </div>
          ))}
        </div>
      )}
      {item.notes && <div className="surface pre">{item.notes}</div>}
      {item.checklist?.map((t, i) => (
        <p key={i}>
          {t.done ? "✓" : "○"} {t.text}
        </p>
      ))}
      {item.wires?.length > 0 && <Wiring value={item.wires} />}{" "}
      {item.attachments?.map((a, i) => (
        <div className="surface" key={i}>
          {a.type?.startsWith("image/") ? (
            <AttachmentImage url={a.url} name={a.name} />
          ) : null}
          <a download={a.name} href={a.url}>
            {a.name}
          </a>
        </div>
      ))}
      {linked.length > 0 && (
        <div className="surface">
          <h2>Data terkait</h2>
          {linked.map((r) => (
            <MListRow
              key={r.id}
              icon={kinds[r.kind]?.[1] || I.FileText}
              label={r.name}
              trailing={<I.ChevronRight size={17} />}
              onClick={() => onOpen(r.id)}
            />
          ))}
        </div>
      )}
      <PhysicalTrace item={item} data={data} onOpen={onOpen} />
      {item.kind === "device" && (
        <PortBuilder item={item} data={data} saveMany={saveMany} />
      )}
      {item.kind === "device" && (
        <div className="two">
          <Button
            secondary
            onClick={() =>
              create("test", { deviceId: item.id, projectId: item.projectId })
            }
          >
            Catat uji
          </Button>
          <Button
            secondary
            onClick={() =>
              create("service", {
                deviceId: item.id,
                projectId: item.projectId,
              })
            }
          >
            Catat servis
          </Button>
        </div>
      )}
      <div className="surface qr">
        <Button secondary onClick={() => setShowQR((v) => !v)}>
          <I.QrCode size={17} /> {showQR ? "Sembunyikan QR" : "Lihat QR label"}
        </Button>
        <AnimatePresence initial={false}>
          {showQR && (
            <motion.div
              className="qr-body"
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
            >
              {qr ? (
                <>
                  <img src={qr} alt="QR identifier" />
                  <small>{item.id}</small>
                  <a download={item.name + ".png"} href={qr}>
                    Unduh QR label
                  </a>
                </>
              ) : (
                <small>Menyiapkan QR…</small>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
