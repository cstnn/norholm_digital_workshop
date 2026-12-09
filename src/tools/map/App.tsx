/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { STUDIO_COMMAND_EVENT, STUDIO_EXPORT_STATE_EVENT, type StudioCommand } from '../../studioCommands';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Map as MapIcon, Box } from 'lucide-react';
import { RightSidebar } from './components/RightSidebar';
import { TopBar } from './components/TopBar';
import { Viewport3D, type Viewport3DHandle } from './components/Viewport3D';
const MapPicker = lazy(() => import('./components/MapPicker').then(module => ({ default: module.MapPicker })));
import {
  DEFAULT_DIMENSIONS,
  DEFAULT_FRAME,
  DEFAULT_LAYERS,
  DEFAULT_LOCATION,
  DEFAULT_PRINT_3MF_OPTIONS,
  normalizeConfigPayload,
  parseImportedConfigJson,
} from './lib/configMigration';
import {
  export3mf,
  exportCombinedStl,
  exportConfigurationJson,
  exportMultiPartStlZip,
  exportObj,
  exportPngSnapshot,
} from './lib/exporters';
import { fetchOsmMapData, geocodeAddress, nudgeLatLng, parseCoordinates } from './lib/geo';
import { buildSampleChicagoData } from './lib/sampleChicago';
import {
  type CameraPreset,
  type DimensionsConfig,
  type DockTab,
  type FrameConfig,
  type LayerStyleConfig,
  type LocationPreset,
  type MapLocation,
  type ModelStats,
  type NormalizedMapData,
  type NudgeDirection,
  type NudgeStepMeters,
  type Print3mfOptions,
} from './types/map';
import { LOCATION_PRESETS } from './types/map';

function computeBoundsMeters(coverageMeters: number, widthMm: number, heightMm: number) {
  const aspect = heightMm / Math.max(widthMm, 1);
  const halfWidthMeters = coverageMeters * 0.5;
  const halfHeightMeters = halfWidthMeters * aspect;
  return { halfWidthMeters, halfHeightMeters };
}

const STORAGE_KEY = 'cartoform_settings_v1';

function loadPersistedSettings(): {
  dimensions: DimensionsConfig;
  layers: LayerStyleConfig;
  frame: FrameConfig;
  includeFrameSeparatePlate3mf: boolean;
  print3mfOptions: Print3mfOptions;
  nudgeStepMeters: NudgeStepMeters;
} {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        dimensions: DEFAULT_DIMENSIONS,
        layers: DEFAULT_LAYERS,
        frame: DEFAULT_FRAME,
        includeFrameSeparatePlate3mf: true,
        print3mfOptions: DEFAULT_PRINT_3MF_OPTIONS,
        nudgeStepMeters: 100,
      };
    }
    const parsed = JSON.parse(raw) as unknown;
    const normalized = normalizeConfigPayload(parsed, { resetExplodeOnLoad: true });
    const priorDefaults = (parsed as { defaultColorVersion?: number }).defaultColorVersion !== 4;
    const layers = priorDefaults
      ? {
          ...normalized.layers,
          baseColor: ['#f4f4f0', '#d8d5ca', '#d1ccbf'].includes(normalized.layers.baseColor.toLowerCase())
            ? DEFAULT_LAYERS.baseColor : normalized.layers.baseColor,
          buildingColor: ['#f4f4f0', '#c4c6bf', '#b3b8b2'].includes(normalized.layers.buildingColor.toLowerCase())
            ? DEFAULT_LAYERS.buildingColor : normalized.layers.buildingColor,
        }
      : normalized.layers;
    return {
      dimensions: normalized.dimensions,
      layers,
      frame: normalized.frame,
      includeFrameSeparatePlate3mf: normalized.includeFrameSeparatePlate3mf,
      print3mfOptions: normalized.print3mfOptions,
      nudgeStepMeters: normalized.nudgeStepMeters,
    };
  } catch {
    return {
      dimensions: DEFAULT_DIMENSIONS,
      layers: DEFAULT_LAYERS,
      frame: DEFAULT_FRAME,
      includeFrameSeparatePlate3mf: true,
      print3mfOptions: DEFAULT_PRINT_3MF_OPTIONS,
      nudgeStepMeters: 100,
    };
  }
}

export default function App() {
  const initialPrefsRef = useRef<ReturnType<typeof loadPersistedSettings> | null>(null);
  if (!initialPrefsRef.current) {
    initialPrefsRef.current = loadPersistedSettings();
  }

  const viewportRef = useRef<Viewport3DHandle | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const cacheRef = useRef<Map<string, NormalizedMapData>>(new Map());

  const [location, setLocation] = useState<MapLocation>(DEFAULT_LOCATION);
  const [activePresetId, setActivePresetId] = useState<string | null>('chicago-loop');

  const [dimensions, setDimensions] = useState<DimensionsConfig>(
    initialPrefsRef.current.dimensions,
  );
  const [layers, setLayers] = useState<LayerStyleConfig>(initialPrefsRef.current.layers);
  const [frame, setFrame] = useState<FrameConfig>(initialPrefsRef.current.frame);
  const [includeFrameSeparatePlate3mf, setIncludeFrameSeparatePlate3mf] = useState<boolean>(
    initialPrefsRef.current.includeFrameSeparatePlate3mf,
  );
  const [print3mfOptions, setPrint3mfOptions] = useState<Print3mfOptions>(
    initialPrefsRef.current.print3mfOptions,
  );
  const [nudgeStepMeters, setNudgeStepMeters] = useState<NudgeStepMeters>(
    initialPrefsRef.current.nudgeStepMeters,
  );
  const nameplateEditedRef = useRef(
    initialPrefsRef.current.frame.nameplate.text !== DEFAULT_FRAME.nameplate.text,
  );

  const [mapData, setMapData] = useState<NormalizedMapData>(() => {
    const dims = initialPrefsRef.current!.dimensions;
    const effectiveH =
      dims.mapShape === 'circle' || dims.mapShape === 'hexagon' ? dims.widthMm : dims.heightMm;
    const { halfWidthMeters, halfHeightMeters } = computeBoundsMeters(
      dims.coverageMeters,
      dims.widthMm,
      effectiveH,
    );
    return buildSampleChicagoData(halfWidthMeters, halfHeightMeters);
  });
  const [stats, setStats] = useState<ModelStats | null>(null);

  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [stage, setStage] = useState<'map' | 'model'>('model');
  const [selectedLayer, setSelectedLayer] = useState<'buildings' | 'roads' | 'water' | 'parks' | 'base' | null>(null);
  const [activeTab, setActiveTab] = useState<DockTab>('format');
  const [isLoading, setIsLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const exportStatus = isExporting ? 'exporting' : isLoading ? 'preparing' : stage === 'map' ? 'blocked' : 'ready';
  useEffect(() => { window.dispatchEvent(new CustomEvent(STUDIO_EXPORT_STATE_EVENT, { detail: { tool: 'map', status: exportStatus, reason: stage === 'map' ? 'Open 3D preview to export' : undefined } })); }, [exportStatus, stage]);

  const frameDisabledBySize =
    Math.max(
      dimensions.widthMm,
      dimensions.mapShape === 'circle' || dimensions.mapShape === 'hexagon'
        ? dimensions.widthMm
        : dimensions.heightMm,
    ) > 350;

  useEffect(() => {
    if (frameDisabledBySize && frame.enabled) {
      setFrame((prev) => ({ ...prev, enabled: false }));
    }
  }, [frameDisabledBySize, frame.enabled]);

  // Persist color mapping, layer styles, dimensions, and frame settings across reloads
  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          defaultColorVersion: 4,
          dimensions,
          layers,
          frame,
          includeFrameSeparatePlate3mf,
          print3mfOptions,
          nudgeStepMeters,
        }),
      );
    } catch {
      // Ignore storage quota or privacy-mode errors
    }
  }, [dimensions, layers, frame, includeFrameSeparatePlate3mf, print3mfOptions, nudgeStepMeters]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Keyboard shortcut 'H' to toggle HUD drawer for unobstructed viewing
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key.toLowerCase() === 'h') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const loadLiveCoordinates = useCallback(
    async (
      lat: number,
      lng: number,
      displayName: string,
      queryText: string,
      source: MapLocation['source'],
      spanMeters: number,
      widthMm: number,
      heightMm: number,
      presetId: string | null,
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const { halfWidthMeters, halfHeightMeters } = computeBoundsMeters(
        spanMeters,
        widthMm,
        heightMm,
      );
      const cacheKey = `${lat.toFixed(4)}_${lng.toFixed(4)}_${Math.round(halfWidthMeters)}_${Math.round(halfHeightMeters)}`;

      const cached = cacheRef.current.get(cacheKey);
      if (cached) {
        setLocation({ queryText, displayName, lat, lng, source });
        if (!nameplateEditedRef.current) {
          setFrame((prev) => ({
            ...prev,
            nameplate: { ...prev.nameplate, text: displayName.toUpperCase() },
          }));
        }
        setActivePresetId(presetId);
        setMapData(cached);
        setErrorMessage(null);
        return;
      }

      setIsLoading(true);
      setErrorMessage(null);
      setLoadingMessage('Connecting to OpenStreetMap...');

      try {
        const data = await fetchOsmMapData(
          lat,
          lng,
          halfWidthMeters,
          halfHeightMeters,
          (msg) => setLoadingMessage(msg),
          controller.signal,
        );
        if (controller.signal.aborted || abortRef.current !== controller) return;
        cacheRef.current.set(cacheKey, data);
        setLocation({ queryText, displayName, lat, lng, source });
        if (!nameplateEditedRef.current) {
          setFrame((prev) => ({
            ...prev,
            nameplate: { ...prev.nameplate, text: displayName.toUpperCase() },
          }));
        }
        setActivePresetId(presetId);
        setMapData(data);
        setLoadingMessage('');
      } catch (err) {
        if ((err as Error).name === 'AbortError' || controller.signal.aborted) return;
        if (abortRef.current === controller) {
          setErrorMessage(
            (err as Error).message || 'Could not load map geometry. Please retry or try another area.',
          );
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setIsLoading(false);
          setLoadingMessage('');
        }
      }
    },
    [],
  );

  const handleStopBuilding = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsLoading(false);
    setLoadingMessage('');
    showToast('Stopped building map');
  }, [showToast]);

  const handleSearchLocation = useCallback(
    async (rawQuery: string) => {
      const trimmed = rawQuery.trim();
      if (!trimmed) return;

      const parsedCoords = parseCoordinates(trimmed);
      const effectiveH =
        dimensions.mapShape === 'circle' || dimensions.mapShape === 'hexagon'
          ? dimensions.widthMm
          : dimensions.heightMm;
      if (parsedCoords) {
        const label =
          parsedCoords.label || `${parsedCoords.lat.toFixed(4)}, ${parsedCoords.lng.toFixed(4)}`;
        await loadLiveCoordinates(
          parsedCoords.lat,
          parsedCoords.lng,
          label,
          trimmed,
          'coords',
          dimensions.coverageMeters,
          dimensions.widthMm,
          effectiveH,
          null,
        );
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsLoading(true);
      setErrorMessage(null);
      setLoadingMessage('Resolving address coordinates...');

      try {
        const geo = await geocodeAddress(trimmed, controller.signal);
        if (controller.signal.aborted || abortRef.current !== controller) return;
        await loadLiveCoordinates(
          geo.lat,
          geo.lng,
          geo.displayName,
          trimmed,
          'nominatim',
          dimensions.coverageMeters,
          dimensions.widthMm,
          effectiveH,
          null,
        );
      } catch (err) {
        if ((err as Error).name === 'AbortError' || controller.signal.aborted) return;
        if (abortRef.current === controller) {
          abortRef.current = null;
          setIsLoading(false);
          setLoadingMessage('');
          setErrorMessage((err as Error).message || 'Address lookup failed.');
        }
      }
    },
    [
      dimensions.coverageMeters,
      dimensions.heightMm,
      dimensions.mapShape,
      dimensions.widthMm,
      loadLiveCoordinates,
    ],
  );

  const handleSelectPreset = useCallback(
    (preset: LocationPreset) => {
      const nextSpan = preset.recommendedSpanMeters;
      const effectiveH =
        dimensions.mapShape === 'circle' || dimensions.mapShape === 'hexagon'
          ? dimensions.widthMm
          : dimensions.heightMm;

      setDimensions((prev) => ({
        ...prev,
        coverageMeters: nextSpan,
        ...(preset.recommendedTerrainMode && prev.terrainMode === 'flat'
          ? { terrainMode: preset.recommendedTerrainMode }
          : {}),
      }));

      if (preset.useSampleOnInit) {
        abortRef.current?.abort();
        const { halfWidthMeters, halfHeightMeters } = computeBoundsMeters(
          nextSpan,
          dimensions.widthMm,
          effectiveH,
        );
        setLocation({
          queryText: `${preset.label}, IL`,
          displayName: preset.label,
          lat: preset.lat,
          lng: preset.lng,
          source: 'sample',
        });
        if (!nameplateEditedRef.current) {
          setFrame((prev) => ({
            ...prev,
            nameplate: { ...prev.nameplate, text: preset.label.toUpperCase() },
          }));
        }
        setActivePresetId(preset.id);
        setErrorMessage(null);
        setIsLoading(false);
        setMapData(buildSampleChicagoData(halfWidthMeters, halfHeightMeters));
        return;
      }

      void loadLiveCoordinates(
        preset.lat,
        preset.lng,
        preset.label,
        preset.label,
        'preset',
        nextSpan,
        dimensions.widthMm,
        effectiveH,
        preset.id,
      );
    },
    [dimensions.heightMm, dimensions.mapShape, dimensions.widthMm, loadLiveCoordinates],
  );

  const handleFetchLiveChicago = useCallback(() => {
    const chicago = LOCATION_PRESETS[0];
    const effectiveH =
      dimensions.mapShape === 'circle' || dimensions.mapShape === 'hexagon'
        ? dimensions.widthMm
        : dimensions.heightMm;
    void loadLiveCoordinates(
      chicago.lat,
      chicago.lng,
      chicago.label,
      'Chicago Loop, IL',
      'preset',
      dimensions.coverageMeters,
      dimensions.widthMm,
      effectiveH,
      chicago.id,
    );
  }, [
    dimensions.coverageMeters,
    dimensions.heightMm,
    dimensions.mapShape,
    dimensions.widthMm,
    loadLiveCoordinates,
  ]);

  const handleNudgeLocation = useCallback(
    (direction: NudgeDirection) => {
      const { lat, lng } = nudgeLatLng(location.lat, location.lng, direction, nudgeStepMeters);
      const coordQuery = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      const effectiveH =
        dimensions.mapShape === 'circle' || dimensions.mapShape === 'hexagon'
          ? dimensions.widthMm
          : dimensions.heightMm;
      void loadLiveCoordinates(
        lat,
        lng,
        location.displayName,
        coordQuery,
        'coords',
        dimensions.coverageMeters,
        dimensions.widthMm,
        effectiveH,
        null,
      );
    },
    [
      dimensions.coverageMeters,
      dimensions.heightMm,
      dimensions.mapShape,
      dimensions.widthMm,
      loadLiveCoordinates,
      location.displayName,
      location.lat,
      location.lng,
      nudgeStepMeters,
    ],
  );

  const handlePickLocation = useCallback((center: {lat: number; lng: number}) => {
    const query = `${center.lat.toFixed(5)}, ${center.lng.toFixed(5)}`;
    const effectiveH = dimensions.mapShape === 'circle' || dimensions.mapShape === 'hexagon' ? dimensions.widthMm : dimensions.heightMm;
    setStage('model');
    void loadLiveCoordinates(center.lat, center.lng, query, query, 'coords', dimensions.coverageMeters, dimensions.widthMm, effectiveH, null);
  }, [dimensions, loadLiveCoordinates]);

  const handleChangeDimensions = useCallback(
    (patch: Partial<DimensionsConfig>) => {
      setDimensions((prev) => {
        const next = { ...prev, ...patch };
        const prevEffectiveH =
          prev.mapShape === 'circle' || prev.mapShape === 'hexagon' ? prev.widthMm : prev.heightMm;
        const nextEffectiveH =
          next.mapShape === 'circle' || next.mapShape === 'hexagon' ? next.widthMm : next.heightMm;
        // If effective aspect ratio changed on sample mode, re-clip sample cleanly
        if (
          (next.widthMm !== prev.widthMm || nextEffectiveH !== prevEffectiveH) &&
          location.source === 'sample'
        ) {
          const { halfWidthMeters, halfHeightMeters } = computeBoundsMeters(
            next.coverageMeters,
            next.widthMm,
            nextEffectiveH,
          );
          setMapData(buildSampleChicagoData(halfWidthMeters, halfHeightMeters));
        }
        return next;
      });
    },
    [location.source],
  );

  const handleSetPrintSize = useCallback((widthMm: number, heightMm: number, coverageMeters?: number) => {
    prevAspectRef.current = heightMm / widthMm;
    setDimensions(prev => ({ ...prev, presetId: 'custom', widthMm, heightMm, coverageMeters: coverageMeters ?? prev.coverageMeters }));
    if (location.source === 'sample') {
      const bounds = computeBoundsMeters(coverageMeters ?? dimensions.coverageMeters, widthMm, heightMm);
      setMapData(buildSampleChicagoData(bounds.halfWidthMeters, bounds.halfHeightMeters));
    }
    if (coverageMeters !== undefined && location.source !== 'sample') {
      void loadLiveCoordinates(location.lat, location.lng, location.displayName, location.queryText, location.source, coverageMeters, widthMm, heightMm, activePresetId);
    }
  }, [location, loadLiveCoordinates, activePresetId, dimensions.coverageMeters]);

  const handleMatchRatio = useCallback(() => {
    const aspect = mapData.halfHeightMeters / Math.max(mapData.halfWidthMeters, 1);
    setDimensions((prev) => {
      if (prev.mapShape === 'circle' || prev.mapShape === 'hexagon') {
        return { ...prev, aspectLocked: true, heightMm: prev.widthMm };
      }
      const nextH = Math.max(100, Math.min(1000, Math.round(prev.widthMm * aspect)));
      return {
        ...prev,
        presetId: 'custom',
        heightMm: nextH,
        aspectLocked: true,
        orientation: nextH >= prev.widthMm ? 'portrait' : 'landscape',
      };
    });
  }, [mapData.halfHeightMeters, mapData.halfWidthMeters]);

  const handleApplyCoverageSpan = useCallback(
    (spanMeters: number) => {
      setDimensions((prev) => ({ ...prev, coverageMeters: spanMeters }));
      const effectiveH =
        dimensions.mapShape === 'circle' || dimensions.mapShape === 'hexagon'
          ? dimensions.widthMm
          : dimensions.heightMm;
      const { halfWidthMeters, halfHeightMeters } = computeBoundsMeters(
        spanMeters,
        dimensions.widthMm,
        effectiveH,
      );
      if (location.source === 'sample') {
        setMapData(buildSampleChicagoData(halfWidthMeters, halfHeightMeters));
        return;
      }
      void loadLiveCoordinates(
        location.lat,
        location.lng,
        location.displayName,
        location.queryText,
        location.source,
        spanMeters,
        dimensions.widthMm,
        effectiveH,
        activePresetId,
      );
    },
    [
      activePresetId,
      dimensions.heightMm,
      dimensions.mapShape,
      dimensions.widthMm,
      loadLiveCoordinates,
      location.displayName,
      location.lat,
      location.lng,
      location.queryText,
      location.source,
    ],
  );

  // Re-fetch live OSM geometry if effective aspect ratio changes substantially on live data
  const initialEffectiveH =
    dimensions.mapShape === 'circle' || dimensions.mapShape === 'hexagon'
      ? dimensions.widthMm
      : dimensions.heightMm;
  const prevAspectRef = useRef(initialEffectiveH / Math.max(dimensions.widthMm, 1));
  useEffect(() => {
    const effectiveH =
      dimensions.mapShape === 'circle' || dimensions.mapShape === 'hexagon'
        ? dimensions.widthMm
        : dimensions.heightMm;
    const nextAspect = effectiveH / Math.max(dimensions.widthMm, 1);
    if (Math.abs(nextAspect - prevAspectRef.current) > 0.03) {
      prevAspectRef.current = nextAspect;
      if (location.source !== 'sample') {
        void loadLiveCoordinates(
          location.lat,
          location.lng,
          location.displayName,
          location.queryText,
          location.source,
          dimensions.coverageMeters,
          dimensions.widthMm,
          effectiveH,
          activePresetId,
        );
      }
    }
  }, [
    activePresetId,
    dimensions.coverageMeters,
    dimensions.heightMm,
    dimensions.mapShape,
    dimensions.widthMm,
    loadLiveCoordinates,
    location.displayName,
    location.lat,
    location.lng,
    location.queryText,
    location.source,
  ]);

  const handleExportCombinedStl = useCallback(() => {
    const asm = viewportRef.current?.getAssembly();
    if (!asm) return;
    setIsExporting(true);
    try {
      exportCombinedStl(asm, location);
      showToast('Downloaded combined binary STL');
    } finally {
      setIsExporting(false);
    }
  }, [location, showToast]);

  const handleExport3mf = useCallback(async () => {
    const asm = viewportRef.current?.getAssembly();
    if (!asm) return;
    setIsExporting(true);
    try {
      await export3mf(
        asm,
        location,
        dimensions,
        layers,
        frame,
        includeFrameSeparatePlate3mf,
        print3mfOptions,
      );
      const tileCount = dimensions.tileSplitCols * dimensions.tileSplitRows;
      const isRearFrame =
        !frameDisabledBySize &&
        (frame.style === 'rear-beveled' ||
          frame.style === 'rear-shadowbox' ||
          frame.style === 'rear-gallery');
      const isFrontTray = !frameDisabledBySize && frame.style === 'front-tray';
      const parts: string[] = [tileCount > 1 ? `${tileCount} Map plates` : 'Map'];
      if (includeFrameSeparatePlate3mf && isRearFrame) parts.push('Frame');
      if (includeFrameSeparatePlate3mf && isFrontTray) parts.push('1-Piece Frame+Back');
      if (isRearFrame && frame.backPlateEnabled) parts.push('Back Plate');
      if (!frameDisabledBySize && frame.restFoot.style !== 'none') parts.push('Kickstand');
      if (frame.nameplate.enabled) parts.push('Nameplate');
      showToast(`Downloaded multi-color 3MF (${parts.join(' + ')})`);
    } finally {
      setIsExporting(false);
    }
  }, [dimensions, frame, frameDisabledBySize, includeFrameSeparatePlate3mf, layers, location, print3mfOptions, showToast]);

  const handleExportMultiPartZip = useCallback(async () => {
    const asm = viewportRef.current?.getAssembly();
    if (!asm) return;
    setIsExporting(true);
    try {
      await exportMultiPartStlZip(asm, location, dimensions, frame);
      const tileCount = dimensions.tileSplitCols * dimensions.tileSplitRows;
      showToast(
        tileCount > 1
          ? `Downloaded multi-part + ${tileCount}-tile STL .zip`
          : 'Downloaded multi-part STL package (.zip)',
      );
    } finally {
      setIsExporting(false);
    }
  }, [dimensions, frame, location, showToast]);

  const handleExportObj = useCallback(() => {
    const asm = viewportRef.current?.getAssembly();
    if (!asm) return;
    setIsExporting(true);
    try {
      exportObj(asm, location);
      showToast('Downloaded Wavefront OBJ mesh');
    } finally {
      setIsExporting(false);
    }
  }, [location, showToast]);

  const handleExportPng = useCallback(() => {
    exportPngSnapshot(() => viewportRef.current?.capturePng() ?? null, location);
    showToast('Saved high-resolution studio PNG');
  }, [location, showToast]);

  const handleCameraPreset = useCallback((preset: CameraPreset) => {
    viewportRef.current?.setCameraPreset(preset);
  }, []);

  const handleImportConfig = useCallback(
    (jsonText: string) => {
      try {
        const imported = parseImportedConfigJson(jsonText, location);

        if (abortRef.current) {
          abortRef.current.abort();
          abortRef.current = null;
        }
        setIsLoading(false);
        setLoadingMessage('');
        setErrorMessage(null);

        const effectiveH =
          imported.dimensions.mapShape === 'circle' || imported.dimensions.mapShape === 'hexagon'
            ? imported.dimensions.widthMm
            : imported.dimensions.heightMm;

        // Sync prevAspectRef before state update so aspect useEffect does not trigger a duplicate fetch
        prevAspectRef.current = effectiveH / Math.max(imported.dimensions.widthMm, 1);

        const autoNpText = imported.location.displayName.toUpperCase();
        nameplateEditedRef.current =
          imported.frame.nameplate.text !== autoNpText &&
          imported.frame.nameplate.text !== DEFAULT_FRAME.nameplate.text;

        setDimensions(imported.dimensions);
        setLayers(imported.layers);
        setFrame(imported.frame);
        setIncludeFrameSeparatePlate3mf(imported.includeFrameSeparatePlate3mf);
        setPrint3mfOptions(imported.print3mfOptions);
        setNudgeStepMeters(imported.nudgeStepMeters);
        setActivePresetId(imported.activePresetId);
        setLocation(imported.location);

        if (imported.location.source === 'sample') {
          const { halfWidthMeters, halfHeightMeters } = computeBoundsMeters(
            imported.dimensions.coverageMeters,
            imported.dimensions.widthMm,
            effectiveH,
          );
          setMapData(buildSampleChicagoData(halfWidthMeters, halfHeightMeters));
        } else {
          void loadLiveCoordinates(
            imported.location.lat,
            imported.location.lng,
            imported.location.displayName,
            imported.location.queryText,
            imported.location.source,
            imported.dimensions.coverageMeters,
            imported.dimensions.widthMm,
            effectiveH,
            imported.activePresetId,
          );
        }

        const fallbackCount = imported.migratedNotes.length + imported.defaultedKeys.length;
        showToast(
          fallbackCount > 0
            ? `Imported config (${fallbackCount} legacy/new option${fallbackCount === 1 ? '' : 's'} defaulted or migrated)`
            : `Imported configuration for ${imported.location.displayName}`,
        );
      } catch (err) {
        setErrorMessage(
          (err as Error).message || 'Could not import configuration JSON file.',
        );
      }
    },
    [loadLiveCoordinates, location, showToast],
  );

  const handleExportConfig = useCallback(() => {
    exportConfigurationJson({
      location,
      activePresetId,
      dimensions,
      layers,
      frame,
      nudgeStepMeters,
      includeFrameSeparatePlate3mf,
      print3mfOptions,
    });
    showToast('Downloaded configuration (.json)');
  }, [
    activePresetId,
    dimensions,
    frame,
    includeFrameSeparatePlate3mf,
    layers,
    location,
    nudgeStepMeters,
    print3mfOptions,
    showToast,
  ]);

  const isFastPrintActive =
    dimensions.capTallBuildings &&
    dimensions.simplifyForPrint &&
    print3mfOptions.disablePrimeTower &&
    print3mfOptions.lightningInfillAndOneWallTop &&
    print3mfOptions.coarseBaseLayerHeight &&
    print3mfOptions.singleWallArachne &&
    print3mfOptions.fastLayerAndSpeed;

  const handleToggleFastPrintPreset = useCallback(() => {
    const enable = !isFastPrintActive;
    setDimensions((prev) => ({
      ...prev,
      capTallBuildings: enable,
      maxBuildingHeightMm: prev.maxBuildingHeightMm || 20,
      simplifyForPrint: enable,
    }));
    setPrint3mfOptions({
      disablePrimeTower: enable,
      lightningInfillAndOneWallTop: enable,
      coarseBaseLayerHeight: enable,
      singleWallArachne: enable,
      fastLayerAndSpeed: enable,
    });
  }, [isFastPrintActive]);

  useEffect(() => {
    const onCommand = (event: Event) => {
      const command = (event as CustomEvent<StudioCommand>).detail;
      if (command.action === 'export3mf' && exportStatus === 'ready') void handleExport3mf();
      if (command.action === 'exportConfig') handleExportConfig();
      if (command.action === 'importConfig') void command.file.text().then(handleImportConfig);
    };
    window.addEventListener(STUDIO_COMMAND_EVENT, onCommand);
    return () => window.removeEventListener(STUDIO_COMMAND_EVENT, onCommand);
  }, [handleExport3mf, handleExportConfig, handleImportConfig, exportStatus]);

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#4e535c]">


      {/* Full-bleed Studio Workspace: 3D Viewport + Right Workbench Sidebar */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        <main className="relative flex-1 min-w-0 overflow-hidden">
          <div className="map-stage-switch" role="group" aria-label="Map view">
            <button type="button" aria-pressed={stage === 'map'} onClick={() => setStage('map')}><MapIcon size={16}/> Select location</button>
            <button type="button" aria-pressed={stage === 'model'} onClick={() => setStage('model')}><Box size={16}/> 3D preview</button>
          </div>
          {stage === 'map' ? <Suspense fallback={<div className="map-picker" role="status">Loading map…</div>}><MapPicker location={location} dimensions={dimensions} onApply={handlePickLocation} isLoading={isLoading}/></Suspense> : <>
          <div className="studio-map-camera" role="group" aria-label="Camera views">
            {(['iso', 'top', 'angle'] as const).map(preset => <button key={preset} type="button" onClick={() => handleCameraPreset(preset)}>{preset === 'angle' ? 'Low angle' : preset === 'iso' ? 'Iso' : 'Top'}</button>)}
          </div>
          <Viewport3D
            ref={viewportRef}
            mapData={mapData}
            dimensions={dimensions}
            layers={layers}
            frame={frame}
            onStatsChange={setStats}
            onSelectLayer={(layer) => { setActiveTab('layers'); setDockCollapsed(false); setSelectedLayer(layer); }}
          />

          {/* Quiet top-left model readout (unboxed text, zero pills, zero pulsing dots) */}
          <div className="pointer-events-none absolute left-5 top-4 z-10 hidden sm:flex items-center gap-2 text-xs text-zinc-200 drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]">
            <span className="font-medium text-white">{mapData.sourceLabel}</span>
            <span aria-hidden="true" className="text-zinc-300">·</span>
            <span className="font-mono tabular-nums">
              {(dimensions.coverageMeters / 1000).toFixed(2)} km span
            </span>
            {stats && dimensions.terrainMode !== 'flat' && stats.maxElevationMeters !== undefined && (
              <>
                <span aria-hidden="true" className="text-zinc-300">·</span>
                <span className="font-mono tabular-nums">
                  Elev {Math.round(stats.minElevationMeters ?? 0)}–{Math.round(stats.maxElevationMeters)} m
                </span>
              </>
            )}
            {stats && (
              <>
                <span aria-hidden="true" className="text-zinc-300">·</span>
                <span className="font-mono tabular-nums">
                  {stats.triangleCount.toLocaleString()} triangles
                </span>
              </>
            )}
          </div>

          {/* Non-blocking export confirmation toast */}
          {toastMessage && (
            <div
              role="status"
              className="pointer-events-none absolute right-5 top-4 z-20 flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-[#2b3038] px-3.5 py-2 text-xs font-medium text-zinc-100 shadow-lg"
            >
              <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <span>{toastMessage}</span>
            </div>
          )}
          </>}
        </main>

        <RightSidebar
          locationControls={<TopBar
        activePresetId={activePresetId}
        onSelectPreset={handleSelectPreset}
        location={location}
        onSearchLocation={handleSearchLocation}
        onStopBuilding={handleStopBuilding}
        onFetchLiveChicago={handleFetchLiveChicago}
        nudgeStepMeters={nudgeStepMeters}
        onChangeNudgeStep={setNudgeStepMeters}
        onNudgeLocation={handleNudgeLocation}
        isLoading={isLoading}
        loadingMessage={loadingMessage}
        errorMessage={errorMessage}
        onCameraPreset={handleCameraPreset}
        onImportConfig={handleImportConfig}
        onExportConfig={handleExportConfig}
        onQuickExport3mf={handleExport3mf}
        isExporting={isExporting}
        sidebarCollapsed={dockCollapsed}
        onToggleSidebar={() => setDockCollapsed((prev) => !prev)}
      />}
          collapsed={dockCollapsed}
          activeTab={activeTab}
          onChangeTab={setActiveTab}
          location={location}
          isLoading={isLoading}
          dimensions={dimensions}
          onChangeDimensions={handleChangeDimensions}
          onSetPrintSize={handleSetPrintSize}
          onMatchRatio={handleMatchRatio}
          onApplyCoverageSpan={handleApplyCoverageSpan}
          layers={layers}
          selectedLayer={selectedLayer}
          onClearSelectedLayer={() => setSelectedLayer(null)}
          onChangeLayers={(patch) => setLayers((prev) => ({ ...prev, ...patch }))}
          frame={frame}
          onChangeFrame={(patch) =>
            setFrame((prev) => {
              const nextStyle = patch.style ?? prev.style;
              const nextRestFoot = patch.restFoot ?? prev.restFoot;
              const forcedMount =
                nextStyle === 'front-tray' && nextRestFoot.mount !== 'adhesive-hub'
                  ? { ...nextRestFoot, mount: 'adhesive-hub' as const }
                  : nextRestFoot;
              return {
                ...prev,
                ...patch,
                restFoot: forcedMount,
                enabled: frameDisabledBySize ? false : nextStyle !== 'none',
              };
            })
          }
          onChangeNameplate={(patch, userEditedText) => {
            if (userEditedText) nameplateEditedRef.current = true;
            setFrame((prev) => ({
              ...prev,
              nameplate: { ...prev.nameplate, ...patch },
            }));
          }}
          stats={stats}
          includeFrameSeparatePlate3mf={includeFrameSeparatePlate3mf}
          onToggleFrameSeparatePlate3mf={setIncludeFrameSeparatePlate3mf}
          print3mfOptions={print3mfOptions}
          onChangePrint3mfOptions={(patch) =>
            setPrint3mfOptions((prev) => ({ ...prev, ...patch }))
          }
          isFastPrintActive={isFastPrintActive}
          onToggleFastPrintPreset={handleToggleFastPrintPreset}
          onExport3mf={handleExport3mf}
          onExportCombinedStl={handleExportCombinedStl}
          onExportMultiPartZip={handleExportMultiPartZip}
          onExportObj={handleExportObj}
          onExportPng={handleExportPng}
          isExporting={isExporting}
        />
      </div>
    </div>
  );
}
