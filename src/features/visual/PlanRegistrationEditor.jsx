import React, { useState } from 'react';
import { floorFrame, planCoordinate } from '../../domain/floor-frame.js';
import { createPlanRegistration } from '../../domain/plan-registration.js';
import { boundedRegisteredImage, registrationPairs } from '../../domain/plan-registration-view.js';
import { usePlanImage } from './usePlanImage.js';
import { planPoint } from './plan-pointer.js';
import { RegisteredPlanImage } from './RegisteredPlanImage.jsx';

const labels = ['A', 'B', 'C'];
const fields = ['Gambar X', 'Gambar Y', 'Lantai X', 'Lantai Y'];
const empty = () => Array.from({ length: 3 }, () => ['', '', '', '']);

export default function PlanRegistrationEditor({ floor, points, save, onDone }) {
  const [base] = useState(floor);
  const [values, setValues] = useState(empty);
  const [active, setActive] = useState(0);
  const [tolerance, setTolerance] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { status, image } = usePlanImage(base.background, true);
  const frame = floorFrame(base);
  const pairs = registrationPairs(values);
  const evidence =
    image && pairs && tolerance.trim() !== ''
      ? createPlanRegistration(base, image, pairs, Number(tolerance))
      : null;
  const candidate = evidence ? { ...base, planRegistration: evidence } : null;
  const geometry = candidate ? boundedRegisteredImage(candidate, image) : null;
  const imageFrame = image
    ? { w: image.width, h: image.height, sx: image.width / 100, sy: image.height / 100 }
    : null;

  function setPair(offset, position) {
    if (!position || busy) return;
    setValues((previous) =>
      previous.map((row, i) =>
        i === active
          ? row.map((v, j) =>
              j === offset || j === offset + 1
                ? String(Math.round(position[j - offset] * 1000) / 1000)
                : v,
            )
          : row,
      ),
    );
  }

  function marks(offset, area) {
    return values.map((row, i) => {
      const x = Number(row[offset]);
      const y = Number(row[offset + 1]);
      if (
        !row[offset].trim() ||
        !row[offset + 1].trim() ||
        !planCoordinate(x * area.sx, y * area.sy, area)
      )
        return null;
      const radius = Math.min(area.w, area.h) / 35;
      return (
        <g key={i} pointerEvents="none">
          <circle cx={x * area.sx} cy={y * area.sy} r={radius} fill="#477ab8" stroke="white" />
          <text
            x={x * area.sx}
            y={y * area.sy + radius / 3}
            textAnchor="middle"
            fill="white"
            fontSize={radius}
          >
            {labels[i]}
          </text>
        </g>
      );
    });
  }

  async function apply() {
    if (!candidate || !geometry || busy) return;
    setBusy(true);
    setError('');
    try {
      await save(candidate, { base, existing: true });
      onDone();
    } catch {
      setError(
        'Penyelarasan belum tersimpan. Data asal mungkin berubah; salin titik sebelum membuka ulang.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="surface" aria-label="Registrasi gambar denah">
      <h2>Selaraskan gambar denah</h2>
      <p className="muted">
        Pilih tiga lokasi yang sama pada gambar sumber dan koordinat lantai. A dan B menentukan
        posisi, C memeriksa kesesuaian. Titik lantai harus berasal dari acuan yang diketahui, bukan
        tebakan.
      </p>
      {status !== 'ready' || !frame.known ? (
        <p role="status">
          {status === 'pending'
            ? 'Memeriksa gambar…'
            : 'Perlu gambar lokal yang dapat dibaca dan ukuran lantai yang diketahui.'}
        </p>
      ) : (
        <>
          <div className="maptoolbar">
            {labels.map((label, i) => (
              <button
                key={label}
                type="button"
                aria-pressed={active === i}
                className={active === i ? 'chosen' : ''}
                disabled={busy}
                onClick={() => setActive(i)}
              >
                Titik {label}
              </button>
            ))}
          </div>
          <small>Gambar sumber · ketuk posisi titik {labels[active]}</small>
          <div className="mapwrap">
            <svg
              className="v-plan"
              viewBox={`0 0 ${image.width} ${image.height}`}
              onClick={(e) =>
                setPair(0, planPoint(e.currentTarget, e.clientX, e.clientY, imageFrame))
              }
            >
              <image href={base.background} width={image.width} height={image.height} />
              {marks(0, imageFrame)}
            </svg>
          </div>
          <small>Bidang lantai · ketuk lokasi yang sama</small>
          <div className="mapwrap">
            <svg
              className="v-plan"
              viewBox={`0 0 ${frame.w} ${frame.h}`}
              onClick={(e) => setPair(2, planPoint(e.currentTarget, e.clientX, e.clientY, frame))}
            >
              <rect width={frame.w} height={frame.h} fill="#e8e6df" />
              {Array.from({ length: 9 }, (_, i) => (
                <path
                  key={i}
                  d={`M${((i + 1) * frame.w) / 10} 0V${frame.h} M0 ${((i + 1) * frame.h) / 10}H${frame.w}`}
                  stroke="#9c9c93"
                  strokeWidth="1"
                  fill="none"
                />
              ))}
              {points.map((point) => (
                <circle
                  key={point.id}
                  cx={point.x * frame.sx}
                  cy={point.y * frame.sy}
                  r={Math.min(frame.w, frame.h) / 100}
                  fill="#51585c"
                />
              ))}
              {marks(2, frame)}
            </svg>
          </div>
          <div className="two">
            {fields.map((label, j) => (
              <label key={label} className="fieldlabel">
                {labels[active]} {label} (%)
                <input
                  className="field"
                  inputMode="decimal"
                  disabled={busy}
                  value={values[active][j]}
                  onChange={(e) => {
                    const value = e.target.value;
                    setValues((previous) =>
                      previous.map((row, i) =>
                        i === active ? row.map((v, k) => (k === j ? value : v)) : row,
                      ),
                    );
                  }}
                />
              </label>
            ))}
          </div>
          <small>0% di kiri/atas, 100% di kanan/bawah. Gunakan angka untuk koreksi presisi.</small>
          <label className="fieldlabel">
            Toleransi titik C (m)
            <input
              className="field"
              inputMode="decimal"
              disabled={busy}
              value={tolerance}
              onChange={(e) => setTolerance(e.target.value)}
            />
          </label>
          <small>
            Pilih toleransi sesuai kualitas acuan (0,001–1 m). Ini bukan toleransi standar survei.
          </small>
          {pairs && tolerance.trim() && !geometry && (
            <p role="status">
              Titik tidak valid, selisih melebihi toleransi, atau gambar keluar dari batas lantai.
            </p>
          )}
          {geometry && (
            <>
              <p role="status">
                Selisih titik C: {geometry.residualM.toFixed(3)} m. Periksa hasil sebelum menyimpan.
              </p>
              <div className="mapwrap">
                <svg className="v-plan" viewBox={`0 0 ${frame.w} ${frame.h}`}>
                  <rect width={frame.w} height={frame.h} fill="#e8e6df" />
                  <RegisteredPlanImage
                    floor={candidate}
                    frame={frame}
                    registration={{ image, geometry }}
                  />
                  {marks(2, frame)}
                </svg>
              </div>
            </>
          )}
          <button type="button" className="action" disabled={!geometry || busy} onClick={apply}>
            Simpan penyelarasan
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button type="button" className="action secondary" disabled={busy} onClick={onDone}>
        Tutup penyelarasan
      </button>
    </section>
  );
}
