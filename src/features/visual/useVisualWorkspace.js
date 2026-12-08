import { useMemo, useState } from 'react';
import { systems, uid } from '../../model.js';
import { indexVisualScope } from '../../domain/records/visual-index.js';
import { geometryRooms, roomAt, roomRectangle, roomArea } from '../../domain/plan-geometry.js';
import { selectionHaptic } from '../../native/haptics';

// Feature-local interaction state. Derived record collections remain sourced
// from scope; no duplicated persistent record state or new global store.
export function useVisualWorkspace({ project, scope, create, save, notify, initialFloor, initialView, initialLayer }) {
  const index = useMemo(() => indexVisualScope(scope), [scope]);
  const { floors, allDevices, cables, ports, alerts } = index;
  const [fid, setFid] = useState(initialFloor || floors[0]?.id || '');
  const [view, setView] = useState(initialView);
  const [layer, setLayer] = useState(initialLayer);
  const [selected, setSelected] = useState('');
  const [mode, setMode] = useState('view');
  const [recordKind, setRecordKind] = useState('device');
  const [corner, setCorner] = useState(null);
  const [immersive, setImmersive] = useState(false);
  const [wallId, setWallId] = useState('');

  const f = floors.find(x => x.id === fid) || floors[0];
  const devices = index.devicesAt(f?.id);
  const rooms = index.roomsAt(f?.id);
  const roomGeometry = useMemo(() => geometryRooms(f, rooms), [f, rooms]);
  const item = index.byId.get(selected);
  const related = item ? index.relatedTo(item.id) : [];
  const activeSystems = useMemo(() => {
    const present = new Set(devices.map(d => d.system));
    return systems.filter(s => present.has(s[0]));
  }, [devices]);

  function select(id) {
    selectionHaptic();
    if (mode === 'connect' && item?.kind === 'device' && id !== item.id &&
        index.byId.get(id)?.kind === 'device') {
      create('cable', { projectId: project.id, system: item.system, from: item.id, to: id });
      setMode('view');
      return;
    }
    setSelected(id);
    setMode('view');
  }

  function setFloor(id) {
    setFid(id);
    setSelected('');
    setLayer('all');
    setMode('view');
    setCorner(null);
  }

  function changeView(next) {
    setView(next);
    setMode('view');
    setCorner(null);
  }

  async function place(x, y) {
    if (mode === 'wall') {
      if (!corner) { setCorner({ x, y }); return; }
      if (Math.hypot(x - corner.x, y - corner.y) < 1) {
        notify('Dinding terlalu pendek');
        return;
      }
      const w = { id: uid(), a: [corner.x, corner.y], b: [x, y], height: 2.8, thickness: .15, openings: [] };
      try {
        await save({ ...f, walls: [...(f.walls || []), w] });
        setWallId(w.id);
        setCorner(null);
        setMode('view');
      } catch { notify('Dinding belum tersimpan'); }
      return;
    }
    if (mode === 'room') {
      if (!corner) { setCorner({ x, y }); return; }
      const bounds = roomRectangle(corner, x, y);
      if (bounds[2] < 3 || bounds[3] < 3) {
        notify('Pilih sudut yang lebih berjauhan');
        return;
      }
      create('room', { projectId: project.id, floorId: f.id, bounds, area: roomArea(bounds, f) });
      setCorner(null);
    } else if (mode === 'move' && item?.kind === 'device') {
      try { await save({ ...item, x, y }); }
      catch { notify('Posisi belum tersimpan'); return; }
    } else {
      const room = roomAt(roomGeometry, x, y);
      create('device', {
        projectId: project.id, siteId: f?.siteId, floorId: f?.id,
        roomId: room?.id || '', x, y, ...(layer === 'all' ? {} : { system: layer }),
      });
    }
    setMode('view');
  }

  return {
    index, floors, f, allDevices, devices, cables, ports, rooms, roomGeometry, item, related, activeSystems, alerts,
    view, layer, selected, mode, recordKind, corner, immersive, wallId,
    setLayer, setSelected, setMode, setRecordKind, setCorner, setImmersive, setWallId,
    select, setFloor, changeView, place,
  };
}
