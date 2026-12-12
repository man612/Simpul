import React, { useState } from 'react';
import { floorFrame, horizontalRoute, scaleState } from '../../domain/floor-frame.js';
import { planPoint } from './plan-pointer.js';
import { planReferenceNotice } from '../../domain/plan-reference.js';
import { usePlanReference } from './usePlanReference.js';
import {
  RegisteredPlanImage,
  registrationNotice,
  useRegisteredPlan,
} from './RegisteredPlanImage.jsx';
import Viewport from './Viewport.jsx';
import { pos, inLayer, geometryRooms } from '../../domain/plan-geometry.js';
import { coverage } from '../../domain/geometry.js';
import { assetKey } from '../../equipment-catalog.js';
import { color, short } from './presentation.jsx';

export default function Plan({
  f,
  rooms,
  devices,
  cables,
  selected,
  onSelect,
  onPlace,
  mode,
  layer,
  corner,
  onWall,
  wallId,
}) {
  const by = new Map(devices.map((d) => [d.id, d])),
    visible = devices.filter((d) => pos(d) && inLayer(d, layer));
  const frame = floorFrame(f);
  const { w, h, sx, sy } = frame;
  const [legacy, setLegacy] = useState(false);
  const reference = usePlanReference(f, legacy);
  const registration = useRegisteredPlan(f, !legacy);
  return (
    <>
      <div className="form-hint">
        <span>
          {scaleState(f) === 'axis-reference'
            ? 'Skala referensi dua jarak; sumbu siku-siku diasumsikan.'
            : scaleState(f) === 'reference'
              ? 'Skala referensi dari dua titik; rasio awal diasumsikan.'
              : frame.known
                ? 'Dimensi tercatat · belum diverifikasi.'
                : 'Ukuran lantai belum diketahui · ilustrasi.'}{' '}
          {registrationNotice(registration.status) || planReferenceNotice(reference)}
        </span>
      </div>
      {f.background && (
        <button type="button" className="action secondary" onClick={() => setLegacy((v) => !v)}>
          {legacy ? 'Gunakan rasio gambar asli' : 'Lihat pemetaan gambar lama (terentang)'}
        </button>
      )}
      <Viewport resetKey={f?.id + ':' + w + ':' + h} aspect="1.05" label="Denah interaktif">
        <svg
          className="v-plan"
          viewBox={`0 0 ${w} ${h}`}
          preserveAspectRatio="xMidYMid meet"
          onClick={(e) => {
            if (!['place', 'room', 'move', 'wall'].includes(mode) || !onPlace) return;
            const point = planPoint(e.currentTarget, e.clientX, e.clientY, frame);
            if (point) onPlace(...point);
          }}
        >
          <rect width={w} height={h} rx="12" fill="#efede6" />
          {f?.background ? (
            <RegisteredPlanImage
              floor={f}
              frame={frame}
              registration={registration}
              legacy={legacy}
            />
          ) : (
            <g stroke="#d1d4d5" strokeWidth="1">
              {Array.from({ length: 19 }, (_, i) => (
                <path key={i} d={'M' + ((i + 1) * w) / 20 + ' 0V' + h} />
              ))}
              {Array.from({ length: 19 }, (_, i) => (
                <path key={i} d={'M0 ' + ((i + 1) * h) / 20 + 'H' + w} />
              ))}
            </g>
          )}
          {(f.cadLines || []).map(([a, b], i) => (
            <line
              key={'cad' + i}
              x1={a[0] * sx}
              y1={a[1] * sy}
              x2={b[0] * sx}
              y2={b[1] * sy}
              stroke="#777e83"
              strokeWidth="2"
            />
          ))}
          {geometryRooms(f, rooms)
            .filter(
              (r) =>
                r.bounds &&
                (!f.background || Array.isArray(rooms.find((x) => x.id === r.id)?.bounds)),
            )
            .map((r) => {
              const [x, y, w, h] = r.bounds;
              return (
                <g key={r.id}>
                  <rect
                    x={x * sx}
                    y={y * sy}
                    width={w * sx}
                    height={h * sy}
                    fill="#f9f5e9"
                    fillOpacity=".65"
                    stroke="#77746c"
                    strokeWidth="4"
                    rx="4"
                  />
                  <text
                    x={(x + w / 2) * sx}
                    y={(y + h / 2) * sy}
                    textAnchor="middle"
                    fontSize="18"
                    fill="#57534e"
                  >
                    {r.name}
                  </text>
                </g>
              );
            })}
          {(f.walls || []).map((w) => (
            <g
              key={w.id}
              onClick={(e) => {
                if (mode === 'view') {
                  e.stopPropagation();
                  onWall(w.id);
                }
              }}
            >
              <line
                x1={w.a[0] * sx}
                y1={w.a[1] * sy}
                x2={w.b[0] * sx}
                y2={w.b[1] * sy}
                stroke="transparent"
                strokeWidth="24"
              />
              <line
                x1={w.a[0] * sx}
                y1={w.a[1] * sy}
                x2={w.b[0] * sx}
                y2={w.b[1] * sy}
                stroke={w.id === wallId ? '#477ab8' : '#51585c'}
                strokeWidth="8"
                strokeLinecap="round"
              />
              {(w.openings || []).map((o) => {
                const x = (w.a[0] + (w.b[0] - w.a[0]) * o.offset) * sx,
                  y = (w.a[1] + (w.b[1] - w.a[1]) * o.offset) * sy;
                return (
                  <circle
                    key={o.id}
                    cx={x}
                    cy={y}
                    r="12"
                    fill={o.type === 'door' ? '#e5d1ab' : '#a5d6e2'}
                    stroke="#fff"
                    strokeWidth="3"
                  />
                );
              })}
            </g>
          ))}
          {devices
            .filter((d) => pos(d) && d.role === 'Kamera' && d.id === selected)
            .map((d) => (
              <polygon
                key={d.id + '-fov'}
                points={coverage(d, f, f.walls || [])
                  .map(([x, y]) => x * sx + ',' + y * sy)
                  .join(' ')}
                fill="#477ab8"
                fillOpacity=".16"
                stroke="#477ab8"
                strokeWidth="2"
                pointerEvents="none"
              />
            ))}
          {corner && (
            <g pointerEvents="none">
              <circle
                cx={corner.x * sx}
                cy={corner.y * sy}
                r="12"
                fill="#477ab8"
                stroke="white"
                strokeWidth="3"
              />
              <text x={corner.x * sx + 16} y={corner.y * sy - 10} fontSize="20" fill="#477ab8">
                Sudut 1
              </text>
            </g>
          )}
          {cables
            .filter((c) => inLayer(c, layer) || c.from === selected || c.to === selected)
            .map((c) => {
              const a = by.get(c.from),
                b = by.get(c.to);
              if (!a || !b || !pos(a) || !pos(b)) return null;
              const pts = [[a.x, a.y], ...horizontalRoute(c), [b.x, b.y]],
                active = c.from === selected || c.to === selected;
              return (
                <polyline
                  key={c.id}
                  role="button"
                  aria-label={c.name}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      onSelect(c.id);
                    }
                  }}
                  points={pts.map(([x, y]) => x * sx + ',' + y * sy).join(' ')}
                  stroke={color(c.system)}
                  strokeWidth={active ? 7 : 3}
                  strokeOpacity={selected && !active ? 0.18 : 0.65}
                  strokeDasharray={horizontalRoute(c).length ? '' : '8 5'}
                  strokeLinejoin="round"
                  fill="none"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect(c.id);
                  }}
                />
              );
            })}
          {visible.map((d) => {
            const x = d.x * sx,
              y = d.y * sy,
              s = d.id === selected;
            return (
              <g
                key={d.id}
                role="button"
                aria-label={d.name}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onSelect(d.id);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(d.id);
                }}
              >
                <circle cx={x} cy={y} r={30} fill="transparent" />
                <circle
                  cx={x}
                  cy={y}
                  className="plan-marker-dot"
                  r={s ? 28 : 21}
                  fill="#fcfcfa"
                  fillOpacity=".95"
                  stroke={d.status === 'Gangguan' ? '#e93447' : color(d.system)}
                  strokeWidth={s ? 5 : 2.5}
                />
                <image
                  href={'/equipment/' + assetKey(d) + '.webp'}
                  x={x - 22}
                  y={y - 22}
                  width="44"
                  height="44"
                  pointerEvents="none"
                />
                {s && (
                  <g>
                    <rect x={x - 73} y={y - 59} width="146" height="29" rx="8" fill="#20252b" />
                    <text x={x} y={y - 39} textAnchor="middle" fill="white" fontSize="17">
                      {short(d.name).slice(0, 20)}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </Viewport>
    </>
  );
}
