import React, { useState, useEffect, useRef, useLayoutEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import * as I from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { useMouseScroll } from '../mouse-scroll';
import { indexContext } from '../context-model';
import { useWorkspace } from '../workspace';
import { prepareRecord } from '../form-logic';
import { assertEditorBase } from '../features/records/editor-draft.js';
import { uid } from '../model';
import { AnimatedDock, ThemeIcon, ease } from '../motion-system';
import MIconBtn from '../mobile/components/MIconBtn';
import MGlassBar from '../mobile/components/MGlassBar';
import { SyncPill } from '../form-controls';
import { closeTopOverlay } from '../mobile/overlayStack';
import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import WorkspacePages from './WorkspacePages';
import WorkspaceOverlays from './WorkspaceOverlays';
import { useActions } from './useActions';
const nav = [
  ['home', 'Beranda', I.House],
  ['projects', 'Proyek', I.Folder],
  ['tools', 'Alat', I.Wrench],
  ['library', 'Pustaka', I.BookOpen],
  ['more', 'Lainnya', I.Menu],
];
function LegacyWorkspace({ notify, children }) {
  return children(useWorkspace(notify));
}

export default function App({ Workspace = LegacyWorkspace }) {
  const [toast, setToast] = useState('');
  const toastTimer = useRef(null);
  const notify = useCallback((message) => {
    clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(''), 3500);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);
  return (
    <Workspace notify={notify}>
      {(workspace) => <WorkspaceView {...{ workspace, notify, toast }} />}
    </Workspace>
  );
}

function WorkspaceView({ workspace, notify, toast }) {
  useMouseScroll();
  const [page, setPage] = useState('home'),
    [project, setProject] = useState(''),
    [locationId, setLocationId] = useState(''),
    [browseMode, setBrowseMode] = useState('projects'),
    [recentId, setRecentId] = useState(() => localStorage.getItem('simpul-recent-project') || ''),
    [startFloor, setStartFloor] = useState(''),
    [startView, setStartView] = useState('plan'),
    [startLayer, setStartLayer] = useState('all'),
    [returnLocation, setReturnLocation] = useState(''),
    [locationFromProject, setLocationFromProject] = useState(''),
    [toolProject, setToolProject] = useState(''),
    [filter, setFilter] = useState('all'),
    [query, setQuery] = useState(''),
    [editor, setEditorValue] = useState(null),
    [draftRecovery, setDraftRecovery] = useState(null),
    [editorKey, setEditorKey] = useState(''),
    [detail, setDetail] = useState(null),
    [modal, setModal] = useState(''),
    [dark, setDark] = useState(localStorage.getItem('simpul-theme') === 'dark'),
    [floor, setFloor] = useState(''),
    [tool, setTool] = useState('kabel'),
    [deleteId, setDeleteId] = useState(''),
    [showEditor, setShowEditor] = useState(false);
  useEffect(() => {
    if (editor) {
      setShowEditor(true);
      return;
    }
    const t = setTimeout(() => setShowEditor(false), 340);
    return () => clearTimeout(t);
  }, [editor]);
  const editorMemory = useRef(null),
    recoveryMemory = useRef(null),
    keyMemory = useRef(''),
    detailMemory = useRef(null);
  function setEditor(value) {
    setDraftRecovery(null);
    if (value) setEditorKey(crypto.randomUUID());
    setEditorValue(value);
  }
  function resumeDraft(entry) {
    if (!ready) {
      notify('Penyimpanan belum siap');
      return;
    }
    setModal('');
    setDraftRecovery(entry);
    setEditorKey(crypto.randomUUID());
    setEditorValue(entry.value.base);
  }
  const { ws, ready, status, saving, mutate, sync, resolve } = workspace;
  if (editor) {
    editorMemory.current = editor;
    recoveryMemory.current = draftRecovery;
    keyMemory.current = editorKey;
  }
  const data = ws.data;
  const idx = React.useMemo(() => indexContext(data), [data]);
  const current = idx.by.get(project);
  const active = idx.by.get(detail);
  if (active) detailMemory.current = active;
  const displayedDetail = active || detailMemory.current;
  const by = (id) => idx.by.get(id);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('simpul-theme', dark ? 'dark' : 'light');
  }, [dark]);
  async function save(r, expectation) {
    if (ws.conflicts?.some((c) => c.id === r.id)) {
      notify('Selesaikan konflik data ini di Lainnya terlebih dahulu');
      throw Error('Konflik belum diselesaikan');
    }
    await mutate((d) => {
      if (expectation) {
        assertEditorBase(d, r, expectation);
      }
      return [
        ...d.filter((x) => x.id !== r.id),
        { ...prepareRecord(r, d), updatedAt: new Date().toISOString() },
      ];
    });
    if (!expectation?.keepEditor) setEditor(null);
    notify('Tersimpan di perangkat');
    return true;
  }
  async function saveMany(records) {
    await mutate((d) => [
      ...d,
      ...records.map((r) => ({ ...r, updatedAt: new Date().toISOString() })),
    ]);
    notify(records.length + ' port tersimpan di perangkat');
  }
  function create(kind, extra = {}) {
    if (!ready) {
      notify('Penyimpanan belum siap');
      return;
    }
    setModal('');
    setEditor({
      id: uid(),
      kind,
      name: '',
      status: 'Rencana',
      projectId: ['project', 'location'].includes(kind)
        ? ''
        : ['workspace', 'map', 'projectOverview'].includes(page)
          ? project
          : '',
      ...(kind === 'site' &&
      ['workspace', 'map', 'projectOverview'].includes(page) &&
      current?.locationId
        ? { locationId: current.locationId }
        : {}),
      ...extra,
    });
  }
  function go(p) {
    if (p !== page) window.scrollTo({ top: 0, behavior: 'instant' });
    setPage(p);
    setQuery('');
    setFilter('all');
    setDetail(null);
  }
  function remember(id) {
    setProject(id);
    setRecentId(id);
    localStorage.setItem('simpul-recent-project', id);
  }
  function openProject(id, fromLocation = '') {
    remember(id);
    setReturnLocation(fromLocation);
    go('projectOverview');
  }
  function openWorkspace(id, fid = '', fromLocation = '', view = 'plan', layer = 'all') {
    remember(id);
    setStartFloor(fid);
    setStartView(view);
    setStartLayer(layer);
    if (fromLocation) setReturnLocation(fromLocation);
    go('workspace');
  }
  function openLocation(id, fromProject = '') {
    setLocationId(id);
    setLocationFromProject(fromProject);
    go('locationOverview');
  }
  function openBrowse(mode) {
    setBrowseMode(mode);
    go('projects');
  }
  function openTools(pid = '') {
    setToolProject(pid);
    go('tools');
  }
  function dockGo(p) {
    if (p === 'tools') setToolProject('');
    if (p === 'projects') setBrowseMode('projects');
    go(p);
  }
  async function remove(id) {
    if (ws.conflicts?.some((c) => c.id === id)) {
      notify('Selesaikan konflik data ini terlebih dahulu');
      return;
    }
    if (
      data.some((r) => r.id !== id && Object.entries(r).some(([k, v]) => k !== 'id' && v === id))
    ) {
      notify('Masih dirujuk oleh data lain. Lepaskan hubungan dulu.');
      setDeleteId('');
      return;
    }
    try {
      await mutate((d) => d.filter((r) => r.id !== id));
      setDeleteId('');
      setDetail(null);
      notify('Dihapus dari perangkat');
    } catch {}
  }
  const scope = React.useMemo(
    () => (project ? idx.rows.get(project) || [] : data.slice()),
    [idx, data, project],
  );
  function back() {
    if (closeTopOverlay()) return;
    if (page === 'map') {
      // Saving a floor may reorder workspace records. Return to the actual edited ID.
      setStartFloor(floor);
      go('workspace');
    } else if (page === 'workspace') go('projectOverview');
    else if (page === 'projectOverview') {
      if (returnLocation) {
        openLocation(returnLocation);
        setReturnLocation('');
      } else go('projects');
    } else if (page === 'locationOverview') {
      if (locationFromProject) openProject(locationFromProject);
      else go('projects');
    } else if (page === 'tools' && toolProject) {
      setToolProject('');
      go('projectOverview');
    } else go('home');
  }
  const backRef = useRef(back);
  backRef.current = back;
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let disposed = false,
      handle;
    NativeApp.addListener('backButton', () => backRef.current())
      .then((h) => {
        if (disposed) h.remove();
        else handle = h;
      })
      .catch(() => {});
    return () => {
      disposed = true;
      handle?.remove();
    };
  }, []);
  const A = useActions({
    openProject,
    openLocation,
    openBrowse,
    create,
    setDetail,
    go,
    setBrowseMode,
    openWorkspace,
    setEditor,
    resumeDraft,
    openTools,
    save,
    setFloor,
    notify,
    setTool,
    sync,
    resolve,
    mutate,
    setDark,
    setFilter,
    setQuery,
    setToolProject,
    setModal,
    by,
    saveMany,
    setDeleteId,
    remove,
  });
  return (
    <MotionConfig reducedMotion="user">
      <div className={'m-root app page-' + page}>
        <header className="header">
          <MGlassBar floating={false} className="glassbar">
            <MIconBtn ariaLabel="Kembali" onClick={back}>
              <span className="theme-icon">
                <AnimatePresence initial={false} mode="popLayout">
                  <motion.span
                    key={page === 'home' ? 'brand' : 'back'}
                    initial={{ opacity: 0, x: 4, scale: 0.85 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={{ opacity: 0, x: -4, scale: 0.85 }}
                    transition={{ duration: 0.18, ease }}
                  >
                    {page === 'home' ? <I.GitMerge /> : <I.ArrowLeft />}
                  </motion.span>
                </AnimatePresence>
              </span>
            </MIconBtn>
            <b>
              Simpul<span className="brand-dot">.</span>
            </b>
            <div className="header-right">
              <SyncPill
                status={status}
                dirty={ws.dirty}
                conflicts={ws.conflicts?.length || 0}
                onClick={() => go('more')}
              />
              <MIconBtn ariaLabel="Cari" onClick={() => go('all')}>
                <I.Search size={20} />
              </MIconBtn>
              <MIconBtn ariaLabel="Tema" onClick={() => setDark(!dark)}>
                <ThemeIcon dark={dark} Sun={I.Sun} Moon={I.Moon} />
              </MIconBtn>
            </div>
          </MGlassBar>
        </header>
        <WorkspacePages
          {...{
            page,
            current,
            idx,
            data,
            recentId,
            browseMode,
            locationId,
            startFloor,
            startView,
            startLayer,
            scope,
            filter,
            query,
            floor,
            toolProject,
            tool,
            status,
            ws,
            dark,
            A,
          }}
        />
        <AnimatedDock nav={nav} page={page} onChange={dockGo} />
        <WorkspaceOverlays
          {...{
            modal,
            editor,
            showEditor,
            editorMemory,
            recoveryMemory,
            keyMemory,
            active,
            displayedDetail,
            deleteId,
            data,
            saving,
            A,
          }}
        />
        <AnimatePresence>
          {toast && (
            <motion.div
              className="toast"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
