import React from 'react';
import { Box } from 'lucide-react';
import { systems } from '../../model.js';
import { AnimatedText } from '../../motion-system';
import { pos } from '../../domain/plan-geometry.js';
import { floorFrame } from '../../domain/floor-frame.js';
import { RegisteredPlanImage, useRegisteredPlan } from './RegisteredPlanImage.jsx';

export const color = (s) => systems.find((x) => x[0] === s)?.[3] || '#737b85';
const sysIcon = (s) => systems.find((x) => x[0] === s)?.[2] || Box;
export const short = (s) =>
  String(s || '')
    .replace(/^\[DEMO\]\s*/, '')
    .replace(/^(KLINIK|KANTOR|GUDANG|LAB)-L[12]-/, '');
export const press = { scale: 0.97 };
export function Glyph({ system, size = 19 }) {
  const C = sysIcon(system);
  return <C size={size} />;
}
export function Stat({ label, value }) {
  return (
    <div className="v-stat">
      <strong>
        <AnimatedText value={String(value)} />
      </strong>
      <small>{label}</small>
    </div>
  );
}
export function MiniPlan({ floor, points = [] }) {
  const frame = floorFrame(floor);
  const { w, h, sx, sy } = frame;
  const registration = useRegisteredPlan(floor);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <rect width={w} height={h} rx="20" fill="#e8e6df" />
      {floor?.background ? (
        <RegisteredPlanImage floor={floor} frame={frame} registration={registration} />
      ) : (
        <text
          x={w / 2}
          y={h / 2}
          textAnchor="middle"
          fill="#777"
          fontSize={Math.min(70, w / 7, h / 3)}
        >
          Belum ada gambar denah
        </text>
      )}
      {points
        .filter(pos)
        .slice(0, 50)
        .map((d) => (
          <circle
            key={d.id}
            cx={d.x * sx}
            cy={d.y * sy}
            r="15"
            fill={color(d.system)}
            stroke="#fff"
            strokeWidth="4"
          />
        ))}
    </svg>
  );
}
