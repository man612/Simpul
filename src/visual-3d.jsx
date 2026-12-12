import { useRef, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { SceneToolbar, SceneSelection } from './scene-ui';
import { physicalMeters } from './scene-scale';
import { floorDimensions } from './domain/floor-coordinates.js';
import { scaleState } from './domain/floor-frame.js';
import { usePlanReference } from './features/visual/usePlanReference.js';
import { mountType, mountHeight } from './scene-mount';
import { buildScene } from './features/visual/scene/buildScene.js';
import { createEquipmentCache, releaseSceneContents } from './features/visual/scene/resources.js';
import { viewerEquipment } from './scene-mesh.js';
import { createFrameScheduler } from './features/visual/scene/frame-scheduler.js';
import { sameSceneInputs } from './features/visual/scene/scene-inputs.js';
import { createSceneCamera } from './features/visual/scene/camera-controller.js';
import { createScenePainter } from './features/visual/scene/scene-painter.js';
import ScenePins from './features/visual/scene/ScenePins.jsx';
import * as T from 'three';
import { createPointerInteraction } from './features/visual/scene/pointer-interaction.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Box, AlertCircle, Maximize, Minus } from 'lucide-react';
import { assetKey } from './equipment-catalog';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
export default function Visual3D({
  floor,
  rooms,
  devices,
  cables,
  layer,
  selected,
  onSelect,
  onMove,
  onSize,
  onMount,
  expanded,
  onToggleExpand,
}) {
  const host = useRef(null),
    engine = useRef(null),
    pinRefs = useRef(new Map()),
    scaleBar = useRef(null),
    scaleText = useRef(null),
    selectedRef = useRef(selected),
    pinEnabled = useRef(true),
    [pins, setPins] = useState(true),
    [focused, setFocused] = useState(false),
    [isolated, setIsolated] = useState(false),
    beforeFocusPins = useRef(true),
    [view, setView] = useState('iso'),
    [hidden, setHidden] = useState(0),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    selectRef = useRef(onSelect),
    moveRef = useRef(onMove),
    dragMode = useRef(false),
    [drag, setDrag] = useState(false),
    [failed, setFailed] = useState(false),
    [walls, setWalls] = useState(true),
    [routes, setRoutes] = useState(true),
    [planImageResult, setPlanImageResult] = useState(null);
  const reference = usePlanReference(floor);
  const currentImage =
    planImageResult?.id === floor.id &&
    planImageResult.background === floor.background &&
    planImageResult.registration === floor.planRegistration &&
    planImageResult.width === floor.width &&
    planImageResult.height === floor.height;
  const planImageStatus = currentImage ? planImageResult.status : 'pending';
  const verifiedScale =
    scaleState(floor) !== 'unverified' && ['none', 'same-image'].includes(reference);
  selectRef.current = onSelect;
  moveRef.current = onMove;
  selectedRef.current = selected;
  pinEnabled.current = pins;
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    setFailed(false);
    let renderer;
    try {
      renderer = new T.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'low-power',
      });
    } catch {
      setFailed(true);
      return;
    }
    const scene = new T.Scene();
    scene.background = new T.Color(
      document.documentElement.classList.contains('dark') ? '#29343d' : '#e6ebee',
    );
    const camera = new T.OrthographicCamera(-10, 10, 10, -10, 0.1, 500);
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, window.innerWidth < 700 ? 1.15 : 1.4),
    );
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.domElement.setAttribute('aria-label', 'Model ruang 3D interaktif');
    renderer.domElement.style.touchAction = 'none';
    el.appendChild(renderer.domElement);
    const controls = new OrbitControls(camera, renderer.domElement);
    const wheelPage = (e) => {
      if (!(e.ctrlKey || e.metaKey)) e.stopImmediatePropagation();
    };
    renderer.domElement.addEventListener('wheel', wheelPage, { capture: true, passive: true });
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    controls.enableDamping = !reduced.matches;
    controls.dampingFactor = 0.16;
    controls.zoomToCursor = true;
    controls.minPolarAngle = 0.015;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minZoom = 0.4;
    controls.maxZoom = 180;
    controls.enablePan = true;
    controls.enabled = !dragMode.current;
    controls.touches.ONE = T.TOUCH.ROTATE;
    controls.touches.TWO = T.TOUCH.DOLLY_PAN;
    const ambient = new T.HemisphereLight('#ffffff', '#a3a9ad', 1.75);
    scene.add(ambient);
    const light = new T.DirectionalLight('#fff4e7', 2.35);
    light.position.set(-15, 30, 20);
    scene.add(light);
    const fill = new T.DirectionalLight('#c6deff', 1.0);
    fill.position.set(12, 8, -16);
    scene.add(fill);
    const root = new T.Group();
    scene.add(root);
    const dimensions = floorDimensions(floor);
    const w = dimensions?.width ?? 20,
      h = dimensions?.height ?? 14,
      span = Math.max(w, h),
      maxHeight = Math.max(
        2.8,
        ...devices.map(
          (d) => mountHeight(d, mountType(d, assetKey(d))) + physicalMeters(d, assetKey(d)),
        ),
        ...(floor.walls || []).map((w) => Number(w.height) || 2.8),
      ),
      bounds = new T.Box3(
        new T.Vector3(-w / 2, -0.18, -h / 2),
        new T.Vector3(w / 2, maxHeight, h / 2),
      );
    const frames = createFrameScheduler(requestAnimationFrame, cancelAnimationFrame);
    function render() {
      frames.schedule('render', painter.paint);
    }
    const { fit, changed, interactionStart, reset, focus, zoom, animate, getView } =
      createSceneCamera({
        camera,
        controls,
        el,
        renderer,
        bounds,
        span,
        maxHeight,
        frames,
        reduced,
        render,
        getAnchors: () => engine.current?.anchors,
      });
    const painter = createScenePainter({
      renderer,
      scene,
      camera,
      el,
      getEngine: () => engine.current,
      getView,
      scaleBar,
      scaleText,
      selectedRef,
      pinRefs,
      pinEnabled,
      setHidden,
    });
    const { startPinMove, down, dragMove, cancel, up } = createPointerInteraction({
      renderer,
      camera,
      engine,
      dragMode,
      selectRef,
      moveRef,
      render,
      w,
      h,
      getOwnEngine: () => ownEngine,
    });
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    const themeObserver = new MutationObserver(() => {
      scene.background.set(
        document.documentElement.classList.contains('dark') ? '#29343d' : '#e6ebee',
      );
      render();
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    controls.addEventListener('change', changed);
    controls.addEventListener('start', interactionStart);
    engine.current = {
      scene,
      root,
      renderer,
      camera,
      controls,
      render,
      reset,
      focus,
      zoom,
      animate,
      startPinMove,
      dragMove,
      up,
      cancel,
      w,
      h,
      span,
      objects: [],
      deviceGroups: new Map(),
      wallGroup: null,
      routeGroup: null,
      anchors: [],
      equipmentCache: createEquipmentCache(viewerEquipment),
      importedRoots: new Set(),
      sceneInputs: null,
    };
    const ownEngine = engine.current;
    fit();
    reset('iso', false);
    function lost(e) {
      e.preventDefault();
      setFailed(true);
    }
    renderer.domElement.addEventListener('pointerdown', down);
    renderer.domElement.addEventListener('pointerup', up);
    renderer.domElement.addEventListener('pointermove', dragMove);
    renderer.domElement.addEventListener('pointercancel', cancel);
    renderer.domElement.addEventListener('webglcontextlost', lost);
    return () => {
      if (engine.current === ownEngine) engine.current = null;
      frames.close();
      ro.disconnect();
      themeObserver.disconnect();
      painter.close();
      controls.removeEventListener('change', changed);
      controls.removeEventListener('start', interactionStart);
      controls.dispose();
      renderer.domElement.removeEventListener('wheel', wheelPage, true);
      renderer.domElement.removeEventListener('pointerdown', down);
      renderer.domElement.removeEventListener('pointerup', up);
      renderer.domElement.removeEventListener('pointermove', dragMove);
      renderer.domElement.removeEventListener('pointercancel', cancel);
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      releaseSceneContents(ownEngine, true);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [floor.id, floor.width, floor.height]);
  useEffect(() => {
    const e = engine.current;
    if (!e) return;
    const inputs = { floor, rooms, devices, cables };
    if (sameSceneInputs(e.sceneInputs, inputs)) return;
    e.cancel();
    buildScene({
      e,
      host: host.current,
      ...inputs,
      selected,
      walls,
      routes,
      isCurrent: (current) => engine.current === current,
      onPlanImageStatus: (status) =>
        setPlanImageResult({
          id: floor.id,
          background: floor.background,
          registration: floor.planRegistration,
          width: floor.width,
          height: floor.height,
          status,
        }),
    });
    e.sceneInputs = inputs;
  }, [floor, rooms, devices, cables]);
  useEffect(() => {
    const e = engine.current;
    if (!e) return;
    const wg = e.wallGroup,
      rg = e.routeGroup;
    if (!wg || !rg) return;
    const from = wg.scale.y,
      to = walls ? 1 : 0.025;
    const lines = [];
    rg.traverse((m) => {
      if (m.material && !Array.isArray(m.material)) {
        m.material.transparent = true;
        lines.push({
          m: m.material,
          from: m.material.opacity,
          target: routes ? (m.material.userData.baseOpacity ?? m.material.opacity ?? 0.42) : 0,
        });
        if (m.material.userData.baseOpacity == null)
          m.material.userData.baseOpacity = m.material.opacity;
      }
    });
    if (walls) wg.visible = true;
    if (routes) rg.visible = true;
    e.animate(
      (k) => {
        wg.scale.y = T.MathUtils.lerp(from, to, k);
        for (const l of lines) l.m.opacity = T.MathUtils.lerp(l.from, l.target, k);
        if (k === 1) {
          wg.visible = walls;
          rg.visible = routes;
        }
      },
      230,
      'visual',
    );
  }, [walls, routes]);
  useEffect(() => {
    const e = engine.current;
    if (!e) return;
    for (const [id, g] of e.deviceGroups)
      g.visible =
        (layer === 'all' || g.userData.system === layer) && (!isolated || id === selected);
    for (const [id, g] of e.guides || []) g.visible = id === selected && !focused;
    for (const line of e.routeGroup?.children || []) {
      const u = line.userData,
        active = u.id === selected || u.from === selected || u.to === selected;
      line.visible = (layer === 'all' || u.system === layer || active) && (!isolated || active);
      const opacity = active ? 0.95 : selected ? 0.12 : 0.42;
      line.material.userData.baseOpacity = opacity;
      line.material.opacity = opacity;
    }
    e.render();
  }, [pins, drag, isolated, selected, layer, focused, floor, rooms, devices, cables]);
  useEffect(() => {
    if (focused && selected) engine.current?.focus(selected);
    if (!selected && isolated) setIsolated(false);
  }, [focused, selected]);
  const available = devices.filter(
      (d) => (layer === 'all' || d.system === layer) && d.x != null && d.y != null,
    ),
    current = available.find((d) => d.id === selected);
  function setAngle(k) {
    setView(k);
    if (focused) {
      setPins(beforeFocusPins.current);
      setFocused(false);
      setIsolated(false);
    }
    engine.current?.reset(k);
  }
  function focusSelected() {
    if (!selected) return;
    if (!focused) beforeFocusPins.current = pins;
    setFocused(true);
    setPins(false);
    if (focused) engine.current?.focus(selected);
  }
  async function exportScene() {
    const e = engine.current;
    if (!e || busy) return;
    setBusy(true);
    setNotice('');
    try {
      const glb = await new GLTFExporter().parseAsync(e.root, { binary: true, onlyVisible: true });
      const url = URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' })),
        a = document.createElement('a');
      a.href = url;
      a.download = floor.name + '.glb';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice('Model berhasil diekspor');
    } catch {
      setNotice('Ekspor model gagal');
    } finally {
      setBusy(false);
    }
  }
  return (
    <motion.section
      className="v-3d-shell"
      initial={{ opacity: 0, y: 5 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
    >
      <div className="scene-head">
        <div>
          <small>RUANG VISUAL</small>
          <h3>{floor.name}</h3>
        </div>
        <div className="scene-head-actions">
          <span className="scene-count">
            <Box size={15} /> {available.length} perangkat
          </span>
          <motion.button
            className="scene-expand"
            type="button"
            aria-label={expanded ? 'Kecilkan viewer' : 'Perluas viewer'}
            title={expanded ? 'Kecilkan viewer' : 'Perluas viewer'}
            whileTap={{ scale: 0.9 }}
            onClick={onToggleExpand}
          >
            {expanded ? <Minus size={17} /> : <Maximize size={17} />}
          </motion.button>
        </div>
      </div>
      <div className="v-3d scene-canvas" ref={host}>
        <div className="scene-overlay">
          <span className="scene-badge">
            <Box size={13} /> {focused ? 'Fokus perangkat' : 'Model referensi'}
          </span>
          <span className="scene-badge">
            {floorDimensions(floor)
              ? `${floor.width} × ${floor.height} m · ${verifiedScale ? 'referensi' : 'belum diverifikasi'}`
              : 'Ilustrasi tanpa ukuran terverifikasi'}
          </span>
          {floor.planRegistration && (
            <span className="scene-badge">
              {planImageStatus === 'registered'
                ? 'Gambar selaras 2D/3D'
                : planImageStatus === 'pending'
                  ? 'Memeriksa penyelarasan gambar…'
                  : planImageStatus === 'unavailable'
                    ? 'Gambar tidak dapat dimuat'
                    : 'Gambar tanpa penyelarasan'}
            </span>
          )}
        </div>
        <div
          className="scene-scale-bar"
          title="Skala bidang pandang ortografis, bukan ukuran proyeksi lantai"
        >
          <span ref={scaleText}>1 m</span>
          <i ref={scaleBar} />
        </div>
        <ScenePins
          available={available}
          pinRefs={pinRefs}
          selected={selected}
          drag={drag}
          engine={engine}
          onSelect={onSelect}
        />
        {failed && (
          <div className="v-3d-fallback">
            <AlertCircle size={30} />
            <b>3D tidak tersedia di perangkat ini</b>
            <small>Gunakan tab Denah untuk data yang sama.</small>
          </div>
        )}
        <AnimatePresence>
          {drag && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              className="scene-mode-hint"
            >
              Seret penanda atau model untuk memindahkan posisi
            </motion.div>
          )}
        </AnimatePresence>
        <div className="scene-axis" aria-hidden="true">
          <span>Y</span>
          <svg viewBox="0 0 40 36">
            <path d="M20 16 V3" stroke="#568c65" strokeWidth="2" />
            <path d="M20 16 L35 26" stroke="#b66658" strokeWidth="2" />
            <path d="M20 16 L5 26" stroke="#537eaa" strokeWidth="2" />
            <circle cx="20" cy="16" r="2" fill="#64748b" />
          </svg>
        </div>
      </div>
      <SceneToolbar
        walls={walls}
        routes={routes}
        pins={pins}
        drag={drag}
        onWalls={() => setWalls((v) => !v)}
        onRoutes={() => setRoutes((v) => !v)}
        onPins={() => setPins((v) => !v)}
        onDrag={() => {
          setDrag((v) => {
            dragMode.current = !v;
            if (engine.current) engine.current.controls.enabled = v;
            return !v;
          });
        }}
        onExport={exportScene}
        view={view}
        onView={setAngle}
        onFocus={focusSelected}
        onReset={() => setAngle('iso')}
        onZoom={(m) => engine.current?.zoom(m)}
        selected={current}
        failed={failed}
        busy={busy}
      />
      <SceneSelection
        devices={available}
        selected={selected}
        onSelect={onSelect}
        onFocus={focusSelected}
        isolated={isolated}
        onIsolate={() => setIsolated((v) => !v)}
        onSize={onSize}
        onMount={onMount}
        floor={floor}
        rooms={rooms}
        hidden={pins ? hidden : 0}
      />
      {notice && (
        <motion.small initial={{ opacity: 0 }} animate={{ opacity: 1 }} role="status">
          {notice}
        </motion.small>
      )}
      <div className="scene-caption">
        <span>Geser untuk putar · cubit / Ctrl + scroll untuk zoom.</span>
        <span>Dudukan dan ukuran bawaan adalah referensi; cocokkan dengan kondisi lapangan.</span>
      </div>
    </motion.section>
  );
}
