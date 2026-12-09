import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import {
  Camera,
  Download,
  Frame as FrameIcon,
  Layers,
  Lock,
  Package,
  Ruler,
  Unlock,
  Zap,
} from 'lucide-react';
import { computePrintReadiness } from '../lib/export3mf';
import { PRINT_PALETTES, planPrintPalette } from '../lib/printPlanning';
import { formatCoordinatesLabel } from '../lib/geo';
import {
  BUILDING_SWATCHES,
  CONTOUR_SWATCHES,
  ELEVATION_BAND_PALETTES,
  FRAME_SIZE_PRESETS,
  FRAME_SWATCHES,
  LAYER_HEIGHT_OPTIONS,
  NAMEPLATE_FONTS,
  NAMEPLATE_TEXT_SWATCHES,
  PARK_SWATCHES,
  ROAD_SWATCHES,
  WATER_SWATCHES,
  type DimensionsConfig,
  type DockTab,
  type ElevationBandPaletteId,
  type FrameConfig,
  type FrameStyle,
  type LayerHeightMm,
  type LayerStyleConfig,
  type MapLocation,
  type MapShape,
  type ModelStats,
  type NameplateConfig,
  type Print3mfOptions,
  type RestFootConfig,
  type RestFootMount,
  type RestFootStyle,
  type RestFootTiltDeg,
  type RoadStyle,
  type TerrainMode,
  type TileSplitCount,
} from '../types/map';

interface RightSidebarProps {
  locationControls?: ReactNode;
  collapsed: boolean;
  activeTab: DockTab;
  onChangeTab: (tab: DockTab) => void;
  location: MapLocation;
  isLoading: boolean;
  dimensions: DimensionsConfig;
  onChangeDimensions: (patch: Partial<DimensionsConfig>) => void;
  onSetPrintSize: (widthMm: number, heightMm: number, coverageMeters?: number) => void;
  selectedLayer: 'buildings' | 'roads' | 'water' | 'parks' | 'base' | null;
  onClearSelectedLayer: () => void;
  onMatchRatio: () => void;
  onApplyCoverageSpan: (spanMeters: number) => void;
  layers: LayerStyleConfig;
  onChangeLayers: (patch: Partial<LayerStyleConfig>) => void;
  frame: FrameConfig;
  onChangeFrame: (patch: Partial<FrameConfig>) => void;
  onChangeNameplate: (patch: Partial<NameplateConfig>, userEditedText?: boolean) => void;
  stats: ModelStats | null;
  includeFrameSeparatePlate3mf: boolean;
  onToggleFrameSeparatePlate3mf: (include: boolean) => void;
  print3mfOptions: Print3mfOptions;
  onChangePrint3mfOptions: (patch: Partial<Print3mfOptions>) => void;
  isFastPrintActive: boolean;
  onToggleFastPrintPreset: () => void;
  onExport3mf: () => void;
  onExportCombinedStl: () => void;
  onExportMultiPartZip: () => void;
  onExportObj: () => void;
  onExportPng: () => void;
  isExporting: boolean;
}

export function RightSidebar({
  collapsed,
  locationControls,
  activeTab,
  onChangeTab,
  location,
  isLoading,
  dimensions,
  onChangeDimensions,
  onSetPrintSize,
  selectedLayer,
  onClearSelectedLayer,
  onMatchRatio,
  onApplyCoverageSpan,
  layers,
  onChangeLayers,
  frame,
  onChangeFrame,
  onChangeNameplate,
  stats,
  includeFrameSeparatePlate3mf,
  onToggleFrameSeparatePlate3mf,
  print3mfOptions,
  onChangePrint3mfOptions,
  isFastPrintActive,
  onToggleFastPrintPreset,
  onExport3mf,
  onExportCombinedStl,
  onExportMultiPartZip,
  onExportObj,
  onExportPng,
  isExporting,
}: RightSidebarProps) {
  const [pendingSpan, setPendingSpan] = useState(dimensions.coverageMeters);
  const [showPalettePreview, setShowPalettePreview] = useState(false);
  const [settingsSearch, setSettingsSearch] = useState('');
  const [printer, setPrinter] = useState<'A1' | 'P2S'>('P2S');
  const [filamentBudget, setFilamentBudget] = useState(4);
  const [paletteId, setPaletteId] = useState<(typeof PRINT_PALETTES)[number]['id']>('norholm');
  const [lockScale, setLockScale] = useState(false);

  useEffect(() => {
    setPendingSpan(dimensions.coverageMeters);
  }, [dimensions.coverageMeters]);

  if (collapsed) {
    return null;
  }

  const effectiveH =
    dimensions.mapShape === 'circle' || dimensions.mapShape === 'hexagon'
      ? dimensions.widthMm
      : dimensions.heightMm;
  const frameDisabledBySize = Math.max(dimensions.widthMm, effectiveH) > 350;
  const isSplit = dimensions.tileSplitCols > 1 || dimensions.tileSplitRows > 1;
  const isRearFrame =
    !frameDisabledBySize &&
    (frame.style === 'rear-beveled' ||
      frame.style === 'rear-shadowbox' ||
      frame.style === 'rear-gallery');
  const isFrontTray = !frameDisabledBySize && frame.style === 'front-tray';
  const isPhysicalFrame = isRearFrame || isFrontTray;
  const isBaseBorder = !frameDisabledBySize && frame.style === 'base-border';

  const readiness = computePrintReadiness(
    dimensions,
    layers,
    frame,
    includeFrameSeparatePlate3mf,
    stats,
    print3mfOptions,
  );
  const reducedLayers: LayerStyleConfig = { ...layers, parksColor: layers.baseColor, roadColor: layers.buildingColor, contourColor: layers.buildingColor, elevationBandsEnabled: false };
  const reducedFrame: FrameConfig = { ...frame, frameColorHex: layers.buildingColor, backPlateColorHex: layers.buildingColor, nameplate: { ...frame.nameplate, textColor: layers.buildingColor } };
  const reducedReadiness = computePrintReadiness(dimensions, reducedLayers, reducedFrame, includeFrameSeparatePlate3mf, stats, print3mfOptions);
  const coordFormatted = formatCoordinatesLabel(location.lat, location.lng);
  const palette = PRINT_PALETTES.find(p => p.id === paletteId)!;
  const planned = planPrintPalette(palette, filamentBudget, layers, frame);
  const plannedReadiness = computePrintReadiness(dimensions, planned.layers, planned.frame, includeFrameSeparatePlate3mf, stats, print3mfOptions);
  const mapScale = Math.round(dimensions.coverageMeters * 1000 / dimensions.widthMm);
  const safeBedMm = 245; // 256 mm bed, with at least 5.5 mm per side for placement.
  const fitFactor = Math.min(1, safeBedMm / Math.max(readiness.tileWidthMm, readiness.tileHeightMm));
  const settingsIndex: Array<{ label: string; tab: DockTab; anchor: string; keywords: string }> = [
    {label:'Map shape',tab:'format',anchor:'shape',keywords:'rectangle circle hexagon radius'},
    {label:'Map size and scale',tab:'format',anchor:'size',keywords:'width height coverage printer'},
    {label:'Terrain and buildings',tab:'format',anchor:'terrain',keywords:'relief height thickness'},
    {label:'Print geometry',tab:'format',anchor:'guards',keywords:'nozzle snap minimum road simplify'},
    {label:'Buildings and colors',tab:'layers',anchor:'buildings',keywords:'architecture filament'},
    {label:'Roads and colors',tab:'layers',anchor:'roads',keywords:'streets paths'},
    {label:'Water and colors',tab:'layers',anchor:'water',keywords:'river lake sea'},
    {label:'Parks and nature',tab:'layers',anchor:'parks',keywords:'greenery land cover'},
    {label:'Elevation colors',tab:'layers',anchor:'contours',keywords:'contours height bands terrain palette'},
    {label:'Frame and nameplate',tab:'frame',anchor:'frame',keywords:'border label text'},
    {label:'3MF and print',tab:'export',anchor:'export',keywords:'download plate filament'},
  ];
  const searchResults = settingsSearch.trim() ? settingsIndex.filter(item => `${item.label} ${item.keywords}`.toLowerCase().includes(settingsSearch.trim().toLowerCase())) : [];
  const goToSetting = (tab: DockTab, anchor: string) => {
    onChangeTab(tab);
    setSettingsSearch('');
    window.setTimeout(() => { const target = document.querySelector(`[data-map-anchor="${anchor}"]`); const disclosure = target?.closest('details'); if (disclosure) disclosure.open = true; target?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 50);
  };

  const updateRestFoot = (patch: Partial<RestFootConfig>) => {
    onChangeFrame({ restFoot: { ...frame.restFoot, ...patch } });
  };

  const handleSelectSizePreset = (presetId: string) => {
    const preset = FRAME_SIZE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    if (preset.id === 'custom') {
      onChangeDimensions({ presetId: 'custom' });
      return;
    }
    const isLandscape = dimensions.orientation === 'landscape';
    const w = isLandscape
      ? Math.max(preset.widthMm, preset.heightMm)
      : Math.min(preset.widthMm, preset.heightMm);
    const h = isLandscape
      ? Math.min(preset.widthMm, preset.heightMm)
      : Math.max(preset.widthMm, preset.heightMm);
    onChangeDimensions({
      presetId: preset.id,
      widthMm: w,
      heightMm: h,
    });
  };

  const handleOrientationChange = (next: 'portrait' | 'landscape') => {
    if (next === dimensions.orientation) return;
    const w =
      next === 'landscape'
        ? Math.max(dimensions.widthMm, dimensions.heightMm)
        : Math.min(dimensions.widthMm, dimensions.heightMm);
    const h =
      next === 'landscape'
        ? Math.min(dimensions.widthMm, dimensions.heightMm)
        : Math.max(dimensions.widthMm, dimensions.heightMm);
    onChangeDimensions({ orientation: next, widthMm: w, heightMm: h });
  };

  const handleWidthSliderChange = (nextW: number) => {
    if (dimensions.mapShape === 'circle' || dimensions.mapShape === 'hexagon') {
      onChangeDimensions({ presetId: 'custom', widthMm: nextW, heightMm: nextW });
      return;
    }
    if (dimensions.aspectLocked && dimensions.widthMm > 0) {
      const ratio = dimensions.heightMm / dimensions.widthMm;
      const nextH = Math.max(100, Math.min(1000, Math.round(nextW * ratio)));
      onChangeDimensions({ presetId: 'custom', widthMm: nextW, heightMm: nextH });
    } else {
      onChangeDimensions({ presetId: 'custom', widthMm: nextW });
    }
  };

  const handleHeightSliderChange = (nextH: number) => {
    if (dimensions.aspectLocked && dimensions.heightMm > 0) {
      const ratio = dimensions.widthMm / dimensions.heightMm;
      const nextW = Math.max(100, Math.min(1000, Math.round(nextH * ratio)));
      onChangeDimensions({ presetId: 'custom', widthMm: nextW, heightMm: nextH });
    } else {
      onChangeDimensions({ presetId: 'custom', heightMm: nextH });
    }
  };

  const tabs: Array<{ id: DockTab; label: string; icon: typeof Ruler }> = [
    { id: 'format', label: 'Shape', icon: Ruler },
    { id: 'layers', label: 'Layers', icon: Layers },
    { id: 'frame', label: 'Frame', icon: FrameIcon },
    { id: 'export', label: 'Export', icon: Package },
  ];

  return (
    <aside
      aria-label="Map studio controls"
      className="relative z-10 flex h-full w-[372px] max-w-[92vw] shrink-0 flex-col border-l border-[#454c59] bg-[#313640]"
    >
      {locationControls}
      <div className="map-settings-search">
        <label htmlFor="map-settings-query">Find a setting</label>
        <input id="map-settings-query" type="search" placeholder="Search size, colors, frame…" value={settingsSearch} onChange={event => setSettingsSearch(event.target.value)} />
        {settingsSearch && <div className="map-settings-results" role="list" aria-label="Matching settings">
          {searchResults.length ? searchResults.map(item => <button type="button" role="listitem" key={item.label} onClick={() => goToSetting(item.tab, item.anchor)}>{item.label}<small>{item.tab === 'format' ? 'Shape' : item.tab}</small></button>) : <span>No matching settings</span>}
        </div>}
      </div>
      <details className="map-print-planner">
        <summary>Print planning <span>{readiness.filaments.length} colors · {readiness.tileWidthMm} × {readiness.tileHeightMm} mm per plate</span></summary>
        <div className="map-planner-body">
          <div className="map-planner-row"><label>Printer<select value={printer} onChange={event => setPrinter(event.target.value as 'A1' | 'P2S')}><option>A1</option><option>P2S</option></select></label><span>256 × 256 mm bed</span></div>
          <div className="map-planner-row"><label>Map width (mm)<input type="number" min="100" max="1000" value={dimensions.widthMm} onChange={event => { const width = Number(event.target.value); if (width >= 100 && width <= 1000) onSetPrintSize(width, dimensions.aspectLocked ? Math.round(dimensions.heightMm * width / dimensions.widthMm) : dimensions.heightMm, lockScale ? Math.round(dimensions.coverageMeters * width / dimensions.widthMm) : undefined); }}/></label><label>Map height (mm)<input type="number" min="100" max="1000" value={dimensions.heightMm} onChange={event => { const height = Number(event.target.value); if (height >= 100 && height <= 1000) onSetPrintSize(dimensions.widthMm, height, undefined); }}/></label></div>
          <label className="map-planner-check"><input type="checkbox" checked={lockScale} onChange={event => setLockScale(event.target.checked)}/> Keep scale when width changes</label>
          <p>Approximate scale 1:{mapScale.toLocaleString()} · {dimensions.coverageMeters.toLocaleString()} m across</p>
          <p className={fitFactor < 1 ? 'map-print-warning' : ''}>{fitFactor < 1 ? `Exceeds ${printer} safe area (${safeBedMm} × ${safeBedMm} mm) per plate.` : `Fits the ${printer} safe area (${safeBedMm} × ${safeBedMm} mm) per plate.`}</p>
          {fitFactor < 1 && <button type="button" className="map-secondary-button" onClick={() => onSetPrintSize(Math.max(100, Math.floor(dimensions.widthMm * fitFactor)), Math.max(100, Math.floor(dimensions.heightMm * fitFactor)), lockScale ? Math.round(dimensions.coverageMeters * fitFactor) : undefined)}>Fit to {printer} bed</button>}
          <div className="map-planner-row"><label>Available filaments<select value={filamentBudget} onChange={event => setFilamentBudget(Number(event.target.value))}>{[1,2,3,4].map(n => <option key={n} value={n}>{n}</option>)}</select></label><span>{readiness.filaments.length} currently required</span></div>
          <label>Suggested palette<select value={paletteId} onChange={event => setPaletteId(event.target.value as typeof paletteId)}>{PRINT_PALETTES.map(p => <option key={p.id} value={p.id}>{p.name} · {p.description}</option>)}</select></label>
          <div className="map-palette-preview">{[...new Set([planned.layers.baseColor, planned.layers.buildingColor, planned.layers.roadColor, planned.layers.waterColor])].map(color => <span key={color} style={{background:color}} title={color}/>)}</div>
          <p>Proposed: {plannedReadiness.filaments.length} filament{plannedReadiness.filaments.length === 1 ? '' : 's'} across all exported parts. Elevation bands become a single base color.</p>
          <button type="button" className="map-secondary-button" onClick={() => { onChangeLayers(planned.layers); onChangeFrame(planned.frame); }}>Apply palette</button>
          {plannedReadiness.filaments.length > filamentBudget && <p className="map-print-warning">The current frame or separate parts still add colors. Check Export before printing.</p>}
        </div>
      </details>
      {selectedLayer && <div className="map-selected-layer" role="region" aria-label={`${selectedLayer} color`}>
        <div><strong>{selectedLayer === 'parks' ? 'Nature' : selectedLayer.charAt(0).toUpperCase() + selectedLayer.slice(1)}</strong><button type="button" onClick={onClearSelectedLayer} aria-label="Close selected layer">×</button></div>
        <p>Selected in the 3D preview. Change this layer’s color.</p>
        <label>Color <input type="color" value={selectedLayer === 'base' ? layers.baseColor : selectedLayer === 'buildings' ? layers.buildingColor : selectedLayer === 'roads' ? layers.roadColor : selectedLayer === 'water' ? layers.waterColor : layers.parksColor} onChange={event => {
          const value = event.target.value;
          if (selectedLayer === 'base') onChangeLayers({baseColor:value});
          if (selectedLayer === 'buildings') onChangeLayers({buildingColor:value});
          if (selectedLayer === 'roads') onChangeLayers({roadColor:value,roadsColored:true});
          if (selectedLayer === 'water') onChangeLayers({waterColor:value,waterColored:true});
          if (selectedLayer === 'parks') onChangeLayers({parksColor:value,parksColored:true});
        }}/></label>
      </div>}
      {/* Persistent Model Spec & Explode Strip */}
      <div className="shrink-0 border-b border-[#454c59] bg-[#2d323b] px-4 py-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs text-zinc-300">
          <span className="truncate font-semibold text-zinc-100">{location.displayName}</span>
          <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums whitespace-nowrap shrink-0">
            <span className="text-zinc-200" title={stats ? "Overall size including frame" : "Map size"} aria-label={stats ? "Overall size including frame" : "Map size"}>
              {stats
                ? `${stats.outerWidthMm}×${stats.outerHeightMm}mm`
                : `${dimensions.widthMm}×${effectiveH}mm`}
            </span>
            {(dimensions.tileSplitCols > 1 || dimensions.tileSplitRows > 1) && (
              <>
                <span aria-hidden="true" className="text-zinc-500">·</span>
                <span>
                  {dimensions.tileSplitCols}×{dimensions.tileSplitRows}
                </span>
              </>
            )}
            {stats && (
              <>
                <span aria-hidden="true" className="text-zinc-500">·</span>
                <span>{stats.buildingCount.toLocaleString()} bldgs</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <label
            htmlFor="sidebar-explode"
            className="text-[11px] font-medium text-zinc-300 whitespace-nowrap"
          >
            Explode Layers
          </label>
          <input
            id="sidebar-explode"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={dimensions.explodeFactor}
            onChange={(e) => onChangeDimensions({ explodeFactor: parseFloat(e.target.value) })}
            className="studio-slider flex-1"
          />
          <span className="w-8 text-right font-mono text-[11px] text-zinc-200 tabular-nums">
            {Math.round(dimensions.explodeFactor * 100)}%
          </span>
        </div>
      </div>

      {/* 4-Group Segmented Sidebar Navigation */}
      <div className="grid shrink-0 grid-cols-4 gap-1 border-b border-[#454c59] bg-[#343a44] px-3 py-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onChangeTab(t.id)}
              className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-blue-600 text-white'
                  : 'text-zinc-300 hover:bg-[#3f4654] hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Workbench Panel Body */}
      <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
        {/* TAB 1: SHAPE, DIMENSIONS & TERRAIN RELIEF */}
        {activeTab === 'format' && (
          <div className="space-y-4">
            {/* Section 1: Map & Frame Shape */}
            <section className="space-y-2" data-map-anchor="shape">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-100">Map &amp; Frame Shape</span>
                {dimensions.mapShape === 'rounded-square' && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-zinc-300">Radius</span>
                    <input
                      type="range"
                      min={4}
                      max={32}
                      step={2}
                      value={dimensions.cornerRadiusMm}
                      onChange={(e) =>
                        onChangeDimensions({ cornerRadiusMm: Number(e.target.value) })
                      }
                      className="studio-slider w-16"
                      aria-label="Corner radius in millimeters"
                    />
                    <span className="font-mono text-[10px] text-zinc-100 tabular-nums">
                      {dimensions.cornerRadiusMm}mm
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-4 gap-1 rounded-md border border-[#454c59] bg-[#252931] p-0.5">
                {(
                  [
                    { id: 'rectangle', label: 'Rectangle' },
                    { id: 'rounded-square', label: 'Rounded' },
                    { id: 'circle', label: 'Circle' },
                    { id: 'hexagon', label: 'Hexagon' },
                  ] as Array<{ id: MapShape; label: string }>
                ).map((shape) => (
                  <button
                    key={shape.id}
                    type="button"
                    onClick={() =>
                      onChangeDimensions({
                        mapShape: shape.id,
                        ...(shape.id === 'circle' || shape.id === 'hexagon'
                          ? { heightMm: dimensions.widthMm }
                          : {}),
                      })
                    }
                    className={`rounded px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      dimensions.mapShape === shape.id
                        ? 'bg-[#434a58] text-white shadow-xs'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {shape.label}
                  </button>
                ))}
              </div>
            </section>

            {/* Section 2: Physical Footprint, Presets & Aspect Lock */}
            <section className="space-y-2.5 border-t border-[#434a56] pt-3.5" data-map-anchor="size">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-semibold text-zinc-100">Map size</span>
                {dimensions.mapShape !== 'circle' && dimensions.mapShape !== 'hexagon' ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onChangeDimensions({ aspectLocked: !dimensions.aspectLocked })
                      }
                      title={
                        dimensions.aspectLocked
                          ? 'Unlock width/height aspect ratio'
                          : 'Lock current width/height aspect ratio'
                      }
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                        dimensions.aspectLocked
                          ? 'border-blue-500 bg-blue-600/25 text-blue-200'
                          : 'border-[#454c59] bg-[#252931] text-zinc-300 hover:text-white'
                      }`}
                    >
                      {dimensions.aspectLocked ? (
                        <Lock className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <Unlock className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>Lock</span>
                    </button>
                    <button
                      type="button"
                      onClick={onMatchRatio}
                      title="Match physical dimensions to current map aspect ratio"
                      className="rounded border border-[#454c59] bg-[#252931] px-1.5 py-0.5 text-[10px] font-medium text-zinc-200 hover:bg-[#3b414d] hover:text-white cursor-pointer whitespace-nowrap"
                    >
                      Match Ratio
                    </button>
                    <div className="flex items-center gap-0.5 rounded-md border border-[#454c59] bg-[#252931] p-0.5">
                      {(['portrait', 'landscape'] as const).map((dir) => (
                        <button
                          key={dir}
                          type="button"
                          onClick={() => handleOrientationChange(dir)}
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                            dimensions.orientation === dir
                              ? 'bg-[#434a58] text-white shadow-xs'
                              : 'text-zinc-300 hover:text-white'
                          }`}
                        >
                          {dir === 'portrait' ? 'Portrait' : 'Landscape'}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <span className="text-[11px] font-medium text-zinc-400">Symmetric 1:1</span>
                )}
              </div>

              <p className="text-[11px] text-zinc-400">Overall size including frame: {stats ? `${stats.outerWidthMm} × ${stats.outerHeightMm} mm` : 'updates with preview'}</p>
              <div className="grid grid-cols-3 gap-1.5">
                {FRAME_SIZE_PRESETS.map((preset) => {
                  const active = dimensions.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectSizePreset(preset.id)}
                      className={`rounded-md border px-2 py-1.5 text-left text-xs font-medium transition-colors cursor-pointer whitespace-nowrap truncate ${
                        active
                          ? 'border-blue-500 bg-blue-600/25 text-blue-200'
                          : 'border-[#4b5362] bg-[#383e49] text-zinc-200 hover:bg-[#434a57]'
                      }`}
                    >
                      {preset.shortLabel}
                    </button>
                  );
                })}
              </div>

              {dimensions.mapShape === 'circle' || dimensions.mapShape === 'hexagon' ? (
                <div className="space-y-1 pt-0.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-300">
                      {dimensions.mapShape === 'circle' ? 'Diameter' : 'Hex Span'}
                    </span>
                    <span className="font-mono font-medium text-zinc-100 tabular-nums">
                      {dimensions.widthMm} mm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={100}
                    max={1000}
                    step={1}
                    value={Math.max(100, Math.min(1000, dimensions.widthMm))}
                    onChange={(e) => handleWidthSliderChange(Number(e.target.value))}
                    className="studio-slider w-full"
                    aria-label={
                      dimensions.mapShape === 'circle'
                        ? 'Map diameter in millimeters'
                        : 'Hexagon span in millimeters'
                    }
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 pt-0.5">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-300">Width</span>
                      <span className="font-mono font-medium text-zinc-100 tabular-nums">
                        {dimensions.widthMm} mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min={100}
                      max={1000}
                      step={1}
                      value={Math.max(100, Math.min(1000, dimensions.widthMm))}
                      onChange={(e) => handleWidthSliderChange(Number(e.target.value))}
                      className="studio-slider w-full"
                      aria-label="Map width in millimeters"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-300">Height</span>
                      <span className="font-mono font-medium text-zinc-100 tabular-nums">
                        {dimensions.heightMm} mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min={100}
                      max={1000}
                      step={1}
                      value={Math.max(100, Math.min(1000, dimensions.heightMm))}
                      onChange={(e) => handleHeightSliderChange(Number(e.target.value))}
                      className="studio-slider w-full"
                      aria-label="Map height in millimeters"
                    />
                  </div>
                </div>
              )}

              {frameDisabledBySize && (
                <p className="text-[11px] text-amber-300">
                  Sizes &gt; 350 mm disable Frame, Back Plate &amp; Kickstand automatically (Name Plate stays active).
                </p>
              )}
            </section>

            {/* Section 3: Coverage Span & Terrain Elevation */}
            <section className="space-y-3 border-t border-[#434a56] pt-3.5" data-map-anchor="terrain">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-100">Map Area Span</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono tabular-nums text-zinc-100">
                      {(pendingSpan / 1000).toFixed(2)} km
                    </span>
                    {pendingSpan !== dimensions.coverageMeters && (
                      <button
                        type="button"
                        onClick={() => onApplyCoverageSpan(pendingSpan)}
                        disabled={isLoading}
                        className="rounded bg-blue-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-blue-500 cursor-pointer whitespace-nowrap"
                      >
                        Apply
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="range"
                  min={500}
                  max={2200}
                  step={100}
                  value={pendingSpan}
                  onChange={(e) => setPendingSpan(Number(e.target.value))}
                  className="studio-slider w-full"
                  aria-label="Map area coverage span in meters"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-100">Terrain Elevation</span>
                  <div className="flex items-center gap-0.5 rounded-md border border-[#454c59] bg-[#252931] p-0.5">
                    {(
                      [
                        { id: 'flat', label: 'Flat' },
                        { id: 'smooth', label: 'Smooth' },
                        { id: 'stepped', label: 'Stepped' },
                      ] as Array<{ id: TerrainMode; label: string }>
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => onChangeDimensions({ terrainMode: mode.id })}
                        className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          dimensions.terrainMode === mode.id
                            ? 'bg-[#434a58] text-white shadow-xs'
                            : 'text-zinc-300 hover:text-white'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>

                {dimensions.terrainMode !== 'flat' && (
                  <div
                    className={`grid gap-3 ${
                      dimensions.terrainMode === 'stepped' ? 'grid-cols-2' : 'grid-cols-1'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-300">Terrain Relief</span>
                        <span className="font-mono text-zinc-100 tabular-nums">
                          {dimensions.terrainExaggeration.toFixed(1)}×
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={4.0}
                        step={0.1}
                        value={dimensions.terrainExaggeration}
                        onChange={(e) =>
                          onChangeDimensions({
                            terrainExaggeration: parseFloat(e.target.value),
                          })
                        }
                        className="studio-slider w-full"
                        aria-label="Terrain elevation exaggeration"
                      />
                    </div>

                    {dimensions.terrainMode === 'stepped' && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-zinc-300">Topo Steps</span>
                          <span className="font-mono text-zinc-100 tabular-nums">
                            {dimensions.terrainStepCount}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={4}
                          max={14}
                          step={1}
                          value={dimensions.terrainStepCount}
                          onChange={(e) =>
                            onChangeDimensions({ terrainStepCount: Number(e.target.value) })
                          }
                          className="studio-slider w-full"
                          aria-label="Number of stepped topographic layers"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-2 border-t border-[#434a56]/60 pt-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-100">Layer Height</span>
                  <div className="flex items-center gap-0.5 rounded-md border border-[#454c59] bg-[#252931] p-0.5">
                    {LAYER_HEIGHT_OPTIONS.map((lh: LayerHeightMm) => (
                      <button
                        key={lh}
                        type="button"
                        onClick={() =>
                          onChangeDimensions({
                            layerHeightMm: lh,
                            baseThicknessMm: Number((dimensions.baseLayers * lh).toFixed(2)),
                          })
                        }
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium transition-colors cursor-pointer ${
                          dimensions.layerHeightMm === lh
                            ? 'bg-[#434a58] text-white shadow-xs'
                            : 'text-zinc-300 hover:text-white'
                        }`}
                      >
                        {lh.toFixed(2)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5 pt-0.5">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-zinc-300">Building height scale</span>
                      <span className="font-mono tabular-nums text-zinc-100">
                        {dimensions.heightScale.toFixed(1)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2.5}
                      step={0.1}
                      value={dimensions.heightScale}
                      onChange={(e) =>
                        onChangeDimensions({ heightScale: parseFloat(e.target.value) })
                      }
                      className="studio-slider w-full"
                      aria-label="Building height exaggeration"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-zinc-300">Base thickness</span>
                      <span className="font-mono tabular-nums text-zinc-100">
                        {(dimensions.baseLayers * dimensions.layerHeightMm).toFixed(1)} mm · {dimensions.baseLayers} layers
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={12}
                      step={1}
                      value={dimensions.baseLayers}
                      onChange={(e) => {
                        const layersCount = Number(e.target.value);
                        onChangeDimensions({
                          baseLayers: layersCount,
                          baseThicknessMm: Number(
                            (layersCount * dimensions.layerHeightMm).toFixed(2),
                          ),
                        });
                      }}
                      className="studio-slider w-full"
                      aria-label="Base backing layers (1 to 12)"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-zinc-300">Crop</span>
                      <span className="font-mono tabular-nums text-zinc-100">
                        {dimensions.cropBufferMm.toFixed(1)}mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={5}
                      step={0.5}
                      value={dimensions.cropBufferMm}
                      onChange={(e) =>
                        onChangeDimensions({ cropBufferMm: parseFloat(e.target.value) })
                      }
                      className="studio-slider w-full"
                      aria-label="Map border crop buffer in millimeters"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Less-used safeguards remain searchable without crowding the default view. */}
            <details className="map-advanced-settings">
              <summary>Advanced print geometry</summary>
            <section className="space-y-2 border-t border-[#434a56] pt-3.5 text-xs" data-map-anchor="guards">
              <span className="block text-xs font-semibold text-zinc-100">
                Print Geometry Guards
              </span>

              <div className="space-y-1.5 text-[11px] text-zinc-300">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={dimensions.layerSnapEnabled}
                    onChange={(e) => onChangeDimensions({ layerSnapEnabled: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-[#565f70] accent-blue-500 cursor-pointer"
                  />
                  <span>{dimensions.layerHeightMm.toFixed(2)} mm vertical layer snap</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={dimensions.enforceMinRoadWidth}
                    onChange={(e) => onChangeDimensions({ enforceMinRoadWidth: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-[#565f70] accent-blue-500 cursor-pointer"
                  />
                  <span>0.4 mm nozzle road floor (≥ 0.45 mm)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={dimensions.simplifyForPrint}
                    onChange={(e) => onChangeDimensions({ simplifyForPrint: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-[#565f70] accent-blue-500 cursor-pointer"
                  />
                  <span>0.4 mm mesh simplify &amp; micro-culling</span>
                </label>

                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={dimensions.capTallBuildings}
                      onChange={(e) => onChangeDimensions({ capTallBuildings: e.target.checked })}
                      className="h-3.5 w-3.5 rounded border-[#565f70] accent-blue-500 cursor-pointer"
                    />
                    <span>Cap skyscrapers</span>
                  </label>

                  {dimensions.capTallBuildings && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="range"
                        min={12}
                        max={40}
                        step={2}
                        value={dimensions.maxBuildingHeightMm}
                        onChange={(e) =>
                          onChangeDimensions({
                            maxBuildingHeightMm: Number(e.target.value),
                          })
                        }
                        className="studio-slider w-20"
                        aria-label="Maximum compressed skyscraper height in millimeters"
                      />
                      <span className="font-mono text-[11px] text-zinc-100 tabular-nums">
                        {dimensions.maxBuildingHeightMm}mm
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </section>
            </details>
          </div>
        )}

        {/* TAB 2: LAYERS & OPTIONAL COLORS */}
        {activeTab === 'layers' && (
          <div className="space-y-3.5">
            {/* 1. Buildings */}
            <section className="space-y-2" data-map-anchor="buildings">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-100">Buildings</span>
                <button
                  type="button"
                  onClick={() => onChangeLayers({ buildingsVisible: !layers.buildingsVisible })}
                  className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    layers.buildingsVisible
                      ? 'bg-zinc-100 text-zinc-900'
                      : 'border border-[#4b5362] bg-[#252931] text-zinc-400'
                  }`}
                >
                  {layers.buildingsVisible ? 'Shown' : 'Hidden'}
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                {BUILDING_SWATCHES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    title={s.label}
                    aria-label={s.label}
                    disabled={!layers.buildingsVisible}
                    onClick={() => onChangeLayers({ buildingColor: s.hex })}
                    style={{ backgroundColor: s.hex }}
                    className={`h-6 w-6 rounded-md border transition-transform cursor-pointer disabled:opacity-35 ${
                      layers.buildingColor === s.hex
                        ? 'border-white ring-2 ring-blue-500 ring-offset-1 ring-offset-[#313640] scale-105'
                        : 'border-white/25 hover:scale-105'
                    }`}
                  />
                ))}
                <label
                  title="Custom building color"
                  className="flex h-6 w-9 cursor-pointer items-center justify-center rounded-md border border-[#4b5362] bg-[#3b414d] text-[10px] font-medium text-zinc-200 hover:bg-[#464d5b]"
                >
                  <span>Hex</span>
                  <input
                    type="color"
                    disabled={!layers.buildingsVisible}
                    value={layers.buildingColor}
                    onChange={(e) => onChangeLayers({ buildingColor: e.target.value })}
                    className="sr-only"
                  />
                </label>
              </div>
            </section>

            {/* 2. Roads */}
            <section className="space-y-2 border-t border-[#434a56] pt-3" data-map-anchor="roads">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-100">Roads</span>
                <div className="flex items-center gap-1.5">
                  <div className="flex items-center gap-0.5 rounded-md border border-[#454c59] bg-[#252931] p-0.5">
                    {(['raised', 'engraved', 'off'] as RoadStyle[]).map((style) => (
                      <button
                        key={style}
                        type="button"
                        onClick={() => onChangeLayers({ roadsStyle: style })}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                          layers.roadsStyle === style
                            ? 'bg-[#434a58] text-white shadow-xs'
                            : 'text-zinc-300 hover:text-white'
                        }`}
                      >
                        {style}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={layers.roadsStyle === 'off'}
                    onClick={() => onChangeLayers({ roadsColored: !layers.roadsColored })}
                    className={`rounded px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                      layers.roadsColored
                        ? 'bg-blue-600 text-white'
                        : 'border border-[#4b5362] bg-[#252931] text-zinc-300'
                    }`}
                  >
                    {layers.roadsColored ? 'Color' : 'Mono'}
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {ROAD_SWATCHES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    title={s.label}
                    aria-label={s.label}
                    disabled={layers.roadsStyle === 'off'}
                    onClick={() => onChangeLayers({ roadsColored: true, roadColor: s.hex })}
                    style={{ backgroundColor: s.hex }}
                    className={`h-6 w-6 rounded-md border transition-transform cursor-pointer disabled:opacity-35 ${
                      layers.roadsColored && layers.roadColor === s.hex
                        ? 'border-white ring-2 ring-blue-500 ring-offset-1 ring-offset-[#313640] scale-105'
                        : 'border-white/25 hover:scale-105'
                    }`}
                  />
                ))}
                <label
                  title="Custom road color"
                  className="flex h-6 w-9 cursor-pointer items-center justify-center rounded-md border border-[#4b5362] bg-[#3b414d] text-[10px] font-medium text-zinc-200 hover:bg-[#464d5b]"
                >
                  <span>Hex</span>
                  <input
                    type="color"
                    disabled={layers.roadsStyle === 'off'}
                    value={layers.roadColor}
                    onChange={(e) =>
                      onChangeLayers({ roadsColored: true, roadColor: e.target.value })
                    }
                    className="sr-only"
                  />
                </label>
              </div>
            </section>

            {/* 3. Water */}
            <section className="space-y-2 border-t border-[#434a56] pt-3" data-map-anchor="water">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-100">Water</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeLayers({ waterVisible: !layers.waterVisible })}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                      layers.waterVisible
                        ? 'bg-zinc-100 text-zinc-900'
                        : 'border border-[#4b5362] bg-[#252931] text-zinc-400'
                    }`}
                  >
                    {layers.waterVisible ? 'Shown' : 'Hidden'}
                  </button>
                  <button
                    type="button"
                    disabled={!layers.waterVisible}
                    onClick={() => onChangeLayers({ waterColored: !layers.waterColored })}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                      layers.waterColored
                        ? 'bg-blue-600 text-white'
                        : 'border border-[#4b5362] bg-[#252931] text-zinc-300'
                    }`}
                  >
                    {layers.waterColored ? 'Color' : 'Mono'}
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {WATER_SWATCHES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    title={s.label}
                    aria-label={s.label}
                    disabled={!layers.waterVisible}
                    onClick={() => onChangeLayers({ waterColored: true, waterColor: s.hex })}
                    style={{ backgroundColor: s.hex }}
                    className={`h-6 w-6 rounded-md border transition-transform cursor-pointer disabled:opacity-35 ${
                      layers.waterColored && layers.waterColor === s.hex
                        ? 'border-white ring-2 ring-blue-500 ring-offset-1 ring-offset-[#313640] scale-105'
                        : 'border-white/25 hover:scale-105'
                    }`}
                  />
                ))}
                <label
                  title="Custom water color"
                  className="flex h-6 w-9 cursor-pointer items-center justify-center rounded-md border border-[#4b5362] bg-[#3b414d] text-[10px] font-medium text-zinc-200 hover:bg-[#464d5b]"
                >
                  <span>Hex</span>
                  <input
                    type="color"
                    disabled={!layers.waterVisible}
                    value={layers.waterColor}
                    onChange={(e) =>
                      onChangeLayers({ waterColored: true, waterColor: e.target.value })
                    }
                    className="sr-only"
                  />
                </label>
              </div>
            </section>

            {/* 4. Parks */}
            <section className="space-y-2 border-t border-[#434a56] pt-3" data-map-anchor="parks">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-100">Parks &amp; Nature</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeLayers({ parksVisible: !layers.parksVisible })}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                      layers.parksVisible
                        ? 'bg-zinc-100 text-zinc-900'
                        : 'border border-[#4b5362] bg-[#252931] text-zinc-400'
                    }`}
                  >
                    {layers.parksVisible ? 'Shown' : 'Hidden'}
                  </button>
                  <button
                    type="button"
                    disabled={!layers.parksVisible}
                    onClick={() => onChangeLayers({ parksColored: !layers.parksColored })}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                      layers.parksColored
                        ? 'bg-blue-600 text-white'
                        : 'border border-[#4b5362] bg-[#252931] text-zinc-300'
                    }`}
                  >
                    {layers.parksColored ? 'Color' : 'Mono'}
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {PARK_SWATCHES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    title={s.label}
                    aria-label={s.label}
                    disabled={!layers.parksVisible}
                    onClick={() => onChangeLayers({ parksColored: true, parksColor: s.hex })}
                    style={{ backgroundColor: s.hex }}
                    className={`h-6 w-6 rounded-md border transition-transform cursor-pointer disabled:opacity-35 ${
                      layers.parksColored && layers.parksColor === s.hex
                        ? 'border-white ring-2 ring-blue-500 ring-offset-1 ring-offset-[#313640] scale-105'
                        : 'border-white/25 hover:scale-105'
                    }`}
                  />
                ))}
                <label
                  title="Custom parks color"
                  className="flex h-6 w-9 cursor-pointer items-center justify-center rounded-md border border-[#4b5362] bg-[#3b414d] text-[10px] font-medium text-zinc-200 hover:bg-[#464d5b]"
                >
                  <span>Hex</span>
                  <input
                    type="color"
                    disabled={!layers.parksVisible}
                    value={layers.parksColor}
                    onChange={(e) =>
                      onChangeLayers({ parksColored: true, parksColor: e.target.value })
                    }
                    className="sr-only"
                  />
                </label>
              </div>
            </section>

            <details className="map-advanced-settings">
              <summary>Advanced terrain colors</summary>
            {/* 5. Topographic Elevation Bands */}
            <section className="space-y-2 border-t border-[#434a56] pt-3" data-map-anchor="contours">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-100">Elevation Bands</span>
                <button
                  type="button"
                  onClick={() => {
                    const next = !layers.elevationBandsEnabled;
                    onChangeLayers({ elevationBandsEnabled: next });
                    if (next && dimensions.terrainMode === 'flat') {
                      onChangeDimensions({ terrainMode: 'stepped' });
                    }
                  }}
                  className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    layers.elevationBandsEnabled
                      ? 'bg-blue-600 text-white'
                      : 'border border-[#4b5362] bg-[#252931] text-zinc-400'
                  }`}
                >
                  {layers.elevationBandsEnabled ? 'On' : 'Off'}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(Object.keys(ELEVATION_BAND_PALETTES) as ElevationBandPaletteId[]).map((pid) => {
                  const pal = ELEVATION_BAND_PALETTES[pid];
                  const active = layers.elevationBandPalette === pid;
                  return (
                    <button
                      key={pid}
                      type="button"
                      title={pal.label}
                      onClick={() => {
                        onChangeLayers({
                          elevationBandPalette: pid,
                          elevationBandsEnabled: true,
                        });
                        if (dimensions.terrainMode === 'flat') {
                          onChangeDimensions({ terrainMode: 'stepped' });
                        }
                      }}
                      className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        layers.elevationBandsEnabled && active
                          ? 'border-blue-500 bg-blue-600/25 text-white ring-1 ring-blue-500'
                          : 'border-[#4b5362] bg-[#383e49] text-zinc-200 hover:bg-[#434a57]'
                      }`}
                    >
                      <span className="flex overflow-hidden rounded-xs border border-white/25 shrink-0">
                        {pal.colors.slice(0, 4).map((hex, i) => (
                          <span
                            key={i}
                            className="h-3 w-2"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </span>
                      <span className="truncate">{pal.label.split(' ')[0]}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 6. Contour Rings */}
            <section className="space-y-2 border-t border-[#434a56] pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-100">Contour Rings</span>
                <button
                  type="button"
                  onClick={() => {
                    const next = !layers.contourRingsEnabled;
                    onChangeLayers({ contourRingsEnabled: next });
                    if (next && dimensions.terrainMode === 'flat') {
                      onChangeDimensions({ terrainMode: 'smooth' });
                    }
                  }}
                  className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    layers.contourRingsEnabled
                      ? 'bg-zinc-100 text-zinc-900'
                      : 'border border-[#4b5362] bg-[#252931] text-zinc-400'
                  }`}
                >
                  {layers.contourRingsEnabled ? 'Shown' : 'Off'}
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                {CONTOUR_SWATCHES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    title={s.label}
                    aria-label={s.label}
                    onClick={() => {
                      onChangeLayers({
                        contourRingsEnabled: true,
                        contourColor: s.hex,
                      });
                      if (dimensions.terrainMode === 'flat') {
                        onChangeDimensions({ terrainMode: 'smooth' });
                      }
                    }}
                    style={{ backgroundColor: s.hex }}
                    className={`h-6 w-6 rounded-md border transition-transform cursor-pointer ${
                      layers.contourRingsEnabled && layers.contourColor === s.hex
                        ? 'border-white ring-2 ring-blue-500 ring-offset-1 ring-offset-[#313640] scale-105'
                        : 'border-white/25 hover:scale-105'
                    }`}
                  />
                ))}
                <label
                  title="Custom contour ring color"
                  className="flex h-6 w-9 cursor-pointer items-center justify-center rounded-md border border-[#4b5362] bg-[#3b414d] text-[10px] font-medium text-zinc-200 hover:bg-[#464d5b]"
                >
                  <span>Hex</span>
                  <input
                    type="color"
                    value={layers.contourColor}
                    onChange={(e) => {
                      onChangeLayers({
                        contourRingsEnabled: true,
                        contourColor: e.target.value,
                      });
                      if (dimensions.terrainMode === 'flat') {
                        onChangeDimensions({ terrainMode: 'smooth' });
                      }
                    }}
                    className="sr-only"
                  />
                </label>
              </div>
            </section>
            </details>
          </div>
        )}

        {/* TAB 3: REAR FRAME, BACK PLATE, KICKSTAND & INDEPENDENT NAME PLATE */}
        {activeTab === 'frame' && (
          <div className="space-y-4">
            {/* Section 1: Front Frame */}
            <section className="space-y-2.5" data-map-anchor="frame">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-100">Front Frame</span>
                {frameDisabledBySize ? (
                  <span className="text-[11px] font-medium text-amber-300">Off (&gt;350 mm)</span>
                ) : isPhysicalFrame ? (
                  <button
                    type="button"
                    onClick={() => onChangeFrame({ showInPreview: !frame.showInPreview })}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      frame.showInPreview
                        ? 'bg-zinc-100 text-zinc-900'
                        : 'border border-[#4b5362] bg-[#252931] text-zinc-400'
                    }`}
                  >
                    {frame.showInPreview ? 'Preview On' : 'Preview Off'}
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-3 gap-1 rounded-md border border-[#454c59] bg-[#252931] p-1">
                {(
                  [
                    { id: 'none', label: 'None' },
                    { id: 'base-border', label: 'Border' },
                    { id: 'rear-beveled', label: 'Bevel' },
                    { id: 'rear-shadowbox', label: 'Shadow' },
                    { id: 'rear-gallery', label: 'Gallery' },
                    { id: 'front-tray', label: '1-Piece Tray' },
                  ] as Array<{ id: FrameStyle; label: string }>
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    disabled={frameDisabledBySize}
                    onClick={() =>
                      onChangeFrame({
                        style: s.id,
                        enabled: s.id !== 'none' && !frameDisabledBySize,
                      })
                    }
                    className={`rounded px-1.5 py-1 text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 ${
                      frame.style === s.id
                        ? 'bg-[#434a58] text-white shadow-xs'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {isBaseBorder && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-300">Flat Base Border</span>
                    <span className="font-mono text-zinc-100 tabular-nums">
                      {frame.borderWidthMm} mm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={3}
                    max={24}
                    step={1}
                    value={Math.max(3, Math.min(24, frame.borderWidthMm))}
                    onChange={(e) => onChangeFrame({ borderWidthMm: Number(e.target.value) })}
                    className="studio-slider w-full"
                    aria-label="Flat base border width in millimeters"
                  />
                </div>
              )}

              {isPhysicalFrame && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-300">Rim Width</span>
                        <span className="font-mono text-zinc-100 tabular-nums">
                          {frame.borderWidthMm} mm
                        </span>
                      </div>
                      <input
                        type="range"
                        min={6}
                        max={24}
                        step={1}
                        value={Math.max(6, Math.min(24, frame.borderWidthMm))}
                        onChange={(e) => onChangeFrame({ borderWidthMm: Number(e.target.value) })}
                        className="studio-slider w-full"
                        aria-label="Frame rim width in millimeters"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-300">
                          {isFrontTray ? 'Tray Fit Gap' : 'Rear Fit Gap'}
                        </span>
                        <span className="font-mono text-zinc-100 tabular-nums">
                          {frame.frameClearanceMm.toFixed(2)}mm
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.15}
                        max={0.8}
                        step={0.05}
                        value={frame.frameClearanceMm}
                        onChange={(e) =>
                          onChangeFrame({ frameClearanceMm: parseFloat(e.target.value) })
                        }
                        className="studio-slider w-full"
                        aria-label="Frame pocket XY clearance per side in millimeters"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    {(() => {
                      const minThick = stats?.minFrameThicknessMm ?? (isFrontTray ? 6.0 : 8.5);
                      const currentThick =
                        frame.frameThicknessMm > 0
                          ? Math.max(minThick, Math.min(55, frame.frameThicknessMm))
                          : minThick;
                      const isCompactAuto =
                        frame.frameThicknessMm <= 0 || frame.frameThicknessMm <= minThick + 0.05;
                      const peakHeight = stats?.mapPeakHeightMm ?? minThick;
                      const matchReliefTarget = Math.min(
                        55,
                        Math.max(minThick, Math.ceil(peakHeight * 2) / 2),
                      );
                      const canMatchRelief =
                        peakHeight > minThick + 0.1 &&
                        Math.abs(currentThick - matchReliefTarget) > 0.1;

                      return (
                        <>
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-zinc-300">Frame Thickness</span>
                            <div className="flex items-center gap-1.5">
                              {stats?.mapPeakHeightMm !== undefined && (
                                <button
                                  type="button"
                                  disabled={!canMatchRelief}
                                  onClick={() =>
                                    onChangeFrame({ frameThicknessMm: matchReliefTarget })
                                  }
                                  title={`Raise frame wall to match terrain & building peak (${peakHeight.toFixed(1)} mm)`}
                                  className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                                    canMatchRelief
                                      ? 'border-[#4b5362] bg-[#3b414d] text-zinc-200 hover:bg-[#464d5b] cursor-pointer'
                                      : 'border-[#3e4450] bg-[#2a2f38] text-zinc-500 cursor-default'
                                  }`}
                                >
                                  Match Relief ({matchReliefTarget.toFixed(1)}mm)
                                </button>
                              )}
                              {!isCompactAuto && (
                                <button
                                  type="button"
                                  onClick={() => onChangeFrame({ frameThicknessMm: 0 })}
                                  title="Reset to compact minimum frame thickness"
                                  className="rounded border border-[#4b5362] bg-[#3b414d] px-1.5 py-0.5 text-[10px] font-medium text-zinc-200 hover:bg-[#464d5b] cursor-pointer"
                                >
                                  Auto
                                </button>
                              )}
                              <span className="font-mono text-zinc-100 tabular-nums">
                                {currentThick.toFixed(1)}mm
                                {isCompactAuto ? ' (Auto)' : ''}
                              </span>
                            </div>
                          </div>
                          <input
                            type="range"
                            min={minThick}
                            max={55}
                            step={0.5}
                            value={currentThick}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              onChangeFrame({
                                frameThicknessMm: val <= minThick + 0.05 ? 0 : val,
                              });
                            }}
                            className="studio-slider w-full"
                            aria-label="Frame thickness in millimeters to compensate for terrain elevation"
                          />
                        </>
                      );
                    })()}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-zinc-300">Color</span>
                    <div className="flex items-center gap-1">
                      {FRAME_SWATCHES.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          title={s.label}
                          aria-label={s.label}
                          onClick={() => onChangeFrame({ frameColorHex: s.hex })}
                          style={{ backgroundColor: s.hex }}
                          className={`h-5 w-5 rounded border transition-transform cursor-pointer ${
                            frame.frameColorHex.toLowerCase() === s.hex.toLowerCase()
                              ? 'border-white ring-2 ring-blue-500 scale-105'
                              : 'border-white/25 hover:scale-105'
                          }`}
                        />
                      ))}
                      <label
                        title="Custom frame color"
                        className="flex h-5 w-8 cursor-pointer items-center justify-center rounded border border-[#4b5362] bg-[#3b414d] text-[10px] font-medium text-zinc-200 hover:bg-[#464d5b]"
                      >
                        <span>Hex</span>
                        <input
                          type="color"
                          value={frame.frameColorHex}
                          onChange={(e) => onChangeFrame({ frameColorHex: e.target.value })}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  </div>

                  {stats?.pocketWidthMm !== undefined && (
                    <div className="flex flex-wrap items-center justify-between gap-x-2 text-[10px] font-mono text-zinc-400 tabular-nums">
                      <span>
                        Pocket {stats.pocketWidthMm}×{stats.pocketHeightMm}×{stats.pocketDepthMm}mm
                      </span>
                      <span>
                        Window {stats.frontWindowWidthMm}×{stats.frontWindowHeightMm}mm
                      </span>
                      {stats.frameTotalHeightMm !== undefined && stats.mapPeakHeightMm !== undefined && (
                        <span>
                          Frame {stats.frameTotalHeightMm}mm · Peak {stats.mapPeakHeightMm}mm
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-zinc-300">
                    <div className="flex items-center gap-1.5">
                      <label className="flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={frame.compassRose.enabled}
                          onChange={(e) =>
                            onChangeFrame({
                              compassRose: { ...frame.compassRose, enabled: e.target.checked },
                            })
                          }
                          className="h-3.5 w-3.5 rounded border-[#565f70] accent-blue-500 cursor-pointer"
                        />
                        <span>Compass rose</span>
                      </label>
                      {frame.compassRose.enabled && (
                        <div className="flex items-center gap-0.5 rounded border border-[#454c59] bg-[#252931] p-0.5">
                          {(
                            [
                              { id: 'top-right', label: 'Corner' },
                              { id: 'top-center', label: 'Top' },
                            ] as const
                          ).map((pos) => (
                            <button
                              key={pos.id}
                              type="button"
                              onClick={() =>
                                onChangeFrame({
                                  compassRose: { ...frame.compassRose, position: pos.id },
                                })
                              }
                              className={`rounded px-1.5 py-0.5 text-[10px] font-medium cursor-pointer whitespace-nowrap ${
                                frame.compassRose.position === pos.id
                                  ? 'bg-[#434a58] text-white shadow-xs'
                                  : 'text-zinc-300 hover:text-white'
                              }`}
                            >
                              {pos.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={frame.coordinateBadge.enabled}
                        onChange={(e) =>
                          onChangeFrame({
                            coordinateBadge: { enabled: e.target.checked },
                          })
                        }
                        className="h-3.5 w-3.5 rounded border-[#565f70] accent-blue-500 cursor-pointer"
                      />
                      <span>Coords badge</span>
                    </label>
                  </div>
                </>
              )}
            </section>

            {/* Section 2: Separate or Integrated Back Plate */}
            <section className="space-y-2.5 border-t border-[#434a56] pt-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-100">
                  {isFrontTray ? 'Back Plate (Integrated)' : 'Back Plate (Rear Fit)'}
                </span>
                {isFrontTray ? (
                  <span className="rounded-md bg-emerald-600/20 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 whitespace-nowrap">
                    1-Piece Fused
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={!isRearFrame}
                    onClick={() => onChangeFrame({ backPlateEnabled: !frame.backPlateEnabled })}
                    className={`rounded-md px-2.5 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      !isRearFrame
                        ? 'border border-[#454c59] bg-[#252931] text-zinc-500 cursor-not-allowed'
                        : frame.backPlateEnabled
                          ? 'bg-blue-600 text-white cursor-pointer'
                          : 'border border-[#4b5362] bg-[#252931] text-zinc-300 cursor-pointer'
                    }`}
                  >
                    {!isRearFrame
                      ? 'Needs Rear Frame'
                      : frame.backPlateEnabled
                        ? 'Enabled'
                        : 'Off'}
                  </button>
                )}
              </div>

              {(isFrontTray || (isRearFrame && frame.backPlateEnabled)) && (
                <>
                  {isFrontTray && (
                    <p className="text-[11px] text-zinc-400">
                      Fused to frame base (prints backplate-down · front-drop map mounting).
                    </p>
                  )}

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-300">
                        {isFrontTray ? 'Base Floor Thickness' : 'Thickness'}
                      </span>
                      <span className="font-mono text-zinc-100 tabular-nums">
                        {frame.backplateThicknessMm.toFixed(1)} mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2.0}
                      max={3.0}
                      step={0.1}
                      value={Math.max(2.0, Math.min(3.0, frame.backplateThicknessMm))}
                      onChange={(e) =>
                        onChangeFrame({ backplateThicknessMm: parseFloat(e.target.value) })
                      }
                      className="studio-slider w-full"
                      aria-label="Back plate thickness in millimeters"
                    />
                  </div>

                  {!isFrontTray && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-zinc-300">Color</span>
                      <div className="flex items-center gap-1">
                        {FRAME_SWATCHES.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            title={s.label}
                            aria-label={`Back plate ${s.label}`}
                            onClick={() => onChangeFrame({ backPlateColorHex: s.hex })}
                            style={{ backgroundColor: s.hex }}
                            className={`h-5 w-5 rounded border transition-transform cursor-pointer ${
                              frame.backPlateColorHex.toLowerCase() === s.hex.toLowerCase()
                                ? 'border-white ring-2 ring-blue-500 scale-105'
                                : 'border-white/25 hover:scale-105'
                            }`}
                          />
                        ))}
                        <label
                          title="Custom back plate color"
                          className="flex h-5 w-8 cursor-pointer items-center justify-center rounded border border-[#4b5362] bg-[#3b414d] text-[10px] font-medium text-zinc-200 hover:bg-[#464d5b]"
                        >
                          <span>Hex</span>
                          <input
                            type="color"
                            value={frame.backPlateColorHex}
                            onChange={(e) => onChangeFrame({ backPlateColorHex: e.target.value })}
                            className="sr-only"
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={frame.keyholeEnabled}
                      onChange={(e) => onChangeFrame({ keyholeEnabled: e.target.checked })}
                      className="h-3.5 w-3.5 rounded border-[#565f70] accent-blue-500 cursor-pointer"
                    />
                    <span>Top-rear hanging keyhole</span>
                  </label>
                </>
              )}
            </section>

            {/* Section 3: Kickstand / Rest Foot */}
            <section className="space-y-2.5 border-t border-[#434a56] pt-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-100">Kickstand (Rest Foot)</span>
                {frameDisabledBySize ? (
                  <span className="text-[11px] font-medium text-amber-300">Off (&gt;350 mm)</span>
                ) : (
                  frame.restFoot.style !== 'none' &&
                  stats?.restFootLengthMm && (
                    <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                      {stats.restFootLengthMm}mm arm · {stats.restFootStandoffMm}mm stand
                    </span>
                  )
                )}
              </div>

              <div className="grid grid-cols-4 gap-1 rounded-md border border-[#454c59] bg-[#252931] p-0.5">
                {(
                  [
                    { id: 'none', label: 'None' },
                    { id: 'swivel-wedge', label: 'Swivel' },
                    { id: 'hinged-wing', label: 'Hinged' },
                    { id: 'twist-pedestal', label: 'Pedestal' },
                  ] as Array<{ id: RestFootStyle; label: string }>
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    disabled={frameDisabledBySize}
                    onClick={() => updateRestFoot({ style: st.id })}
                    className={`rounded px-1 py-1 text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 ${
                      frame.restFoot.style === st.id
                        ? 'bg-[#434a58] text-white shadow-xs'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              {!frameDisabledBySize && frame.restFoot.style !== 'none' && (
                <div className="space-y-2">
                  {(frame.restFoot.style === 'swivel-wedge' ||
                    frame.restFoot.style === 'hinged-wing') && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-zinc-300">Pivot Mount</span>
                      <div className="flex items-center gap-0.5 rounded-md border border-[#454c59] bg-[#252931] p-0.5">
                        {(
                          [
                            {
                              id: 'backplate-boss',
                              label: 'Backplate Boss',
                              disabled: !isRearFrame || !frame.backPlateEnabled || isSplit,
                            },
                            { id: 'adhesive-hub', label: 'Adhesive Hub', disabled: false },
                          ] as Array<{ id: RestFootMount; label: string; disabled: boolean }>
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            disabled={m.disabled}
                            title={
                              m.disabled
                                ? isFrontTray
                                  ? '1-Piece Tray prints flat backplate-down and uses Adhesive Hub'
                                  : 'Requires Rear Frame + Separate Back Plate with 1×1 single plate'
                                : undefined
                            }
                            onClick={() => updateRestFoot({ mount: m.id })}
                            className={`rounded px-2 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap ${
                              m.disabled
                                ? 'text-zinc-500 cursor-not-allowed opacity-50'
                                : frame.restFoot.mount === m.id
                                  ? 'bg-[#434a58] text-white shadow-xs cursor-pointer'
                                  : 'text-zinc-300 hover:text-white cursor-pointer'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[11px] text-zinc-300">Qty</span>
                      <div className="flex items-center gap-0.5 rounded border border-[#454c59] bg-[#252931] p-0.5">
                        {([1, 2] as const).map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => updateRestFoot({ count: cnt })}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium cursor-pointer whitespace-nowrap ${
                              frame.restFoot.count === cnt
                                ? 'bg-[#434a58] text-white shadow-xs'
                                : 'text-zinc-300 hover:text-white'
                            }`}
                          >
                            {cnt === 1 ? '1 Ctr' : '2 L/R'}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[11px] text-zinc-300">Tilt</span>
                      <div className="flex items-center gap-0.5 rounded border border-[#454c59] bg-[#252931] p-0.5">
                        {([10, 15, 20] as RestFootTiltDeg[]).map((deg) => (
                          <button
                            key={deg}
                            type="button"
                            onClick={() => updateRestFoot({ tiltDeg: deg })}
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium cursor-pointer ${
                              frame.restFoot.tiltDeg === deg
                                ? 'bg-[#434a58] text-white shadow-xs'
                                : 'text-zinc-300 hover:text-white'
                            }`}
                          >
                            {deg}°
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-zinc-300">3D Preview</span>
                    <div className="flex items-center gap-0.5 rounded border border-[#454c59] bg-[#252931] p-0.5">
                      {[
                        { open: true, label: 'Open (On Shelf)' },
                        { open: false, label: 'Folded (Flat)' },
                      ].map((pose) => (
                        <button
                          key={pose.label}
                          type="button"
                          onClick={() => updateRestFoot({ previewOpen: pose.open })}
                          className={`rounded px-2 py-0.5 text-[10px] font-medium cursor-pointer whitespace-nowrap ${
                            frame.restFoot.previewOpen === pose.open
                              ? 'bg-[#434a58] text-white shadow-xs'
                              : 'text-zinc-300 hover:text-white'
                          }`}
                        >
                          {pose.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-zinc-300">Stand Color</span>
                    <div className="flex items-center gap-1">
                      {FRAME_SWATCHES.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          title={s.label}
                          aria-label={`Stand ${s.label}`}
                          onClick={() => updateRestFoot({ colorHex: s.hex })}
                          style={{ backgroundColor: s.hex }}
                          className={`h-5 w-5 rounded border transition-transform cursor-pointer ${
                            frame.restFoot.colorHex.toLowerCase() === s.hex.toLowerCase()
                              ? 'border-white ring-2 ring-blue-500 scale-105'
                              : 'border-white/25 hover:scale-105'
                          }`}
                        />
                      ))}
                      <label
                        title="Custom stand color"
                        className="flex h-5 w-8 cursor-pointer items-center justify-center rounded border border-[#4b5362] bg-[#3b414d] text-[10px] font-medium text-zinc-200 hover:bg-[#464d5b]"
                      >
                        <span>Hex</span>
                        <input
                          type="color"
                          value={frame.restFoot.colorHex}
                          onChange={(e) => updateRestFoot({ colorHex: e.target.value })}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Section 4: Name Plate (ALWAYS available even when Frame is off or >350 mm) */}
            <section className="space-y-2.5 border-t border-[#454c59] pt-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-semibold text-zinc-100">Name Plate</span>
                  {frame.nameplate.enabled && stats?.nameplateWidthMm && (
                    <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                      {stats.nameplateWidthMm}×{stats.nameplateHeightMm}mm
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onChangeNameplate({ enabled: !frame.nameplate.enabled })}
                  className={`rounded-md px-2.5 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    frame.nameplate.enabled
                      ? 'bg-blue-600 text-white'
                      : 'border border-[#4b5362] bg-[#252931] text-zinc-300'
                  }`}
                >
                  {frame.nameplate.enabled ? 'Plate On' : 'Off'}
                </button>
              </div>

              {frame.nameplate.enabled && (
                <p className="text-[11px] text-zinc-300">
                  {isPhysicalFrame
                    ? 'Inlay pocket in bottom frame bezel · exported on its own build plate.'
                    : 'Standalone plaque · placed in front of map & exported on its own build plate.'}
                </p>
              )}

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  maxLength={42}
                  disabled={!frame.nameplate.enabled}
                  value={frame.nameplate.text}
                  onChange={(e) => onChangeNameplate({ text: e.target.value }, true)}
                  placeholder="City or label text..."
                  aria-label="Nameplate primary text"
                  className="h-8 min-w-0 flex-1 rounded-md border border-[#4b5362] bg-[#252931] px-2.5 text-xs font-medium text-zinc-100 placeholder:text-zinc-400 focus:border-blue-500 focus:bg-[#20242b] focus:outline-none disabled:opacity-40"
                />
                <button
                  type="button"
                  disabled={!frame.nameplate.enabled}
                  onClick={() =>
                    onChangeNameplate({
                      showCoordinatesSubtitle: !frame.nameplate.showCoordinatesSubtitle,
                    })
                  }
                  title="Toggle coordinates second line"
                  className={`h-8 rounded-md px-2.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40 ${
                    frame.nameplate.showCoordinatesSubtitle
                      ? 'bg-zinc-100 text-zinc-900'
                      : 'border border-[#4b5362] bg-[#3b414d] text-zinc-200 hover:bg-[#464d5b]'
                  }`}
                >
                  + Coords
                </button>
              </div>

              {frame.nameplate.enabled && frame.nameplate.showCoordinatesSubtitle && (
                <input
                  type="text"
                  maxLength={48}
                  value={frame.nameplate.subtitleText}
                  onChange={(e) => onChangeNameplate({ subtitleText: e.target.value })}
                  placeholder={coordFormatted}
                  aria-label="Nameplate coordinates subtitle"
                  className="h-7 w-full rounded-md border border-[#4b5362] bg-[#252931] px-2.5 font-mono text-[11px] text-zinc-100 placeholder:text-zinc-400 focus:border-blue-500 focus:bg-[#20242b] focus:outline-none"
                />
              )}

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-0.5 rounded-md border border-[#454c59] bg-[#252931] p-0.5">
                  {NAMEPLATE_FONTS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      disabled={!frame.nameplate.enabled}
                      onClick={() => onChangeNameplate({ font: f.id })}
                      className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 ${
                        frame.nameplate.font === f.id
                          ? 'bg-[#434a58] text-white shadow-xs'
                          : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {!isPhysicalFrame && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-zinc-300">Plaque Base</span>
                  <div className="flex items-center gap-1">
                    {FRAME_SWATCHES.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        title={s.label}
                        aria-label={`Plaque base ${s.label}`}
                        disabled={!frame.nameplate.enabled}
                        onClick={() => onChangeFrame({ frameColorHex: s.hex })}
                        style={{ backgroundColor: s.hex }}
                        className={`h-5 w-5 rounded border transition-transform cursor-pointer disabled:opacity-35 ${
                          frame.frameColorHex.toLowerCase() === s.hex.toLowerCase()
                            ? 'border-white ring-2 ring-blue-500 scale-105'
                            : 'border-white/25 hover:scale-105'
                        }`}
                      />
                    ))}
                    <label
                      title="Custom plaque base color"
                      className="flex h-5 w-8 cursor-pointer items-center justify-center rounded border border-[#4b5362] bg-[#3b414d] text-[10px] font-medium text-zinc-200 hover:bg-[#464d5b]"
                    >
                      <span>Hex</span>
                      <input
                        type="color"
                        disabled={!frame.nameplate.enabled}
                        value={frame.frameColorHex}
                        onChange={(e) => onChangeFrame({ frameColorHex: e.target.value })}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-300">Text Color</span>
                <div className="flex items-center gap-1.5">
                  {NAMEPLATE_TEXT_SWATCHES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      title={s.label}
                      aria-label={s.label}
                      disabled={!frame.nameplate.enabled}
                      onClick={() => onChangeNameplate({ textColor: s.hex })}
                      style={{ backgroundColor: s.hex }}
                      className={`h-5 w-5 rounded border transition-transform cursor-pointer disabled:opacity-35 ${
                        frame.nameplate.textColor === s.hex
                          ? 'border-white ring-2 ring-blue-500 scale-105'
                          : 'border-white/25 hover:scale-105'
                      }`}
                    />
                  ))}
                  <label
                    title="Custom text color"
                    className="flex h-5 w-8 cursor-pointer items-center justify-center rounded border border-[#4b5362] bg-[#3b414d] text-[10px] font-medium text-zinc-200 hover:bg-[#464d5b]"
                  >
                    <span>Hex</span>
                    <input
                      type="color"
                      disabled={!frame.nameplate.enabled}
                      value={frame.nameplate.textColor}
                      onChange={(e) => onChangeNameplate({ textColor: e.target.value })}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 pt-0.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-300">Size</span>
                    <span className="font-mono text-zinc-100 tabular-nums">
                      {frame.nameplate.fontSizeMm.toFixed(1)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={3.5}
                    max={10.0}
                    step={0.5}
                    disabled={!frame.nameplate.enabled}
                    value={frame.nameplate.fontSizeMm}
                    onChange={(e) =>
                      onChangeNameplate({ fontSizeMm: parseFloat(e.target.value) })
                    }
                    className="studio-slider w-full disabled:opacity-40"
                    aria-label="Nameplate font size in millimeters"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-300">Raised</span>
                    <span className="font-mono text-zinc-100 tabular-nums">
                      {frame.nameplate.textHeightMm.toFixed(1)}mm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1.0}
                    max={3.0}
                    step={0.2}
                    disabled={!frame.nameplate.enabled}
                    value={frame.nameplate.textHeightMm}
                    onChange={(e) =>
                      onChangeNameplate({ textHeightMm: parseFloat(e.target.value) })
                    }
                    className="studio-slider w-full disabled:opacity-40"
                    aria-label="Raised text height in millimeters"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-300">{isPhysicalFrame ? 'Pocket' : 'Base'}</span>
                    <span className="font-mono text-zinc-100 tabular-nums">
                      {Math.min(isPhysicalFrame ? 2.0 : 2.4, frame.nameplate.pocketDepthMm).toFixed(1)}mm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1.0}
                    max={isPhysicalFrame ? 2.0 : 2.4}
                    step={0.2}
                    disabled={!frame.nameplate.enabled}
                    value={Math.min(isPhysicalFrame ? 2.0 : 2.4, frame.nameplate.pocketDepthMm)}
                    onChange={(e) =>
                      onChangeNameplate({ pocketDepthMm: parseFloat(e.target.value) })
                    }
                    className="studio-slider w-full disabled:opacity-40"
                    aria-label="Nameplate pocket depth or plaque thickness in millimeters"
                  />
                </div>
              </div>
            </section>
          </div>
        )}

        {/* TAB 4: MULTI-PLATE SPLIT, PRINT READINESS & EXPORT */}
        {activeTab === 'export' && (
          <div className="space-y-4">
            {/* Section 1: Tile Split & Fast Print */}
            <section className="space-y-2.5" data-map-anchor="export">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-100">Plate Layout &amp; Speed</span>
                <button
                  type="button"
                  onClick={onToggleFastPrintPreset}
                  title="Toggle all geometry and 3MF speed optimizations"
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    isFastPrintActive
                      ? 'bg-emerald-600 text-white'
                      : 'border border-[#4b5362] bg-[#3b414d] text-zinc-100 hover:bg-[#464d5b]'
                  }`}
                >
                  <Zap className="h-3 w-3" aria-hidden="true" />
                  <span>{isFastPrintActive ? 'Fast Print On' : 'Optimize Speed'}</span>
                </button>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-300 font-medium">
                    Tile Split <span className="text-zinc-400 font-normal">(Cols × Rows)</span>
                  </span>
                  {(dimensions.tileSplitCols > 1 || dimensions.tileSplitRows > 1) && (
                    <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer select-none whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={dimensions.tileAlignmentKeys}
                        onChange={(e) =>
                          onChangeDimensions({ tileAlignmentKeys: e.target.checked })
                        }
                        className="h-3.5 w-3.5 rounded border-[#565f70] accent-blue-500 cursor-pointer"
                      />
                      <span>Align joiners</span>
                    </label>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-1 rounded-md border border-[#454c59] bg-[#252931] p-1">
                  {([1, 2, 3] as TileSplitCount[]).flatMap((rows) =>
                    ([1, 2, 3] as TileSplitCount[]).map((cols) => {
                      const active =
                        dimensions.tileSplitCols === cols && dimensions.tileSplitRows === rows;
                      const count = cols * rows;
                      return (
                        <button
                          key={`${cols}x${rows}`}
                          type="button"
                          title={`${cols} column${cols > 1 ? 's' : ''} × ${rows} row${rows > 1 ? 's' : ''} (${count} ${count === 1 ? 'plate' : 'plates'})`}
                          onClick={() =>
                            onChangeDimensions({ tileSplitCols: cols, tileSplitRows: rows })
                          }
                          className={`rounded px-2 py-1 text-[11px] font-mono font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-[#434a58] text-white ring-1 ring-blue-500/80 shadow-xs'
                              : 'text-zinc-300 hover:bg-[#313640] hover:text-white'
                          }`}
                        >
                          {cols}×{rows}
                        </button>
                      );
                    }),
                  )}
                </div>
              </div>
            </section>

            {/* Section 2: Filament Slots & Print Time Summary */}
            <section className="space-y-1.5 border-t border-[#434a56] pt-3 text-[11px] text-zinc-300">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold text-zinc-100">
                  {readiness.filaments.length} filament colors · {readiness.exceedsFourFilaments ? '2+ AMS capacity' : '4-slot AMS compatible'}:
                </span>
                {readiness.filaments.map((f) => (
                  <span
                    key={f.extruder}
                    title={`Slot ${f.extruder}: ${f.roles.join(', ')} (${f.hexRgb})`}
                    className="inline-flex items-center gap-1 font-mono tabular-nums text-zinc-200"
                  >
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-xs border border-white/30"
                      style={{ backgroundColor: f.hexRgb }}
                    />
                    <span>{f.extruder}</span>
                  </span>
                ))}
              </div>

              {readiness.exceedsFourFilaments && <div className="rounded-md border border-amber-400/40 p-2 text-xs">
                <button type="button" className="font-semibold text-amber-700 underline" onClick={() => setShowPalettePreview(value => !value)}>Reduce palette to four colors</button>
                {showPalettePreview && <div className="mt-2 space-y-2">
                  <p>Preview: parks merge with base; roads and contours merge with buildings; frame, back plate and nameplate share the building color. Elevation bands turn off.</p>
                  <p>Projected capacity: {reducedReadiness.filaments.length} colors.</p>
                  <button type="button" disabled={reducedReadiness.filaments.length > 4} className="rounded bg-emerald-700 px-2 py-1 text-white disabled:opacity-50" onClick={() => { onChangeLayers(reducedLayers); onChangeFrame(reducedFrame); setShowPalettePreview(false); }}>Apply palette</button>
                </div>}
              </div>}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums text-zinc-100">
                <span>{readiness.estimatedLayers} layers</span>
                <span aria-hidden="true" className="text-zinc-500">·</span>
                <span>~{readiness.estimatedHours}h</span>
                <span aria-hidden="true" className="text-zinc-500">·</span>
                {readiness.tileCount > 1 && (
                  <>
                    <span>
                      {readiness.tileCount}× {readiness.tileWidthMm}×{readiness.tileHeightMm}mm
                    </span>
                    <span aria-hidden="true" className="text-zinc-500">·</span>
                  </>
                )}
                <span className={readiness.fits256Bed ? 'text-zinc-200' : 'font-semibold text-amber-300'}>
                  {readiness.fits180Bed
                    ? '≤180mm bed'
                    : readiness.fits256Bed
                      ? '≤256mm bed'
                      : '>256mm bed'}
                </span>
              </div>

              {(readiness.exceedsFourFilaments || (stats && stats.maxBuildingTopMm > 30)) && (
                <div className="text-[11px] text-zinc-400">
                  {readiness.exceedsFourFilaments && (
                    <span>2+ AMS ({readiness.filaments.length} colors)</span>
                  )}
                  {readiness.exceedsFourFilaments && stats && stats.maxBuildingTopMm > 30 && (
                    <span aria-hidden="true"> · </span>
                  )}
                  {stats && stats.maxBuildingTopMm > 30 && (
                    <span>Tall towers {stats.maxBuildingTopMm}mm (use Optimize Speed)</span>
                  )}
                </div>
              )}
            </section>

            {/* Section 3: Primary Exports */}
            <section className="space-y-2.5 border-t border-[#434a56] pt-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={onExport3mf}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Package className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Export 3MF</span>
                </button>

                <button
                  type="button"
                  disabled={isExporting}
                  onClick={onExportCombinedStl}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-[#4b5362] bg-[#3b414d] px-3 text-xs font-semibold text-zinc-100 hover:bg-[#464d5b] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Combined STL</span>
                </button>
              </div>

              <div className="space-y-1">
                <label
                  className={`flex items-center gap-2 text-[11px] text-zinc-300 select-none ${
                    isPhysicalFrame ? 'cursor-pointer' : 'opacity-45 cursor-not-allowed'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={!isPhysicalFrame}
                    checked={includeFrameSeparatePlate3mf}
                    onChange={(e) => onToggleFrameSeparatePlate3mf(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-[#565f70] accent-blue-500 cursor-pointer disabled:cursor-not-allowed"
                  />
                  <span>
                    {isFrontTray
                      ? '3MF: 1-Piece Frame + Back plate'
                      : '3MF: Face-down Rear Frame plate'}
                  </span>
                </label>
                {((isRearFrame && frame.backPlateEnabled) ||
                  (!frameDisabledBySize && frame.restFoot.style !== 'none') ||
                  frame.nameplate.enabled) && (
                  <p className="text-[11px] text-zinc-400">
                    Separate build plates:{' '}
                    {[
                      isRearFrame && frame.backPlateEnabled ? 'Back Plate' : null,
                      !frameDisabledBySize && frame.restFoot.style !== 'none'
                        ? 'Kickstand / Hub'
                        : null,
                      frame.nameplate.enabled ? 'Name Plate' : null,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                    .
                  </p>
                )}
              </div>
            </section>

            {/* Section 4: Slicer Speed Overrides */}
            <section className="space-y-1.5 border-t border-[#434a56] pt-3 text-[11px] text-zinc-300">
              <span className="block text-xs font-semibold text-zinc-100">
                3MF Slicer Presets (Bambu / Orca)
              </span>
              <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 pt-0.5">
                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={print3mfOptions.disablePrimeTower}
                    onChange={(e) =>
                      onChangePrint3mfOptions({ disablePrimeTower: e.target.checked })
                    }
                    className="h-3.5 w-3.5 rounded border-[#565f70] accent-blue-500 cursor-pointer"
                  />
                  <span>No prime tower</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={print3mfOptions.lightningInfillAndOneWallTop}
                    onChange={(e) =>
                      onChangePrint3mfOptions({
                        lightningInfillAndOneWallTop: e.target.checked,
                      })
                    }
                    className="h-3.5 w-3.5 rounded border-[#565f70] accent-blue-500 cursor-pointer"
                  />
                  <span>Lightning + 1-wall top</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={print3mfOptions.singleWallArachne}
                    onChange={(e) =>
                      onChangePrint3mfOptions({ singleWallArachne: e.target.checked })
                    }
                    className="h-3.5 w-3.5 rounded border-[#565f70] accent-blue-500 cursor-pointer"
                  />
                  <span>1-wall Arachne</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={print3mfOptions.fastLayerAndSpeed}
                    onChange={(e) =>
                      onChangePrint3mfOptions({ fastLayerAndSpeed: e.target.checked })
                    }
                    className="h-3.5 w-3.5 rounded border-[#565f70] accent-blue-500 cursor-pointer"
                  />
                  <span>0.24mm fast layers</span>
                </label>

                <label className="col-span-2 flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={print3mfOptions.coarseBaseLayerHeight}
                    onChange={(e) =>
                      onChangePrint3mfOptions({ coarseBaseLayerHeight: e.target.checked })
                    }
                    className="h-3.5 w-3.5 rounded border-[#565f70] accent-blue-500 cursor-pointer"
                  />
                  <span>0.24 / 0.28 mm coarse base &amp; backplate layers</span>
                </label>
              </div>
            </section>

            {/* Section 5: Additional Formats */}
            <section className="space-y-2 border-t border-[#434a56] pt-3">
              <span className="block text-xs font-semibold text-zinc-100">Other Formats</span>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={onExportMultiPartZip}
                  className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-[#4b5362] bg-[#3b414d] px-2 text-xs font-medium text-zinc-100 hover:bg-[#464d5b] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Package className="h-3 w-3" aria-hidden="true" />
                  <span>STL .zip</span>
                </button>

                <button
                  type="button"
                  disabled={isExporting}
                  onClick={onExportObj}
                  className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-[#4b5362] bg-[#3b414d] px-2 text-xs font-medium text-zinc-100 hover:bg-[#464d5b] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  <span>OBJ</span>
                </button>

                <button
                  type="button"
                  disabled={isExporting}
                  onClick={onExportPng}
                  className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-[#4b5362] bg-[#3b414d] px-2 text-xs font-medium text-zinc-100 hover:bg-[#464d5b] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Camera className="h-3 w-3" aria-hidden="true" />
                  <span>PNG</span>
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
    </aside>
  );
}
