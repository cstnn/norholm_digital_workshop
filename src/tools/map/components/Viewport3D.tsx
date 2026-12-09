import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { fitPerspectiveBounds } from '../../../cameraFit';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildMapAssembly, type MapSceneAssembly } from '../lib/geometryBuilder';
import {
  FRAME_FINISHES,
  type CameraPreset,
  type DimensionsConfig,
  type FrameConfig,
  type LayerStyleConfig,
  type ModelStats,
  type NormalizedMapData,
} from '../types/map';

export interface Viewport3DHandle {
  setCameraPreset: (preset: CameraPreset) => void;
  capturePng: () => string | null;
  getAssembly: () => MapSceneAssembly | null;
}

interface Viewport3DProps {
  mapData: NormalizedMapData;
  dimensions: DimensionsConfig;
  layers: LayerStyleConfig;
  frame: FrameConfig;
  onStatsChange: (stats: ModelStats) => void;
  onSelectLayer?: (layer: 'buildings' | 'roads' | 'water' | 'parks' | 'base') => void;
}

const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 126);
  grad.addColorStop(0, 'rgba(15, 17, 21, 0.42)');
  grad.addColorStop(0.55, 'rgba(15, 17, 21, 0.18)');
  grad.addColorStop(1, 'rgba(15, 17, 21, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

type ExplodeFrameMode = 'rear' | 'front-tray' | 'none';

function applyExplodeOffsets(asm: MapSceneAssembly, e: number, frameMode: ExplodeFrameMode) {
  if (frameMode === 'rear') {
    asm.groups.backplate.position.y = -22 * e;
    asm.groups.restFoot.position.y = -22 * e;
    asm.groups.base.position.y = 0;
    asm.groups.contours.position.y = 8 * e;
    asm.groups.water.position.y = 14 * e;
    asm.groups.parks.position.y = 22 * e;
    asm.groups.roads.position.y = 30 * e;
    asm.groups.buildings.position.y = 40 * e;
    asm.groups.frame.position.y = 52 * e;
    asm.groups.emblems.position.y = 52 * e;
    asm.groups.nameplate.position.y = 64 * e;
  } else if (frameMode === 'front-tray') {
    asm.groups.restFoot.position.y = -32 * e;
    asm.groups.frame.position.y = -18 * e;
    asm.groups.emblems.position.y = -18 * e;
    asm.groups.nameplate.position.y = -6 * e;
    asm.groups.backplate.position.y = 0;
    asm.groups.base.position.y = 0;
    asm.groups.contours.position.y = 8 * e;
    asm.groups.water.position.y = 14 * e;
    asm.groups.parks.position.y = 22 * e;
    asm.groups.roads.position.y = 30 * e;
    asm.groups.buildings.position.y = 42 * e;
  } else {
    asm.groups.backplate.position.y = -16 * e;
    asm.groups.restFoot.position.y = -16 * e;
    asm.groups.frame.position.y = 0;
    asm.groups.base.position.y = 0;
    asm.groups.contours.position.y = 8 * e;
    asm.groups.water.position.y = 14 * e;
    asm.groups.parks.position.y = 22 * e;
    asm.groups.roads.position.y = 30 * e;
    asm.groups.buildings.position.y = 42 * e;
    asm.groups.nameplate.position.y = 0;
    asm.groups.emblems.position.y = 0;
  }
}

export const Viewport3D = forwardRef<Viewport3DHandle, Viewport3DProps>(function Viewport3D(
  { mapData, dimensions, layers, frame, onStatsChange, onSelectLayer },
  ref,
) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [stageBackground, setStageBackground] = useState<'graphite'|'light'|'forest'>('graphite');

  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const manualCameraRef = useRef(false);
  const lastFitSizeRef = useRef('');
  const fitMap = () => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const element = mountRef.current;
    const assembly = assemblyRef.current;
    if (!camera || !controls || !element || !assembly) return;
    camTransitionRef.current.active = false;
    assembly.root.updateMatrixWorld(true);
    fitPerspectiveBounds(camera, controls, new THREE.Box3().setFromObject(assembly.root),
      { width: element.clientWidth, height: element.clientHeight },
      { padding: .10, bottomReservePx: 42, minDistance: 80 });
    requestRenderRef.current();
  };
  const assemblyRef = useRef<MapSceneAssembly | null>(null);
  const shadowPlaneRef = useRef<THREE.Mesh | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const targetExplodeRef = useRef<number>(dimensions.explodeFactor);
  const currentExplodeRef = useRef<number>(dimensions.explodeFactor);
  const explodeFrameModeRef = useRef<ExplodeFrameMode>('none');
  const camTransitionRef = useRef<{ active: boolean; pos: THREE.Vector3; look: THREE.Vector3 }>({
    active: false,
    pos: new THREE.Vector3(210, 210, 240),
    look: new THREE.Vector3(0, 10, 0),
  });
  const maxAnisoRef = useRef<number>(4);
  const onStatsChangeRef = useRef(onStatsChange);
  onStatsChangeRef.current = onStatsChange;
  const onSelectLayerRef = useRef(onSelectLayer);
  onSelectLayerRef.current = onSelectLayer;

  useImperativeHandle(ref, () => ({
    setCameraPreset(preset: CameraPreset) {
      manualCameraRef.current = true;
      const span = Math.max(dimensions.widthMm, dimensions.heightMm);
      const dist = span * 1.25;
      if (preset === 'top') {
        _camTargetPos.set(0, dist * 1.38, 0.01);
        _camTargetLook.set(0, 0, 0);
      } else if (preset === 'angle') {
        _camTargetPos.set(-dist * 0.85, dist * 0.42, dist * 0.92);
        _camTargetLook.set(0, 14, 0);
      } else {
        // 'iso' or 'reset'
        _camTargetPos.set(dist * 0.72, dist * 0.84, dist * 0.86);
        _camTargetLook.set(0, 8, 0);
      }
      camTransitionRef.current.pos.copy(_camTargetPos);
      camTransitionRef.current.look.copy(_camTargetLook);
      camTransitionRef.current.active = true;
      requestRenderRef.current();
    },
    capturePng() {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      if (!renderer || !scene || !camera) return null;
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL('image/png');
    },
    getAssembly() {
      return assemblyRef.current;
    },
  }));

  // Initialize Three.js WebGL scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    rendererRef.current = renderer;
    maxAnisoRef.current = renderer.capabilities.getMaxAnisotropy();

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    const handleLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleRestored = () => {
      setContextLost(false);
      requestRenderRef.current();
    };
    canvas.addEventListener('webglcontextlost', handleLost);
    canvas.addEventListener('webglcontextrestored', handleRestored);

    const scene = new THREE.Scene();
    const bgHex = 0x353c3a;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 1500, 4200);
    sceneRef.current = scene;

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      36,
      (container.clientWidth || 1280) / (container.clientHeight || 720),
      1,
      5500,
    );
    camera.position.set(190, 225, 225);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, canvas);
    controls.target.set(0, 8, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.minDistance = 85;
    controls.maxDistance = 2400;
    controls.update();
    controlsRef.current = controls;

    // 3-Point Studio Lighting Rig (warm key + cool hemi + rim)
    const hemi = new THREE.HemisphereLight(0xf0f4fa, 0x6b7280, 0.62);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff6e9, 1.12);
    keyLight.position.set(185, 290, 165);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 20;
    keyLight.shadow.camera.far = 780;
    const d = 195;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdce8f8, 0.38);
    rimLight.position.set(-190, 140, -170);
    scene.add(rimLight);

    // Subtle studio ground contact shadow plane
    const contactTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(320, 320);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.position.y = -0.25;
    scene.add(shadowPlane);
    shadowPlaneRef.current = shadowPlane;

    // Coalesced on-demand renderer with software WebGL fence pacing
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        renderDirty = false;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        let needsMoreFrames = false;

        // Smooth exploded view damping
        const targetExplode = targetExplodeRef.current;
        if (Math.abs(currentExplodeRef.current - targetExplode) > 0.001) {
          currentExplodeRef.current = isSoftwareGl
            ? targetExplode
            : THREE.MathUtils.damp(currentExplodeRef.current, targetExplode, 10, dt);
          if (Math.abs(currentExplodeRef.current - targetExplode) > 0.001) {
            needsMoreFrames = true;
          } else {
            currentExplodeRef.current = targetExplode;
          }
          const asm = assemblyRef.current;
          if (asm) {
            applyExplodeOffsets(asm, currentExplodeRef.current, explodeFrameModeRef.current);
          }
        }

        // Smooth camera preset transition
        if (camTransitionRef.current.active) {
          if (isSoftwareGl) {
            camera.position.copy(camTransitionRef.current.pos);
            controls.target.copy(camTransitionRef.current.look);
            camTransitionRef.current.active = false;
          } else {
            camera.position.x = THREE.MathUtils.damp(camera.position.x, camTransitionRef.current.pos.x, 8, dt);
            camera.position.y = THREE.MathUtils.damp(camera.position.y, camTransitionRef.current.pos.y, 8, dt);
            camera.position.z = THREE.MathUtils.damp(camera.position.z, camTransitionRef.current.pos.z, 8, dt);
            controls.target.x = THREE.MathUtils.damp(controls.target.x, camTransitionRef.current.look.x, 8, dt);
            controls.target.y = THREE.MathUtils.damp(controls.target.y, camTransitionRef.current.look.y, 8, dt);
            controls.target.z = THREE.MathUtils.damp(controls.target.z, camTransitionRef.current.look.z, 8, dt);
            if (
              camera.position.distanceTo(camTransitionRef.current.pos) < 0.4 &&
              controls.target.distanceTo(camTransitionRef.current.look) < 0.4
            ) {
              camTransitionRef.current.active = false;
            } else {
              needsMoreFrames = true;
            }
          }
        }

        const dampingActive = controls.update();
        if (dampingActive && !isSoftwareGl) {
          needsMoreFrames = true;
        }

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || needsMoreFrames) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    requestRenderRef.current = requestRender;

    const handleControlsStart = () => {
      manualCameraRef.current = true;
      camTransitionRef.current.active = false;
    };
    const handleControlsChange = () => {
      requestRender();
    };
    controls.addEventListener('start', handleControlsStart);
    controls.addEventListener('change', handleControlsChange);

    const pointerStart = { x: 0, y: 0 };
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerDown = (event: PointerEvent) => { pointerStart.x = event.clientX; pointerStart.y = event.clientY; };
    const onPointerUp = (event: PointerEvent) => {
      if (Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 5) return;
      const asm = assemblyRef.current;
      if (!asm || !onSelectLayerRef.current) return;
      const rect = canvas.getBoundingClientRect();
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const clickable = ['buildings', 'roads', 'water', 'parks', 'base'] as const;
      const hits = raycaster.intersectObjects(clickable.map(key => asm.groups[key]), true);
      for (const hit of hits) {
        const group = clickable.find(key => { let current: THREE.Object3D | null = hit.object; while (current) { if (current === asm.groups[key]) return true; current = current.parent; } return false; });
        if (group) { onSelectLayerRef.current(group); return; }
      }
    };
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);

    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth || 1280;
      const h = container.clientHeight || 720;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      fitMap();
      requestRender();
    });
    resizeObserver.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlsStart);
      controls.removeEventListener('change', handleControlsChange);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      canvas.removeEventListener('webglcontextlost', handleLost);
      canvas.removeEventListener('webglcontextrestored', handleRestored);
      if (assemblyRef.current) {
        scene.remove(assemblyRef.current.root);
        assemblyRef.current.dispose();
        assemblyRef.current = null;
      }
      shadowGeo.dispose();
      shadowMat.dispose();
      contactTex.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const color = stageBackground === 'light' ? 0xe9ebe6 : stageBackground === 'forest' ? 0x29483d : 0x353c3a;
    scene.background = new THREE.Color(color);
    scene.fog = new THREE.Fog(color, 1500, 4200);
    requestRenderRef.current();
  }, [stageBackground]);

  // Structural geometry rebuild when map data, physical dimensions, scale, border crop, frame backplate, or nameplate geometry change
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    if (assemblyRef.current) {
      scene.remove(assemblyRef.current.root);
      assemblyRef.current.dispose();
      assemblyRef.current = null;
    }

    const assembly = buildMapAssembly(mapData, dimensions, layers, frame, maxAnisoRef.current);
    const effectiveHBuild =
      dimensions.mapShape === 'circle' || dimensions.mapShape === 'hexagon'
        ? dimensions.widthMm
        : dimensions.heightMm;
    const over350Build = Math.max(dimensions.widthMm, effectiveHBuild) > 350;
    const modeBuild: ExplodeFrameMode =
      !over350Build && frame.showInPreview
        ? frame.style === 'front-tray'
          ? 'front-tray'
          : frame.style === 'rear-beveled' ||
              frame.style === 'rear-shadowbox' ||
              frame.style === 'rear-gallery'
            ? 'rear'
            : 'none'
        : 'none';
    explodeFrameModeRef.current = modeBuild;
    applyExplodeOffsets(assembly, currentExplodeRef.current, modeBuild);

    scene.add(assembly.root);
    assemblyRef.current = assembly;
    const fitSize = `${assembly.stats.outerWidthMm}x${assembly.stats.outerHeightMm}`;
    if (fitSize !== lastFitSizeRef.current) {
      lastFitSizeRef.current = fitSize;
      manualCameraRef.current = false;
      fitMap();
    }

    if (shadowPlaneRef.current) {
      const shadowScaleW = (assembly.stats.outerWidthMm * 1.48) / 320;
      const shadowScaleH = (assembly.stats.outerHeightMm * 1.48) / 320;
      shadowPlaneRef.current.scale.set(shadowScaleW, 1, shadowScaleH);
    }

    onStatsChangeRef.current(assembly.stats);
    requestRenderRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    mapData,
    dimensions.mapShape,
    dimensions.cornerRadiusMm,
    dimensions.widthMm,
    dimensions.heightMm,
    dimensions.orientation,
    dimensions.layerHeightMm,
    dimensions.baseLayers,
    dimensions.baseThicknessMm,
    dimensions.cropBufferMm,
    dimensions.heightScale,
    dimensions.terrainMode,
    dimensions.terrainExaggeration,
    dimensions.terrainStepCount,
    dimensions.tileSplitCols,
    dimensions.tileSplitRows,
    dimensions.tileAlignmentKeys,
    dimensions.layerSnapEnabled,
    dimensions.enforceMinRoadWidth,
    dimensions.capTallBuildings,
    dimensions.maxBuildingHeightMm,
    dimensions.simplifyForPrint,
    layers.roadsStyle,
    layers.contourRingsEnabled,
    layers.elevationBandsEnabled,
    layers.elevationBandPalette,
    frame.enabled,
    frame.style,
    frame.profile,
    frame.borderWidthMm,
    frame.frameClearanceMm,
    frame.frameDepthMm,
    frame.frameThicknessMm,
    frame.backPlateEnabled,
    frame.backplateThicknessMm,
    frame.keyholeEnabled,
    frame.finish,
    frame.restFoot.style,
    frame.restFoot.mount,
    frame.restFoot.count,
    frame.restFoot.tiltDeg,
    frame.restFoot.previewOpen,
    frame.compassRose.enabled,
    frame.compassRose.position,
    frame.coordinateBadge.enabled,
    frame.nameplate.enabled,
    frame.nameplate.text,
    frame.nameplate.showCoordinatesSubtitle,
    frame.nameplate.subtitleText,
    frame.nameplate.font,
    frame.nameplate.fontSizeMm,
    frame.nameplate.textHeightMm,
    frame.nameplate.pocketDepthMm,
  ]);

  // Fast material & visibility updates (zero geometry rebuild)
  useEffect(() => {
    const asm = assemblyRef.current;
    if (!asm) return;

    const effectiveH =
      dimensions.mapShape === 'circle' || dimensions.mapShape === 'hexagon'
        ? dimensions.widthMm
        : dimensions.heightMm;
    const over350 = Math.max(dimensions.widthMm, effectiveH) > 350;
    const isRearFrame =
      !over350 &&
      (frame.style === 'rear-beveled' ||
        frame.style === 'rear-shadowbox' ||
        frame.style === 'rear-gallery');
    const isFrontTray = !over350 && frame.style === 'front-tray';
    const isPhysicalFrame = isRearFrame || isFrontTray;
    const explodeMode: ExplodeFrameMode =
      isPhysicalFrame && frame.showInPreview ? (isFrontTray ? 'front-tray' : 'rear') : 'none';
    explodeFrameModeRef.current = explodeMode;

    asm.groups.buildings.visible = layers.buildingsVisible;
    asm.groups.water.visible = layers.waterVisible;
    asm.groups.parks.visible = layers.parksVisible;
    asm.groups.roads.visible = layers.roadsStyle !== 'off';
    asm.groups.contours.visible =
      layers.contourRingsEnabled && dimensions.terrainMode !== 'flat';
    asm.groups.frame.visible = isPhysicalFrame && frame.showInPreview;
    asm.groups.backplate.visible = isRearFrame && frame.backPlateEnabled;
    asm.groups.restFoot.visible = !over350 && frame.restFoot.style !== 'none';
    asm.groups.nameplate.visible = frame.nameplate.enabled;
    asm.groups.emblems.visible =
      isPhysicalFrame &&
      frame.showInPreview &&
      (frame.compassRose.enabled || frame.coordinateBadge.enabled);

    applyExplodeOffsets(asm, currentExplodeRef.current, explodeMode);

    asm.materials.base.color.set(layers.baseColor);
    asm.materials.contours.color.set(layers.contourColor);
    asm.materials.buildings.color.set(layers.buildingColor);

    asm.materials.water.color.set(layers.waterColored ? layers.waterColor : layers.baseColor);
    asm.materials.water.roughness = layers.waterColored ? 0.24 : 0.74;
    asm.materials.water.metalness = layers.waterColored ? 0.08 : 0.02;

    asm.materials.parks.color.set(layers.parksColored ? layers.parksColor : layers.baseColor);
    asm.materials.parks.roughness = layers.parksColored ? 0.82 : 0.75;

    asm.materials.roads.color.set(layers.roadsColored ? layers.roadColor : layers.baseColor);
    asm.materials.nameplateText.color.set(frame.nameplate.textColor);

    const finishSpec = FRAME_FINISHES[frame.finish];
    asm.materials.frame.color.set(frame.frameColorHex || finishSpec.hex);
    asm.materials.backplate.color.set(frame.backPlateColorHex || '#1c1d20');
    asm.materials.restFoot.color.set(frame.restFoot.colorHex || '#1c1d20');

    // Recompute visible triangle count
    let triangleCount = 0;
    asm.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj.visible) {
        const m = obj as THREE.Mesh;
        const pos = m.geometry.attributes.position;
        if (pos) {
          triangleCount += m.geometry.index ? m.geometry.index.count / 3 : pos.count / 3;
        }
      }
    });
    const nextStats: ModelStats = {
      ...asm.stats,
      triangleCount: Math.round(triangleCount),
      outerWidthMm: Math.round((isPhysicalFrame ? asm.stats.outerWidthMm : dimensions.widthMm) * 10) / 10,
      outerHeightMm: Math.round((isPhysicalFrame ? asm.stats.outerHeightMm : effectiveH) * 10) / 10,
    };
    onStatsChangeRef.current(nextStats);
    requestRenderRef.current();
  }, [
    layers.baseColor,
    layers.contourColor,
    layers.contourRingsEnabled,
    layers.buildingsVisible,
    layers.buildingColor,
    layers.waterVisible,
    layers.waterColored,
    layers.waterColor,
    layers.parksVisible,
    layers.parksColored,
    layers.parksColor,
    layers.roadsColored,
    layers.roadColor,
    layers.roadsStyle,
    frame.enabled,
    frame.style,
    frame.showInPreview,
    frame.frameColorHex,
    frame.backPlateEnabled,
    frame.backPlateColorHex,
    frame.restFoot.style,
    frame.restFoot.colorHex,
    frame.finish,
    frame.compassRose.enabled,
    frame.coordinateBadge.enabled,
    frame.nameplate.enabled,
    frame.nameplate.textColor,
    dimensions.mapShape,
    dimensions.terrainMode,
    dimensions.widthMm,
    dimensions.heightMm,
  ]);

  // Smooth exploded-view updates
  useEffect(() => {
    targetExplodeRef.current = dimensions.explodeFactor;
    requestRenderRef.current();
  }, [dimensions.explodeFactor]);

  if (contextLost) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#5a6069] p-8 text-center">
        <div className="max-w-md bg-[#313640] border border-[#454c59] rounded-xl p-6 shadow-md">
          <h2 className="font-display text-lg font-semibold text-zinc-100">
            3D WebGL Context Interrupted
          </h2>
          <p className="mt-2 text-sm text-zinc-300">
            Your browser paused the hardware graphics context. You can still export STL or OBJ files or reload to restore the live 3D studio preview.
          </p>
        </div>
      </div>
    );
  }

  return <div className="relative w-full h-full"><div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" /><div className="studio-preview-toolbar"><button type="button" onClick={() => { manualCameraRef.current = false; fitMap(); }}>Fit model</button><label>Background <select aria-label="CAD background" value={stageBackground} onChange={event => setStageBackground(event.target.value as typeof stageBackground)}><option value="graphite">Graphite</option><option value="light">Light studio</option><option value="forest">Forest</option></select></label></div></div>;
});
