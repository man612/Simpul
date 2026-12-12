import React, { lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Plus, Maximize, Map as MapIcon, Layers, Building2, Pencil, X } from 'lucide-react';
import { kinds, fmt, money, kindLabel } from '../../model.js';
import { ChipRail, ease } from '../../motion-system';
import AnimatedSelect from '../../AnimatedSelect';
import { exportFile } from '../../store.js';
import { AssetArt } from '../../asset-art';
import { RackElevation } from '../../engineering';
import { useVisualWorkspace } from './useVisualWorkspace.js';
import { cableEstimateSummary } from '../../domain/cable-estimate.js';
import WorkspaceInspector from './WorkspaceInspector.jsx';
import { Stat, short, press } from './presentation.jsx';
import Plan from './Plan.jsx';
import Topology from './Topology.jsx';
import Rack from './Rack.jsx';
import RecordBrowser from './WorkspaceDocuments.jsx';

const Scene3D = lazy(() => import('../../visual-3d'));

export function VisualWorkspace({
  project,
  scope,
  create,
  save,
  openDetail,
  editProject,
  editMap,
  notify,
  initialFloor = '',
  initialView = 'plan',
  initialLayer = 'all',
}) {
  const {
    index,
    floors,
    f,
    allDevices,
    devices,
    cables,
    ports,
    rooms,
    roomGeometry,
    item,
    related,
    activeSystems,
    alerts,
    view,
    layer,
    selected,
    mode,
    recordKind,
    corner,
    immersive,
    wallId,
    setLayer,
    setSelected,
    setMode,
    setRecordKind,
    setCorner,
    setImmersive,
    setWallId,
    select,
    setFloor,
    changeView,
    place,
  } = useVisualWorkspace({
    project,
    scope,
    create,
    save,
    notify,
    initialFloor,
    initialView,
    initialLayer,
  });
  const estimateSummary =
    view === 'data' ? cableEstimateSummary(cables, (id) => index.byId.get(id)) : null;
  const report = () => {
    const rows = scope.map((r) =>
      [kindLabel(r.kind), r.name, r.status || '', r.system || '', r.notes || '']
        .map((x) => '"' + String(x).replaceAll('"', '""') + '"')
        .join(','),
    );
    exportFile(
      'simpul-laporan.csv',
      'Jenis,Nama,Status,Sistem,Catatan\n' + rows.join('\n'),
      'text/csv',
    );
  };
  return (
    <div className={'v-workspace workspace-view-' + view + ' ' + (immersive ? 'v-immersive' : '')}>
      <div className="v-work-title">
        <div>
          <small>{project.demoDataset ? 'PROYEK SIMULASI' : 'RUANG KERJA'}</small>
          <h2>{short(project.name)}</h2>
          <p>
            {project.client || 'Lokasi kerja'} · {project.status}
          </p>
        </div>
        <div className="v-title-actions">
          <button
            className="v-icon"
            aria-label={immersive ? 'Keluar layar fokus' : 'Layar fokus'}
            onClick={() => setImmersive((v) => !v)}
          >
            {immersive ? <X size={19} /> : <Maximize size={19} />}
          </button>
          <button className="v-icon" aria-label="Sunting proyek" onClick={editProject}>
            <Pencil size={19} />
          </button>
        </div>
      </div>
      <div className="v-stats">
        <Stat label="Perangkat" value={allDevices.length} />
        <Stat label="Kabel" value={cables.length} />
        <Stat label="Gangguan" value={alerts.length} />
      </div>
      <div className="v-tabs">
        <ChipRail
          options={[
            ['plan', 'Denah'],
            ['3d', 'Model 3D'],
            ['network', 'Koneksi'],
            ['rack', 'Panel'],
            ['data', 'Dokumen'],
          ]}
          value={view}
          onChange={changeView}
        />
      </div>
      {view !== 'data' && (
        <>
          <div className="v-floor-row">
            <AnimatedSelect
              label="Lantai / lokasi"
              value={f?.id || ''}
              onChange={setFloor}
              options={floors.map((r) => ({
                value: r.id,
                label: r.name,
                description: index.byId.get(r.siteId)?.name,
              }))}
            />
            <button className="v-icon" aria-label="Tambah lantai" onClick={() => create('floor')}>
              <Plus size={21} />
            </button>
          </div>
          {(view === 'plan' || view === '3d' || view === 'network') && (
            <ChipRail
              options={[['all', 'Semua sistem'], ...activeSystems.map((s) => [s[0], s[1]])]}
              value={layer}
              onChange={(l) => {
                setLayer(l);
                setSelected('');
              }}
            />
          )}
        </>
      )}
      <div className={'workspace-body ' + (view === 'data' ? 'document-mode' : '')}>
        <div className="workspace-main">
          {!f && view !== 'data' ? (
            <div className="empty">
              <MapIcon size={32} />
              <b>Belum ada denah</b>
              <button className="action" onClick={() => create('floor')}>
                Buat lantai
              </button>
            </div>
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={view}
                className="v-scene"
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                transition={{ duration: 0.17, ease }}
              >
                {view === 'plan' ? (
                  <>
                    <Plan
                      f={f}
                      rooms={rooms}
                      corner={corner}
                      wallId={wallId}
                      onWall={(id) => {
                        setWallId(id);
                        setSelected('');
                      }}
                      devices={devices}
                      cables={cables}
                      selected={selected}
                      onSelect={select}
                      onPlace={place}
                      mode={mode}
                      layer={layer}
                    />
                    <div className="v-canvas-actions">
                      <button
                        className={mode === 'place' ? 'active' : ''}
                        onClick={() => setMode((m) => (m === 'place' ? 'view' : 'place'))}
                      >
                        <Plus size={17} /> {mode === 'place' ? 'Batal' : 'Titik baru'}
                      </button>
                      <button
                        className={mode === 'room' ? 'active' : ''}
                        onClick={() => {
                          setMode((m) => (m === 'room' ? 'view' : 'room'));
                          setCorner(null);
                        }}
                      >
                        <Building2 size={16} /> {mode === 'room' ? 'Batal' : 'Ruang baru'}
                      </button>
                      <button
                        className={mode === 'wall' ? 'active' : ''}
                        onClick={() => {
                          setMode((m) => (m === 'wall' ? 'view' : 'wall'));
                          setCorner(null);
                        }}
                      >
                        <Layers size={16} /> {mode === 'wall' ? 'Batal' : 'Dinding'}
                      </button>
                      <button onClick={() => editMap(f.id)}>
                        <Pencil size={16} /> Rute
                      </button>
                    </div>
                    <small className="muted">
                      {mode === 'place'
                        ? 'Ketuk area kosong untuk mencatat titik.'
                        : mode === 'room'
                          ? corner
                            ? 'Ketuk sudut kedua untuk membentuk ruang.'
                            : 'Ketuk sudut pertama ruang pada denah.'
                          : mode === 'wall'
                            ? corner
                              ? 'Ketuk ujung dinding kedua.'
                              : 'Ketuk ujung awal dinding.'
                            : mode === 'move'
                              ? 'Ketuk posisi baru perangkat.'
                              : mode === 'connect'
                                ? 'Ketuk perangkat tujuan untuk membuat kabel.'
                                : 'Geser, cubit untuk zoom, atau ketuk perangkat.'}
                    </small>
                  </>
                ) : view === '3d' ? (
                  <Suspense fallback={<div className="v-loading">Memuat model 3D…</div>}>
                    <Scene3D
                      expanded={immersive}
                      onToggleExpand={() => setImmersive((v) => !v)}
                      floor={f}
                      rooms={roomGeometry}
                      devices={devices}
                      cables={cables}
                      layer={layer}
                      selected={selected}
                      onSelect={select}
                      onMount={async (id, patch) => {
                        const d = devices.find((r) => r.id === id);
                        if (d) await save({ ...d, ...patch });
                      }}
                      onSize={async (id, physicalSizeM) => {
                        const d = devices.find((r) => r.id === id);
                        if (d) await save({ ...d, physicalSizeM });
                      }}
                      onMove={async (id, x, y) => {
                        const d = devices.find((r) => r.id === id);
                        if (d) await save({ ...d, x, y });
                      }}
                    />
                  </Suspense>
                ) : view === 'network' ? (
                  <Topology
                    devices={devices}
                    cables={cables}
                    selected={selected}
                    onSelect={select}
                    layer={layer}
                  />
                ) : view === 'rack' ? (
                  <>
                    <Rack
                      devices={devices}
                      ports={ports}
                      cables={cables}
                      selected={selected}
                      onSelect={select}
                    />
                    <RackElevation
                      key={f.id}
                      floor={f}
                      devices={devices}
                      save={save}
                      onSelect={select}
                    />
                  </>
                ) : (
                  <>
                    <div className="v-costs">
                      <Stat
                        label="Estimasi tercatat + cadangan"
                        value={fmt(index.cableEstimate) + ' m'}
                      />
                      <Stat label="Total RAB" value={money(index.expenseTotal)} />
                    </div>
                    {estimateSummary && estimateSummary.current !== cables.length && (
                      <p className="muted" role="status">
                        Total di atas belum terverifikasi: {estimateSummary.review} perlu diperiksa,{' '}
                        {estimateSummary.unbound} tanpa dasar hitung, {estimateSummary.unknown}{' '}
                        belum diketahui. Nilai lama tetap dipertahankan.
                      </p>
                    )}
                    <div className="v-doc-grid">
                      {Object.entries(kinds)
                        .filter(([k]) => k !== 'project')
                        .map(([k, [n, C]]) => (
                          <motion.button
                            key={k}
                            whileTap={press}
                            className={recordKind === k ? 'chosen' : ''}
                            onClick={() => setRecordKind(k)}
                          >
                            <AssetArt record={{ kind: k }} size={48} />
                            <b>{n}</b>
                            <small>{index.count(k)}</small>
                          </motion.button>
                        ))}
                    </div>
                    <RecordBrowser
                      records={index.recordsOf(recordKind)}
                      onOpen={openDetail}
                      create={create}
                      kind={recordKind}
                    />
                    <button className="action secondary" onClick={report}>
                      Ekspor laporan CSV
                    </button>
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </div>
        <WorkspaceInspector
          {...{
            view,
            f,
            wallId,
            setWallId,
            save,
            item,
            index,
            setSelected,
            related,
            openDetail,
            create,
            setMode,
            mode,
            devices,
            alerts,
          }}
        />
      </div>
    </div>
  );
}
