import React from 'react';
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
  const w = 1000,
    h = 700;
  return (
    <Viewport resetKey={f?.id} aspect="1.05" label="Denah interaktif">
      <svg
        className="v-plan"
        viewBox="0 0 1000 700"
        onClick={(e) => {
          if (!['place', 'room', 'move', 'wall'].includes(mode) || !onPlace) return;
          const p = e.currentTarget.createSVGPoint();
          p.x = e.clientX;
          p.y = e.clientY;
          const q = p.matrixTransform(e.currentTarget.getScreenCTM().inverse());
          if (q.x >= 0 && q.x <= w && q.y >= 0 && q.y <= h)
            onPlace((q.x / w) * 100, (q.y / h) * 100);
        }}
      >
        <rect width={w} height={h} rx="12" fill="#efede6" />
        {f?.background ? (
          <image href={f.background} width={w} height={h} preserveAspectRatio="none" />
        ) : (
          <g stroke="#d1d4d5" strokeWidth="1">
            {Array.from({ length: 19 }, (_, i) => (
              <path key={i} d={'M' + (i + 1) * 50 + ' 0V700'} />
            ))}
            {Array.from({ length: 13 }, (_, i) => (
              <path key={i} d={'M0 ' + (i + 1) * 50 + 'H1000'} />
            ))}
          </g>
        )}
        {(f.cadLines || []).map(([a, b], i) => (
          <line
            key={'cad' + i}
            x1={a[0] * 10}
            y1={a[1] * 7}
            x2={b[0] * 10}
            y2={b[1] * 7}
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
                  x={x * 10}
                  y={y * 7}
                  width={w * 10}
                  height={h * 7}
                  fill="#f9f5e9"
                  fillOpacity=".65"
                  stroke="#77746c"
                  strokeWidth="4"
                  rx="4"
                />
                <text
                  x={(x + w / 2) * 10}
                  y={(y + h / 2) * 7}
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
              x1={w.a[0] * 10}
              y1={w.a[1] * 7}
              x2={w.b[0] * 10}
              y2={w.b[1] * 7}
              stroke="transparent"
              strokeWidth="24"
            />
            <line
              x1={w.a[0] * 10}
              y1={w.a[1] * 7}
              x2={w.b[0] * 10}
              y2={w.b[1] * 7}
              stroke={w.id === wallId ? '#477ab8' : '#51585c'}
              strokeWidth="8"
              strokeLinecap="round"
            />
            {(w.openings || []).map((o) => {
              const x = (w.a[0] + (w.b[0] - w.a[0]) * o.offset) * 10,
                y = (w.a[1] + (w.b[1] - w.a[1]) * o.offset) * 7;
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
                .map(([x, y]) => x * 10 + ',' + y * 7)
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
              cx={corner.x * 10}
              cy={corner.y * 7}
              r="12"
              fill="#477ab8"
              stroke="white"
              strokeWidth="3"
            />
            <text x={corner.x * 10 + 16} y={corner.y * 7 - 10} fontSize="20" fill="#477ab8">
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
            const pts = [[a.x, a.y], ...(c.route || []), [b.x, b.y]],
              active = c.from === selected || c.to === selected;
            return (
              <polyline
                key={c.id}
                points={pts.map(([x, y]) => x * 10 + ',' + y * 7).join(' ')}
                stroke={color(c.system)}
                strokeWidth={active ? 7 : 3}
                strokeOpacity={selected && !active ? 0.18 : 0.65}
                strokeDasharray={c.route?.length ? '' : '8 5'}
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
          const x = d.x * 10,
            y = d.y * 7,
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
  );
}
