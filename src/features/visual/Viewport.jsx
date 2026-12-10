import React, { useRef, useEffect } from 'react';
import { Minus, Plus, Maximize } from 'lucide-react';

export default function Viewport({ children, resetKey, aspect = '1.25', label }) {
  const ref = useRef(null),
    world = useRef(null),
    zoomLabel = useRef(null),
    frame = useRef(0),
    latest = useRef({ x: 0, y: 0, z: 1 }),
    pts = useRef(new Map()),
    base = useRef(null),
    moved = useRef(false);
  const cap = (z) => Math.min(6, Math.max(0.65, z));
  function apply(n) {
    latest.current = n;
    if (!frame.current)
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        const p = latest.current;
        if (world.current)
          world.current.style.transform =
            'translate(' + p.x + 'px,' + p.y + 'px) scale(' + p.z + ')';
        if (zoomLabel.current) {
          const label = Math.round(p.z * 100) + '%';
          if (zoomLabel.current.textContent !== label) zoomLabel.current.textContent = label;
        }
      });
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  function reset() {
    apply({ x: 0, y: 0, z: 1 });
  }
  useEffect(() => {
    reset();
    pts.current.clear();
    base.current = null;
  }, [resetKey]);
  function zoom(z, clientX, clientY) {
    const r = ref.current.getBoundingClientRect(),
      o = latest.current,
      next = cap(z),
      q = next / o.z,
      x = clientX == null ? 0 : clientX - r.left - r.width / 2,
      y = clientY == null ? 0 : clientY - r.top - r.height / 2;
    apply({ z: next, x: x - (x - o.x) * q, y: y - (y - o.y) * q });
  }
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const wheel = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      zoom(latest.current.z * Math.exp(-e.deltaY * 0.002), e.clientX, e.clientY);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);
  function down(e) {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size === 1) {
      base.current = { v: latest.current, ...pts.current.values().next().value };
      moved.current = false;
    } else if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      base.current = {
        v: latest.current,
        dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
      };
      moved.current = true;
      for (const id of pts.current.keys())
        try {
          e.currentTarget.setPointerCapture(id);
        } catch {}
    }
  }
  function move(e) {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const b = base.current;
    if (!b) return;
    if (pts.current.size === 2 && b.dist) {
      const [a, c] = [...pts.current.values()],
        rect = ref.current.getBoundingClientRect(),
        x = (a.x + c.x) / 2 - rect.left - rect.width / 2,
        y = (a.y + c.y) / 2 - rect.top - rect.height / 2,
        ox = b.x - rect.left - rect.width / 2,
        oy = b.y - rect.top - rect.height / 2,
        z = cap((b.v.z * Math.hypot(a.x - c.x, a.y - c.y)) / b.dist),
        q = z / b.v.z;
      apply({ z, x: x - (ox - b.v.x) * q, y: y - (oy - b.v.y) * q });
      moved.current = true;
    } else if (pts.current.size === 1 && !b.dist) {
      const dx = e.clientX - b.x,
        dy = e.clientY - b.y;
      if (Math.hypot(dx, dy) > 5 && !moved.current) {
        moved.current = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
      }
      if (moved.current) apply({ ...b.v, x: b.v.x + dx, y: b.v.y + dy });
    }
  }
  function up(e) {
    pts.current.delete(e.pointerId);
    if (pts.current.size === 1) {
      const a = pts.current.values().next().value;
      base.current = { v: latest.current, ...a };
    } else base.current = null;
  }
  function key(e) {
    if (e.target !== e.currentTarget) return;
    const o = latest.current,
      d = 42;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', '0'].includes(e.key)) {
      e.preventDefault();
      if (e.key === '0') reset();
      else if (['+', '=', '-'].includes(e.key)) zoom(o.z * (e.key === '-' ? 0.8 : 1.25));
      else
        apply({
          ...o,
          x: o.x + (e.key === 'ArrowLeft' ? d : e.key === 'ArrowRight' ? -d : 0),
          y: o.y + (e.key === 'ArrowUp' ? d : e.key === 'ArrowDown' ? -d : 0),
        });
    }
  }
  return (
    <div className="v-viewport-wrap">
      <div
        ref={ref}
        tabIndex={0}
        className="v-viewport"
        style={{ aspectRatio: aspect }}
        aria-label={label}
        onKeyDown={key}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onLostPointerCapture={up}
        onPointerLeave={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) up(e);
        }}
        onClickCapture={(e) => {
          if (moved.current) {
            e.preventDefault();
            e.stopPropagation();
            moved.current = false;
          }
        }}
      >
        <div ref={world} className="v-world" style={{ transform: 'translate(0px,0px) scale(1)' }}>
          {children}
        </div>
      </div>
      <div className="v-zoom">
        <span className="canvas-help">Geser · Ctrl + scroll untuk zoom</span>
        <button aria-label="Perkecil" onClick={() => zoom(latest.current.z / 1.25)}>
          <Minus size={17} />
        </button>
        <span ref={zoomLabel} className="zoom-value">
          100%
        </span>
        <button aria-label="Perbesar" onClick={() => zoom(latest.current.z * 1.25)}>
          <Plus size={17} />
        </button>
        <button aria-label="Reset tampilan" onClick={reset}>
          <Maximize size={16} />
        </button>
      </div>
    </div>
  );
}
