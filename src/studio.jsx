import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { AnimatedText, spring } from './motion-system';
import { MapPin, Move, Route, Download, Plus, Minus, Cable, Ruler } from 'lucide-react';
import AnimatedSelect from './AnimatedSelect';
import { systems, fmt } from './model';
import { exportFile } from './store';
import {
  floorFrame,
  horizontalRoute,
  horizontalDistance,
  calibrateFloor,
  calibrateFloorAxes,
  scaleState,
} from './domain/floor-frame.js';
import { planPoint } from './features/visual/plan-pointer.js';
import { captureCableEstimate, cableEstimateNotice } from './domain/cable-estimate.js';
import { capturePlanReference, planReferenceNotice } from './domain/plan-reference.js';
import { usePlanReference } from './features/visual/usePlanReference.js';
import {
  RegisteredPlanImage,
  registrationNotice,
  useRegisteredPlan,
} from './features/visual/RegisteredPlanImage.jsx';
import PlanRegistrationEditor from './features/visual/PlanRegistrationEditor.jsx';
const btn = (text, fn, disabled = false) => (
  <button type="button" className="action secondary" onClick={fn} disabled={disabled}>
    {text}
  </button>
);
export { DateField } from './components/DateField';

export function MapStudio({ scope, data, floor, setFloor, create, save, detail, notify }) {
  const [layer, setLayer] = useState('all'),
    [mode, setMode] = useState('view'),
    [zoom, setZoom] = useState(1),
    [selected, setSelected] = useState(''),
    [cableId, setCableId] = useState(''),
    [routeBase, setRouteBase] = useState(null),
    [draft, setDraft] = useState([]),
    [history, setHistory] = useState([]),
    [legacy, setLegacy] = useState(false),
    [calibration, setCalibration] = useState(null),
    [knownDistance, setKnownDistance] = useState(''),
    [axisMode, setAxisMode] = useState(false),
    [secondDistance, setSecondDistance] = useState(''),
    [busy, setBusy] = useState(false),
    [registrationOpen, setRegistrationOpen] = useState(false);
  const svg = useRef(null);
  const f = data.find((r) => r.id === floor);
  const reference = usePlanReference(f, legacy);
  const registration = useRegisteredPlan(f, !legacy && mode !== 'calibrate');
  const frame = floorFrame(f),
    { w, h, sx, sy } = frame;
  const allPoints = scope.filter(
    (r) => r.kind === 'device' && r.floorId === floor && r.x != null && r.y != null,
  );
  const byId = new Map(allPoints.map((p) => [p.id, p]));
  const points = allPoints.filter((r) => layer === 'all' || r.system === layer);
  const cables = scope.filter((r) => r.kind === 'cable' && byId.has(r.from) && byId.has(r.to));
  const cable = cables.find((r) => r.id === cableId);
  const lockedRoute = Array.isArray(cable?.route3d);
  const pathFor = (c) => {
    const a = byId.get(c.from),
      b = byId.get(c.to);
    return a && b
      ? [
          [a.x, a.y],
          ...(mode === 'route' && c.id === cableId && !lockedRoute ? draft : horizontalRoute(c)),
          [b.x, b.y],
        ]
      : [];
  };
  const changeMode = (next) => {
    if (next === 'calibrate') setLegacy(false);
    setMode(next);
    setCalibration(null);
    setKnownDistance('');
    setSecondDistance('');
    setAxisMode(false);
    setHistory([]);
    setDraft([]);
    setCableId('');
    setRouteBase(null);
    setSelected('');
  };
  const selectFloor = (x) => {
    setFloor(x);
    setRegistrationOpen(false);
    changeMode('view');
    setLegacy(false);
    setZoom(1);
  };
  const setRoute = (x) => {
    setCableId(x);
    const current = cables.find((c) => c.id === x);
    setRouteBase(current);
    setDraft(current?.route || []);
    setHistory([]);
    setMode('route');
  };
  const candidate =
    cable && !lockedRoute
      ? captureCableEstimate(
          { ...cable, route: draft },
          byId.get(cable.from),
          byId.get(cable.to),
          f,
          'horizontal',
        )
      : null;
  const estimate = cable ? horizontalDistance(pathFor(cable), f) : null;
  const scaled =
    calibration?.points.length === (axisMode ? 4 : 2)
      ? axisMode
        ? calibrateFloorAxes(
            calibration.base,
            { a: calibration.points[0], b: calibration.points[1], distanceM: knownDistance },
            { a: calibration.points[2], b: calibration.points[3], distanceM: secondDistance },
          )
        : calibrateFloor(calibration.base, ...calibration.points, knownDistance)
      : null;
  async function completeRoute() {
    if (!candidate || busy) return;
    setBusy(true);
    try {
      await save(candidate, { base: routeBase, existing: true });
      changeMode('view');
    } catch {
      notify('Rute belum tersimpan; periksa data terbaru dan coba lagi');
    } finally {
      setBusy(false);
    }
  }
  async function completeScale() {
    if (!scaled || busy || calibration.base.id !== f.id) return;
    setBusy(true);
    try {
      const referenceSource = await capturePlanReference(calibration.base);
      const record = { ...scaled, planScale: { ...scaled.planScale, referenceSource } };
      await save(record, { base: calibration.base, existing: true });
      changeMode('view');
      notify('Skala referensi tersimpan. Periksa kembali estimasi kabel.');
    } catch {
      notify('Skala belum tersimpan; periksa data terbaru dan coba lagi');
    } finally {
      setBusy(false);
    }
  }
  function exportSvg() {
    const copy = svg.current.cloneNode(true);
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    copy.setAttribute('width', String(w));
    copy.setAttribute('height', String(h));
    copy.removeAttribute('style');
    exportFile(f.name + '.svg', new XMLSerializer().serializeToString(copy), 'image/svg+xml');
  }
  function clickPlan(e) {
    if (busy) return;
    const pos = planPoint(svg.current, e.clientX, e.clientY, frame);
    if (!pos) return;
    const [x, y] = pos.map((v) => Math.round(v * 1000) / 1000);
    if (mode === 'place') {
      create('device', { floorId: floor, x, y, system: layer === 'all' ? 'cctv' : layer });
      changeMode('view');
    } else if (mode === 'move' && selected) {
      const item = byId.get(selected);
      if (item)
        save({ ...item, x, y }, { base: item, existing: true })
          .then(() => changeMode('view'))
          .catch(() => notify('Titik belum tersimpan'));
    } else if (mode === 'route' && cable && !lockedRoute) {
      setHistory((h) => [...h, draft]);
      setDraft((d) => [...d, [x, y]]);
    } else if (mode === 'calibrate') {
      setCalibration((prev) =>
        prev?.base.id === f.id && prev.points.length < (axisMode ? 4 : 2)
          ? { ...prev, points: [...prev.points, [x, y]] }
          : { base: f, points: [[x, y]] },
      );
    }
  }
  return (
    <>
      <AnimatedSelect
        label="Denah lantai"
        value={floor}
        onChange={selectFloor}
        options={scope
          .filter((r) => r.kind === 'floor')
          .map((r) => ({ value: r.id, label: r.name }))}
      />
      {!f ? (
        <button className="action" onClick={() => create('floor')}>
          Buat lantai
        </button>
      ) : (
        <>
          <div className="surface">
            <div className="sectionhead">
              <h2>{f.name}</h2>
              <small>
                {frame.known
                  ? fmt(f.width) + ' × ' + fmt(f.height) + ' m'
                  : 'Ukuran belum diketahui'}
              </small>
            </div>
            <small role="status">
              {scaleState(f) === 'axis-reference'
                ? 'Skala dua jarak · sumbu siku-siku diasumsikan.'
                : scaleState(f) === 'reference'
                  ? 'Skala dua titik · rasio awal diasumsikan.'
                  : frame.known
                    ? 'Dimensi tercatat · belum diverifikasi.'
                    : 'Ilustrasi tanpa skala.'}{' '}
              {registrationNotice(registration.status) || planReferenceNotice(reference)}
              {mode === 'calibrate' &&
                f.planRegistration &&
                ' Kalibrasi memakai tampilan gambar asli; penyelarasan diperiksa ulang setelah perubahan ukuran.'}
            </small>
            <div className="maptoolbar">
              {[
                ['view', MapPin, 'Lihat'],
                ['place', Plus, 'Titik'],
                ['move', Move, 'Geser'],
                ['route', Route, 'Rute'],
                ['calibrate', Ruler, 'Skala'],
              ].map(([key, Icon, label]) => (
                <button
                  key={key}
                  type="button"
                  disabled={busy}
                  className={mode === key ? 'chosen' : ''}
                  onClick={() => changeMode(key)}
                >
                  <Icon size={17} />
                  {label}
                </button>
              ))}
            </div>
            {f.background &&
              btn(
                legacy ? 'Gunakan rasio gambar asli' : 'Lihat pemetaan gambar lama (terentang)',
                () => setLegacy((v) => !v),
                busy || mode === 'calibrate',
              )}
            <div className="mapwrap">
              <svg
                ref={svg}
                viewBox={`0 0 ${w} ${h}`}
                preserveAspectRatio="xMidYMid meet"
                style={{
                  width: zoom * 100 + '%',
                  minWidth: zoom * 100 + '%',
                  aspectRatio: w + '/' + h,
                  color: '#333',
                }}
                onClick={clickPlan}
              >
                <defs>
                  <pattern id="grid" width={w / 20} height={h / 20} patternUnits="userSpaceOnUse">
                    <path
                      d={`M${w / 20} 0H0V${h / 20}`}
                      fill="none"
                      stroke="#b4b4b4"
                      strokeWidth="1"
                    />
                  </pattern>
                </defs>
                <rect width={w} height={h} fill="#f5f3ef" />
                <rect width={w} height={h} fill="url(#grid)" />
                {f.background && (
                  <RegisteredPlanImage
                    floor={f}
                    frame={frame}
                    registration={registration}
                    legacy={legacy}
                  />
                )}
                {cables
                  .filter((c) => layer === 'all' || c.system === layer || c.id === cableId)
                  .map((c) => (
                    <g key={c.id}>
                      <polyline
                        points={pathFor(c)
                          .map(([x, y]) => [x * sx, y * sy].join(','))
                          .join(' ')}
                        stroke={
                          c.id === cableId
                            ? '#d6273b'
                            : systems.find((s) => s[0] === c.system)?.[3] || '#477ab8'
                        }
                        strokeWidth={c.id === cableId ? 9 : 4.5}
                        fill="none"
                        strokeLinejoin="round"
                        strokeDasharray={
                          horizontalRoute(c).length || c.id === cableId ? 'none' : '10 10'
                        }
                      />
                      {c.id === cableId &&
                        mode === 'route' &&
                        !lockedRoute &&
                        draft.map(([x, y], i) => (
                          <motion.circle
                            key={i}
                            cx={x * sx}
                            cy={y * sy}
                            initial={{ r: 0 }}
                            animate={{ r: 9 }}
                            transition={spring}
                            fill="#d6273b"
                          />
                        ))}
                    </g>
                  ))}
                {mode === 'calibrate' && calibration?.base.id === f.id && (
                  <g pointerEvents="none">
                    {[0, 2].map((start) =>
                      calibration.points.length >= start + 2 ? (
                        <polyline
                          key={start}
                          points={calibration.points
                            .slice(start, start + 2)
                            .map(([x, y]) => [x * sx, y * sy].join(','))
                            .join(' ')}
                          stroke={start === 0 ? '#477ab8' : '#9a6530'}
                          strokeWidth="5"
                          fill="none"
                        />
                      ) : null,
                    )}
                    {calibration.points.map(([x, y], i) => (
                      <circle
                        key={i}
                        cx={x * sx}
                        cy={y * sy}
                        r="12"
                        fill={i < 2 ? '#477ab8' : '#9a6530'}
                        stroke="#fff"
                        strokeWidth="3"
                      />
                    ))}
                  </g>
                )}
                <AnimatePresence initial={false}>
                  {points.map((p) => (
                    <motion.g
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      key={p.id}
                      onClick={(e) => {
                        if (['route', 'calibrate', 'place'].includes(mode)) return;
                        e.stopPropagation();
                        if (mode === 'move') setSelected(p.id);
                        else detail(p.id);
                      }}
                    >
                      <circle
                        cx={p.x * sx}
                        cy={p.y * sy}
                        r="22"
                        fill={systems.find((s) => s[0] === p.system)?.[3] || '#333'}
                        stroke={p.id === selected ? '#101013' : '#fff'}
                        strokeWidth={p.id === selected ? 10 : 5}
                      />
                      <text
                        x={p.x * sx}
                        y={p.y * sy - 30}
                        fontSize="22"
                        textAnchor="middle"
                        paintOrder="stroke"
                        stroke="#fff"
                        strokeWidth="4"
                        fill="#333"
                      >
                        {p.name}
                      </text>
                    </motion.g>
                  ))}
                </AnimatePresence>
              </svg>
            </div>
            <div className="maptoolbar">
              <button onClick={() => setZoom((z) => Math.max(1, z - 0.25))}>
                <Minus size={18} />
              </button>
              <b>
                <AnimatedText value={Math.round(zoom * 100) + '%'} />
              </b>
              <button onClick={() => setZoom((z) => Math.min(3, z + 0.25))}>
                <Plus size={18} />
              </button>
              <button onClick={exportSvg}>
                <Download size={18} /> SVG
              </button>
            </div>
            <small>
              {mode === 'calibrate'
                ? axisMode
                  ? 'Ketuk dua pasangan titik dengan arah berbeda.'
                  : 'Ketuk dua titik dengan jarak nyata yang diketahui.'
                : mode === 'place'
                  ? 'Ketuk posisi titik baru.'
                  : mode === 'move'
                    ? selected
                      ? 'Ketuk posisi baru.'
                      : 'Pilih titik yang akan dipindah.'
                    : mode === 'route'
                      ? 'Pilih kabel, lalu ketuk belokan jalur.'
                      : 'Ketuk simbol untuk melihat detail.'}
            </small>
          </div>
          <AnimatedSelect
            label="Layer sistem"
            value={layer}
            onChange={setLayer}
            options={[
              { value: 'all', label: 'Semua sistem' },
              ...systems.map((s) => ({ value: s[0], label: s[1] })),
            ]}
          />
          {mode === 'calibrate' && (
            <div className="surface">
              <h2>Kalibrasi skala</h2>
              <button
                type="button"
                className={axisMode ? 'action' : 'action secondary'}
                aria-pressed={axisMode}
                disabled={busy}
                onClick={() => {
                  setAxisMode((value) => !value);
                  setCalibration(null);
                  setKnownDistance('');
                  setSecondDistance('');
                }}
              >
                Kalibrasi dua jarak independen
              </button>
              <small>
                {calibration?.points.length || 0}/{axisMode ? 4 : 2} titik.{' '}
                {axisMode
                  ? 'Pilih arah berbeda, idealnya mendatar dan tegak. Sumbu dianggap siku-siku.'
                  : 'Rasio lebar/tinggi yang ada dipertahankan. Satu jarak tidak membuktikan seluruh denah akurat.'}
                {!axisMode && !frame.known && ' Ukuran awal tidak diketahui; gunakan dua jarak.'}
              </small>
              <label className="fieldlabel">
                Jarak nyata (m)
                <input
                  className="field"
                  inputMode="decimal"
                  value={knownDistance}
                  onChange={(e) => setKnownDistance(e.target.value)}
                />
              </label>
              {axisMode && (
                <label className="fieldlabel">
                  Jarak nyata kedua (m)
                  <input
                    className="field"
                    inputMode="decimal"
                    value={secondDistance}
                    onChange={(e) => setSecondDistance(e.target.value)}
                  />
                </label>
              )}
              {axisMode &&
                calibration?.points.length === 4 &&
                knownDistance &&
                secondDistance &&
                !scaled && (
                  <small role="status">Jarak atau arah tidak menghasilkan skala valid.</small>
                )}
              {scaled && (
                <p>
                  Dimensi baru: {fmt(scaled.width)} × {fmt(scaled.height)} m. Posisi persentase
                  tetap; estimasi lama perlu diperiksa ulang.
                </p>
              )}
              {btn('Ulangi pilihan titik', () => setCalibration(null), busy)}
              <button className="action" disabled={!scaled || busy} onClick={completeScale}>
                Terapkan skala referensi
              </button>
            </div>
          )}
          {mode === 'route' && (
            <div className="surface">
              <h2>Rute kabel</h2>
              <AnimatedSelect
                label="Kabel"
                value={cableId}
                onChange={setRoute}
                options={cables.map((c) => ({ value: c.id, label: c.name }))}
              />
              {cable && (
                <>
                  <p>
                    Estimasi horizontal:{' '}
                    <b>{estimate === null ? 'Belum bisa dihitung' : fmt(estimate) + ' m'}</b>
                  </p>
                  <small role="status">
                    {cableEstimateNotice(cable, byId.get(cable.from), byId.get(cable.to), f)}
                  </small>
                  {lockedRoute ? (
                    <small>
                      Rute 3D sudah tercatat. Sunting di panel jalur kabel 3D agar ketinggian tidak
                      hilang.
                    </small>
                  ) : (
                    <>
                      <small>
                        Tambahkan ketinggian, jalur vertikal, belokan aktual dan cadangan secara
                        terpisah.
                      </small>
                      <div className="two">
                        {btn(
                          'Undo',
                          () => {
                            if (history.length) {
                              setDraft(history.at(-1));
                              setHistory((h) => h.slice(0, -1));
                            }
                          },
                          !history.length || busy,
                        )}
                        {btn(
                          'Reset rute',
                          () => {
                            setHistory((h) => [...h, draft]);
                            setDraft([]);
                          },
                          busy,
                        )}
                      </div>
                      <button
                        className="action"
                        disabled={busy || !candidate}
                        onClick={completeRoute}
                      >
                        Simpan rute
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          )}
          {f.background && frame.known && !registrationOpen && (
            <button
              type="button"
              className="action secondary"
              disabled={busy}
              onClick={() => {
                changeMode('view');
                setLegacy(false);
                setRegistrationOpen(true);
              }}
            >
              Selaraskan gambar denah
            </button>
          )}
          {registrationOpen && (
            <PlanRegistrationEditor
              key={f.id}
              floor={f}
              points={allPoints}
              save={save}
              onDone={() => setRegistrationOpen(false)}
            />
          )}
          <label className="action secondary">
            Unggah gambar denah
            <input
              hidden
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files[0];
                e.target.value = '';
                if (!file) return;
                if (file.size > 2e6) {
                  notify('Maksimum 2 MB');
                  return;
                }
                const r = new FileReader();
                r.onload = () =>
                  save({ ...f, background: r.result }, { base: f, existing: true }).catch(() =>
                    notify('Denah belum tersimpan'),
                  );
                r.onerror = () => notify('Denah tidak dapat dibaca');
                r.readAsDataURL(file);
              }}
            />
          </label>
          <p className="muted">
            Garis putus-putus hanya koneksi. Panjang rute adalah estimasi berdasarkan ukuran
            tercatat, bukan hasil pengukuran kabel terpasang.
          </p>
        </>
      )}
    </>
  );
}

export function CableTrace({ item, data, onOpen }) {
  if (item.kind !== 'device' && item.kind !== 'cable') return null;
  const origin = item.kind === 'device' ? item.id : item.from;
  const links = data.filter((r) => r.kind === 'cable');
  const seen = new Set([origin]);
  const queue = [{ id: origin, depth: 0 }];
  const rows = [];
  while (queue.length && rows.length < 100) {
    const { id, depth } = queue.shift();
    for (const c of links.filter((c) => c.from === id || c.to === id)) {
      const other = c.from === id ? c.to : c.from;
      if (!other || seen.has(other)) continue;
      seen.add(other);
      rows.push({ c, other, depth });
      queue.push({ id: other, depth: depth + 1 });
    }
  }
  return rows.length ? (
    <div className="surface">
      <h2>Jalur koneksi</h2>
      {rows.map(({ c, other, depth }) => (
        <div className="trace" key={c.id} style={{ paddingLeft: Math.min(depth, 3) * 10 }}>
          <button onClick={() => onOpen(c.id)}>
            <Cable size={16} /> {c.name} · {fmt(c.actual || c.estimate)} m
          </button>
          <button onClick={() => onOpen(other)}>
            {data.find((d) => d.id === other)?.name || 'Terminal tidak tersedia'} →
          </button>
        </div>
      ))}
      <small>Penelusuran koneksi fisik terdokumentasi, bukan hasil scanning jaringan.</small>
    </div>
  ) : null;
}
