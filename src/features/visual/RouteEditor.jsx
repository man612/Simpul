import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { FormField } from '../../form-controls';
import { AssetArt } from '../../asset-art';
import { fmt } from '../../model';
import { captureCableEstimate, cableEstimateNotice } from '../../domain/cable-estimate.js';

const Field = ({ label, value, set, name }) => (
  <FormField
    f={{ key: name, label, type: 'number' }}
    draft={{ [name]: value }}
    data={[]}
    change={(_, v) => set(v)}
  />
);

export default function RouteEditor({ item, devices, floor, save }) {
  const a = devices.find((d) => d.id === item.from);
  const b = devices.find((d) => d.id === item.to);
  const [base, setBase] = useState(item);
  const [points, setPoints] = useState(
    () => item.route3d || (item.route || []).map((p) => [p[0], p[1], 0]),
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const validPoints =
    Array.isArray(points) && points.every((p) => Array.isArray(p) && p.length === 3);
  const candidate = validPoints
    ? captureCableEstimate(
        { ...item, route3d: points, route: points.map((p) => p.slice(0, 2).map(Number)) },
        a,
        b,
        floor,
        'route-3d',
      )
    : null;
  const update = (i, j, v) =>
    setPoints((previous) =>
      previous.map((p, k) => (k === i ? p.map((value, l) => (l === j ? v : value)) : p)),
    );
  const apply = async () => {
    if (!candidate || busy) return;
    setBusy(true);
    setMessage('');
    try {
      await save(
        { ...candidate, route3d: candidate.estimateBasis.points },
        { base, existing: true },
      );
      setMessage('Rute 3D tersimpan. Buka ulang panel untuk menyunting kembali.');
    } catch {
      setMessage('Belum tersimpan; periksa data terbaru sebelum mencoba kembali.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="surface eng-card">
      <div className="eng-heading">
        <AssetArt name="cable" size={56} />
        <div>
          <h3>Jalur kabel 3D</h3>
          <small>Posisi X/Y dalam persen denah; Z dalam meter.</small>
        </div>
      </div>
      <small role="status">{cableEstimateNotice(item, a, b, floor)}</small>
      {!validPoints && (
        <small role="alert">Jalur tersimpan tidak valid. Periksa data sebelum menyunting.</small>
      )}
      {validPoints &&
        points.map((p, i) => (
          <div className="eng-point" key={i}>
            <div className="sectionhead">
              <b>Belokan {i + 1}</b>
              <button
                type="button"
                aria-label={'Hapus belokan ' + (i + 1)}
                disabled={busy}
                onClick={() => setPoints((x) => x.filter((_, j) => j !== i))}
              >
                <Trash2 size={17} />
              </button>
            </div>
            <div className="eng-three">
              {['X (%)', 'Y (%)', 'Z (m)'].map((label, j) => (
                <Field
                  key={j}
                  name={'p' + j}
                  label={label}
                  value={p[j]}
                  set={(v) => update(i, j, v)}
                />
              ))}
            </div>
          </div>
        ))}
      <button
        className="action secondary"
        disabled={!validPoints || busy}
        onClick={() => setPoints((p) => [...p, [a?.x ?? 50, a?.y ?? 50, a?.height ?? 0]])}
      >
        <Plus size={17} /> Tambah belokan 3D
      </button>
      <div className="inner">
        <small>Estimasi 3D (tanpa cadangan)</small>
        <strong>{candidate ? fmt(candidate.estimate) + ' m' : 'Belum bisa dihitung'}</strong>
        <small>Tinggi ujung yang kosong diasumsikan 0 m; bukan panjang terpasang.</small>
      </div>
      <button className="action" disabled={!candidate || busy || base !== item} onClick={apply}>
        Simpan rute 3D
      </button>
      {base !== item && (
        <button
          className="action secondary"
          disabled={busy}
          onClick={() => {
            setBase(item);
            setPoints(item.route3d || (item.route || []).map((p) => [p[0], p[1], 0]));
            setMessage('');
          }}
        >
          Muat ulang jalur tersimpan
        </button>
      )}
      {message && <small role="status">{message}</small>}
    </div>
  );
}
