import React, { useState } from "react";
import { assetKey, catalog } from "./equipment-catalog";
import { Box } from "lucide-react";
const known = new Set(catalog);
function AssetImage({ asset, size }) {
  const [loaded, L] = useState(false),
    [fallback, F] = useState(false),
    [failed, E] = useState(false);
  const key = fallback ? "other" : asset;
  return (
    <>
      <Box
        size={Math.min(size * 0.45, 24)}
        className={
          "asset-fallback " + (!loaded ? "asset-fallback-visible" : "")
        }
        aria-hidden="true"
      />
      {!failed && (
        <img
          key={key}
          src={"/equipment/" + key + ".webp"}
          alt=""
          draggable="false"
          loading="eager"
          decoding="async"
          data-loaded={loaded ? "yes" : "no"}
          onLoad={() => L(true)}
          onError={() => {
            L(false);
            if (fallback || asset === "other") E(true);
            else F(true);
          }}
        />
      )}
    </>
  );
}
export const AssetArt = React.memo(function AssetArt({
  record,
  name,
  size = 58,
  className = "",
}) {
  const candidate = name || assetKey(record),
    k = known.has(candidate) ? candidate : "other";
  return (
    <span
      className={"asset-art " + className}
      data-system={record?.system}
      data-asset={k}
      style={{ width: size, height: size }}
    >
      <AssetImage key={k} asset={k} size={size} />
    </span>
  );
});
export const toolInfo = [
  ["kabel", "Kebutuhan kabel", "spool", "Jumlah tarikan, cadangan dan box"],
  ["cctv", "Penyimpanan CCTV", "hdd", "Kapasitas rekaman dan bandwidth"],
  ["poe", "Daya PoE", "switch", "Budget daya seluruh perangkat"],
  ["ohm", "Hukum Ohm", "meter", "Tegangan, arus dan resistansi"],
  ["ups", "Durasi UPS", "battery", "Perkiraan waktu cadangan daya"],
  ["drop", "Penurunan tegangan", "cable", "Rugi tegangan pada jalur"],
  ["subnet", "Subnet IPv4", "router", "Rentang alamat dan subnet mask"],
  ["rj45", "Urutan kabel RJ45", "rj45", "Susunan pin T568A dan T568B"],
];
export const systemAssets = {
  cctv: "bullet",
  lan: "switch",
  pabx: "phone",
  nurse: "nurse",
  fire: "firepanel",
  access: "reader",
  audio: "speaker",
  gps: "gps",
  computer: "pc",
  other: "sensor",
};
