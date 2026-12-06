/**
 * ControlDock.tsx -> Right-Hand Parametric CAD Sidebar
 * Clean modular host delegating system-specific Dimensions, Modular Connectors,
 * Relief/Height/Angle parameters, and Presets to the active TileSystemModule configurator.
 */

import React, { useState, useEffect } from 'react';
import { CellData, GridConfig, GridDerivedMetrics } from '../types/grid';
import { ALL_FILAMENT_COLORS } from '../utils/cadPrimitives';
import { MeshDiagnosticReport } from '../utils/meshRepair';
import { PrintabilityValidationResult } from '../engine/parameterValidator';
import {
  ARCHITECTURAL_DESIGN_PRESETS,
  DesignPresetDefinition,
} from '../engine/presets';
import { getTileSystem } from '../systems/registry';
import { AnglePatternType, PresetType } from '../systems/types';
import {
  Sliders,
  Box,
  Palette,
  Download,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  ChevronLeft,
  Dices,
  Layers,
  Sparkles,
  FileCode,
  FileJson,
  Upload,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  Archive,
  Link2,
  BookmarkPlus,
  Trash2,
  AlertTriangle,
} from 'lucide-react';

export type { PresetType, AnglePatternType };

interface ControlDockProps {
  headerContent?: React.ReactNode;
  config: GridConfig;
  cells: CellData[];
  metrics: GridDerivedMetrics;
  onConfigChange: (updates: Partial<GridConfig>) => void;
  onToggleSeamless: () => void;
  customPresets: DesignPresetDefinition[];
  onApplyDesignPreset: (preset: DesignPresetDefinition) => void;
  onSaveCustomPreset: (name: string) => void;
  onDeleteCustomPreset: (id: string) => void;
  printability?: PrintabilityValidationResult | null;
  onUpdateCell?: (cellId: string, patch: Partial<CellData>) => void;
  onUpdateAllCells?: (patch: Partial<CellData>) => void;
  onDimensionChange: (key: 'width' | 'depth' | 'pitch' | 'dividerWidth', value: number) => void;
  onHeightTierChange: (index: number, value: number) => void;
  onRandomizeHeights: () => void;
  onApplyHeightPreset: (preset: PresetType) => void;
  onApplyAnglePattern?: (pattern: AnglePatternType) => void;
  onRandomizeColors: () => void;
  onApplyColorToAll: (color: string) => void;
  onExportBaseStl: () => void;
  onExportBlocksStl: () => void;
  onExportAllStl: () => void;
  onExport3MF: () => void;
  onExportZip: () => void;
  isExportingZip?: boolean;
  onExportConfig?: () => void;
  onImportConfigFile?: (file: File) => void;
  repairReport?: MeshDiagnosticReport | null;
  onRunManifoldAudit?: () => void;
  onExportDucktailKey?: () => void;
}

export const ControlDock: React.FC<ControlDockProps> = ({
  headerContent,
  config,
  cells,
  metrics,
  onConfigChange,
  onToggleSeamless,
  customPresets,
  onApplyDesignPreset,
  onSaveCustomPreset,
  onDeleteCustomPreset,
  printability,
  onUpdateCell,
  onUpdateAllCells,
  onDimensionChange,
  onHeightTierChange,
  onRandomizeHeights,
  onApplyHeightPreset,
  onApplyAnglePattern,
  onRandomizeColors,
  onApplyColorToAll,
  onExportBaseStl,
  onExportBlocksStl,
  onExportAllStl,
  onExport3MF,
  onExportZip,
  isExportingZip = false,
  onExportConfig,
  onImportConfigFile,
  repairReport,
  onRunManifoldAudit,
  onExportDucktailKey,
}) => {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [customPresetName, setCustomPresetName] = useState('');

  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    dimensions: false,
    modular: false,
    heights: false,
    presets: false,
    colors: false,
    export: false,
  });

  useEffect(() => {
    setIsSidebarCollapsed(false);
    setOpenSections({
      dimensions: false,
      modular: false,
      heights: false,
      presets: false,
      colors: false,
      export: false,
    });
  }, [config.panelSystem]);

  const toggleSection = (sectionKey: string) => {
    setOpenSections((prev) => ({
      ...prev,
      [sectionKey]: !prev[sectionKey],
    }));
  };

  const expandAllSections = () => {
    setOpenSections({
      dimensions: true,
      modular: true,
      heights: true,
      presets: true,
      colors: true,
      export: true,
    });
  };

  const collapseAllSections = () => {
    setOpenSections({
      dimensions: false,
      modular: false,
      heights: false,
      presets: false,
      colors: false,
      export: false,
    });
  };

  const system = getTileSystem(config.panelSystem);
  const telemetry = system.generator.computeTelemetry(config, cells);
  const { DimensionsSection, ModularSection, ReliefSection, PresetsSection } = system.configurator;

  const activePalette = ALL_FILAMENT_COLORS.slice(0, config.colorCount || 4);

  const sectionProps = {
    config,
    cells,
    metrics,
    onConfigChange,
    onUpdateCell,
    onUpdateAllCells,
    onDimensionChange,
    onHeightTierChange,
    onRandomizeHeights,
    onApplyHeightPreset,
    onApplyAnglePattern,
    onExportDucktailKey,
  };

  const exportLabels = telemetry.customExportLabels ?? {
    baseTitle: 'Base Plate Only (STL)',
    baseSubtitle: 'Socket tray with connectors',
    blocksTitle: 'Modular Blocks (STL)',
    blocksSubtitle: `${metrics.totalBlocks} blocks with connector holes`,
    allTitle: 'Complete Assembly (STL)',
    allSubtitle: 'Combined watertight single STL',
  };

  return (
    <>
      {isSidebarCollapsed && (
        <button
          onClick={() => setIsSidebarCollapsed(false)}
          className="fixed top-18 right-4 z-40 bg-slate-900/90 border border-slate-700 hover:border-cyan-500 text-slate-200 hover:text-white px-3.5 py-2 rounded-xl text-xs font-semibold shadow-2xl flex items-center gap-2 backdrop-blur-md transition-all cursor-pointer group"
          title="Open Controls Sidebar"
        >
          <Sliders className="w-4 h-4 text-cyan-400 group-hover:rotate-90 transition-transform" />
          <span>Panel Controls</span>
          <ChevronLeft className="w-3.5 h-3.5 text-slate-400" />
        </button>
      )}

      <aside
        className={`fixed top-14 right-0 bottom-0 z-30 w-80 sm:w-92 md:w-[380px] flex flex-col bg-slate-900/95 border-l border-slate-800 backdrop-blur-md shadow-2xl transition-transform duration-300 pointer-events-auto ${
          isSidebarCollapsed ? 'translate-x-full' : 'translate-x-0'
        }`}
      >
        {headerContent}
        {/* Sidebar Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-slate-950/80 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2">
            <img
              src={`${import.meta.env.BASE_URL}assets/aistudio/NORHOLM_N_Icon_Transparent_2061b1b1.png`}
              alt="NORHOLM"
              className="w-5 h-5 object-contain"
            />
            <span className="text-xs font-bold text-white tracking-wider">PANEL CONTROLS</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={expandAllSections}
              className="text-[10px] text-slate-400 hover:text-cyan-300 font-mono transition-colors"
              title="Expand All Sections"
            >
              Expand
            </button>
            <span className="text-slate-600 text-xs">/</span>
            <button
              onClick={collapseAllSections}
              className="text-[10px] text-slate-400 hover:text-cyan-300 font-mono transition-colors"
              title="Collapse All Sections"
            >
              Collapse
            </button>
            <div className="h-4 w-px bg-slate-800 mx-1" />
            <button
              onClick={() => setIsSidebarCollapsed(true)}
              className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md transition-colors"
              title="Hide Sidebar"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Active System Indicator Banner */}
        <div className="px-4 py-2.5 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-cyan-400" />
            <div>
              <div className="text-[10px] font-mono font-bold tracking-wider text-cyan-400 uppercase">
                {system.meta.sidebarSubtitle}
              </div>
              <div className="text-xs font-bold text-white leading-tight">
                {system.meta.shortTitle}
              </div>
            </div>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 font-semibold uppercase">
            {system.meta.badgeLabel}
          </span>
        </div>

        {/* Scrollable Accordion Content */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-800/80 p-3 space-y-3">
          {/* SECTION 1: DIMENSIONS & GRID */}
          <div className="pt-1">
            <button
              onClick={() => toggleSection('dimensions')}
              className="w-full flex items-center justify-between py-2 text-left text-xs font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-cyan-400" />
                <span>Dimensions &amp; Grid</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-cyan-400 font-bold">
                  {telemetry.dimensionsSummary}
                </span>
                {openSections.dimensions ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </div>
            </button>

            {openSections.dimensions && (
              <div className="space-y-4 pt-2 pb-3 text-xs">
                {/* Seamless Panel Transitions Toggle */}
                <button
                  type="button"
                  onClick={onToggleSeamless}
                  className={`w-full p-2.5 rounded-xl border text-left transition-all flex items-center justify-between cursor-pointer ${
                    config.seamlessPanels
                      ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-200'
                      : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Link2 className={`w-4 h-4 ${config.seamlessPanels ? 'text-emerald-400' : 'text-slate-400'}`} />
                    <div>
                      <div className="font-semibold text-[11px]">Seamless Panel Transitions</div>
                      <div className="text-[10px] text-slate-400">
                        Zero seam reveal + continuous cross-panel relief flow
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${
                      config.seamlessPanels ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {config.seamlessPanels ? 'ON' : 'OFF'}
                  </span>
                </button>
                <DimensionsSection {...sectionProps} />
              </div>
            )}
          </div>

          {/* SECTION 2: MODULAR & CONNECTORS */}
          <div className="pt-2">
            <button
              onClick={() => toggleSection('modular')}
              className="w-full flex items-center justify-between py-2 text-left text-xs font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-2">
                <Box className="w-4 h-4 text-cyan-400" />
                <span>Modular &amp; Connectors</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono text-slate-400 capitalize">
                  {config.panelSystem !== 'elevation' &&
                  config.panelSystem !== 'angled' &&
                  config.panelSystem !== 'triangle' &&
                  config.mode === 'standard'
                    ? 'Disabled in Standard'
                    : config.mode}
                </span>
                {openSections.modular ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </div>
            </button>

            {openSections.modular && (
              <div className="space-y-4 pt-2 pb-3 text-xs">
                <ModularSection {...sectionProps} />
              </div>
            )}
          </div>

          {/* SECTION 3: HEIGHTS / ANGLES / SLOPE RELIEF */}
          <div className="pt-2">
            <button
              onClick={() => toggleSection('heights')}
              className="w-full flex items-center justify-between py-2 text-left text-xs font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-cyan-400" />
                <span>{telemetry.heightsSectionTitle}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono text-cyan-400 font-bold">
                  {telemetry.heightsSummary}
                </span>
                {openSections.heights ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </div>
            </button>

            {openSections.heights && (
              <div className="space-y-4 pt-2 pb-3 text-xs">
                <ReliefSection {...sectionProps} />
              </div>
            )}
          </div>

          {/* SECTION 4: PATTERNS & PRESETS */}
          <div className="pt-2">
            <button
              onClick={() => toggleSection('presets')}
              className="w-full flex items-center justify-between py-2 text-left text-xs font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-2">
                <Dices className="w-4 h-4 text-amber-400" />
                <span>{telemetry.presetsSectionTitle}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono text-amber-400 font-semibold">
                  {telemetry.presetsSummary}
                </span>
                {openSections.presets ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </div>
            </button>

            {openSections.presets && (
              <div className="space-y-4 pt-2 pb-3 text-xs">
                <PresetsSection {...sectionProps} />

                {/* Reusable Cross-System Architectural Design Presets */}
                <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-white">Architectural Style Presets</span>
                    <span className="text-[10px] font-mono text-cyan-400">Reusable</span>
                  </div>

                  <div className="grid grid-cols-1 gap-1.5">
                    {ARCHITECTURAL_DESIGN_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onApplyDesignPreset(preset)}
                        className="w-full p-2 bg-slate-950/70 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 rounded-lg text-left transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-100 text-[11px]">{preset.name}</span>
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 uppercase">
                            {preset.tag}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                          {preset.description}
                        </p>
                      </button>
                    ))}
                  </div>

                  {/* Save & Manage Custom Presets */}
                  <div className="p-2.5 bg-slate-950/60 border border-slate-800 rounded-xl space-y-2">
                    <div className="text-[10px] font-mono uppercase text-slate-400">Save Custom Style Preset</div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={customPresetName}
                        onChange={(e) => setCustomPresetName(e.target.value)}
                        placeholder="Preset name (e.g. Studio Charcoal)"
                        className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-[11px] text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onSaveCustomPreset(customPresetName);
                          setCustomPresetName('');
                        }}
                        className="px-2.5 py-1 bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        <span>Save</span>
                      </button>
                    </div>

                    {customPresets.length > 0 && (
                      <div className="space-y-1 pt-1">
                        {customPresets.map((cp) => (
                          <div
                            key={cp.id}
                            className="flex items-center justify-between gap-2 px-2 py-1.5 bg-slate-900/90 border border-slate-800 rounded-lg"
                          >
                            <button
                              type="button"
                              onClick={() => onApplyDesignPreset(cp)}
                              className="flex-1 text-left text-[11px] font-medium text-slate-200 hover:text-cyan-300 truncate cursor-pointer"
                              title={cp.description}
                            >
                              {cp.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteCustomPreset(cp.id)}
                              className="text-slate-500 hover:text-rose-400 p-0.5 cursor-pointer"
                              title="Delete custom preset"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* SECTION 5: COLORS & FILAMENTS */}
          <div className="pt-2">
            <button
              onClick={() => toggleSection('colors')}
              className="w-full flex items-center justify-between py-2 text-left text-xs font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-cyan-400" />
                <span>Colors &amp; Filaments</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono text-cyan-400 font-semibold">
                  {config.colorCount} Colors
                </span>
                {openSections.colors ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </div>
            </button>

            {openSections.colors && (
              <div className="space-y-3.5 pt-2 pb-3 text-xs">
                {/* Color Strategy Selector */}
                <div className="flex p-1 bg-slate-950 rounded-lg border border-slate-800">
                  <button
                    onClick={() =>
                      onConfigChange({ colorAssignmentMode: system.configurator.colorStrategyMode })
                    }
                    className={`flex-1 py-1.5 text-xs font-semibold rounded transition-colors ${
                      config.colorAssignmentMode === system.configurator.colorStrategyMode
                        ? 'bg-cyan-500 text-slate-950 shadow-sm font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {system.configurator.colorStrategyLabel}
                  </button>
                  <button
                    onClick={() => onConfigChange({ colorAssignmentMode: 'random' })}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded transition-colors ${
                      config.colorAssignmentMode === 'random'
                        ? 'bg-cyan-500 text-slate-950 shadow-sm font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Random
                  </button>
                  <button
                    onClick={() => onConfigChange({ colorAssignmentMode: 'manual' })}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded transition-colors ${
                      config.colorAssignmentMode === 'manual'
                        ? 'bg-cyan-500 text-slate-950 shadow-sm font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Paint
                  </button>
                </div>

                {/* Color Count Selector */}
                <div className="p-2.5 bg-slate-950/60 rounded-lg border border-slate-800 flex items-center justify-between">
                  <span className="text-slate-300 font-medium">Palette Size:</span>
                  <div className="flex items-center gap-1">
                    {[2, 3, 4, 6, 8].map((count) => (
                      <button
                        key={count}
                        onClick={() => onConfigChange({ colorCount: count })}
                        className={`px-2 py-0.5 text-xs font-mono font-semibold rounded transition-colors ${
                          config.colorCount === count
                            ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-500/40'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Swatches */}
                <div className="space-y-2">
                  <div className="text-slate-300 font-medium text-[11px]">Active Filament Swatches:</div>
                  <div className="flex flex-wrap items-center gap-2">
                    {activePalette.map((col, idx) => (
                      <button
                        key={col.hex}
                        onClick={() =>
                          onConfigChange({ activeColor: col.hex, colorAssignmentMode: 'manual' })
                        }
                        className={`w-7 h-7 rounded-full border-2 transition-transform relative flex items-center justify-center cursor-pointer ${
                          config.activeColor === col.hex
                            ? 'scale-110 border-white shadow-lg ring-2 ring-cyan-400'
                            : 'border-slate-700 hover:scale-105'
                        }`}
                        style={{ backgroundColor: col.hex }}
                        title={`${col.name} (Tier ${idx + 1})`}
                      >
                        {config.colorAssignmentMode === 'by-height' && (
                          <span className="text-[9px] font-bold text-slate-950 bg-white/80 px-1 rounded-full">
                            T{idx + 1}
                          </span>
                        )}
                        {config.colorAssignmentMode === 'by-angle' &&
                          system.configurator.colorStrategyMode === 'by-angle' &&
                          (config.panelSystem === 'hexslat' || config.panelSystem === 'hexagon'
                            ? idx < 6
                            : idx < 4) && (
                            <span className="text-[8px] font-bold text-slate-950 bg-white/90 px-1 rounded-full">
                              {config.panelSystem === 'hexslat' || config.panelSystem === 'hexagon'
                                ? `${idx * 60}°`
                                : idx === 0
                                ? '0°'
                                : idx === 1
                                ? '90°'
                                : idx === 2
                                ? '180°'
                                : '270°'}
                            </span>
                          )}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      onClick={() => onApplyColorToAll(config.activeColor)}
                      className="flex-1 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-750 rounded-lg transition-colors border border-slate-700"
                    >
                      Apply to All
                    </button>
                    <button
                      onClick={onRandomizeColors}
                      className="flex-1 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-750 rounded-lg transition-colors border border-slate-700 flex items-center justify-center gap-1"
                    >
                      <Sparkles className="w-3 h-3 text-cyan-400" />
                      <span>Randomize</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* SECTION 6: CAD / 3MF EXPORT & PRE-FLIGHT AUDIT */}
          <div className="pt-2">
            <button
              onClick={() => toggleSection('export')}
              className="w-full flex items-center justify-between py-2 text-left text-xs font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-2">
                <Download className="w-4 h-4 text-emerald-400" />
                <span>CAD / 3MF Export</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono text-emerald-400 font-semibold">
                  Watertight
                </span>
                {openSections.export ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </div>
            </button>

            {openSections.export && (
              <div className="space-y-3.5 pt-2 pb-3 text-xs">
                {(() => {
                  const isMeshBlocked = repairReport ? !repairReport.exportAllowed : false;
                  const isParamBlocked = printability ? !printability.isPrintable : false;
                  const isBlocked = isMeshBlocked || isParamBlocked;
                  const blockerMessages = [
                    ...(printability?.errors.map((e) => e.message) ?? []),
                    ...(repairReport?.blockers ?? []),
                  ];

                  return (
                    <>
                      {/* Watertight & Printability Pre-Flight Audit Card */}
                      <div
                        className={`p-3 rounded-xl space-y-2.5 border ${
                          isBlocked
                            ? 'bg-rose-950/30 border-rose-500/50'
                            : 'bg-slate-950/70 border-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            {isBlocked ? (
                              <ShieldAlert className="w-4 h-4 text-rose-400" />
                            ) : (
                              <ShieldCheck className="w-4 h-4 text-emerald-400" />
                            )}
                            <span className="font-bold text-white text-[11px]">
                              {isBlocked ? 'Export Blocked — Validation Failed' : 'Watertight & Print Pre-Flight'}
                            </span>
                          </div>
                          {onRunManifoldAudit && (
                            <button
                              onClick={onRunManifoldAudit}
                              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white text-[10px] font-semibold rounded-md border border-slate-700 transition-colors flex items-center gap-1 cursor-pointer"
                            >
                              <ShieldCheck className="w-3 h-3 text-cyan-400" />
                              <span>Audit Now</span>
                            </button>
                          )}
                        </div>

                        {isBlocked ? (
                          <div className="p-2.5 bg-slate-950/90 border border-rose-500/40 rounded-lg space-y-1">
                            <div className="text-[11px] font-semibold text-rose-300">
                              Fix these geometry or printability blockers before exporting:
                            </div>
                            <ul className="list-disc pl-4 space-y-0.5 text-[10px] text-rose-200">
                              {blockerMessages.map((msg, i) => (
                                <li key={i}>{msg}</li>
                              ))}
                            </ul>
                          </div>
                        ) : repairReport ? (
                          <div className="p-2.5 bg-slate-900/90 border border-emerald-500/30 rounded-lg space-y-1.5">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-semibold text-emerald-400 flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>{repairReport.status === 'perfect' ? '100% Watertight & Manifold' : 'Repaired & Watertight'}</span>
                              </span>
                              <span className="font-mono text-slate-400 text-[10px]">
                                {repairReport.finalTriangles.toLocaleString()} Triangles
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-1 pt-1 text-[10px] text-slate-400 font-mono border-t border-slate-800/80">
                              <div>Non-Manifold: <strong className="text-emerald-400">0</strong></div>
                              <div>Open Edges: <strong className="text-emerald-400">{repairReport.boundaryEdgesRemaining}</strong></div>
                              <div>Welded: <strong className="text-cyan-400">{repairReport.weldedVertices}</strong></div>
                            </div>
                          </div>
                        ) : (
                          <div className="p-2 bg-slate-900/50 border border-slate-800/80 rounded flex items-center justify-between text-[10px] text-slate-400">
                            <span>Printable rules verified · Pre-export gate active</span>
                            <span className="text-emerald-400 font-semibold font-mono">Ready</span>
                          </div>
                        )}

                        {printability && printability.warnings.length > 0 && (
                          <div className="p-2 bg-amber-950/30 border border-amber-500/35 rounded-lg flex items-start gap-2 text-[10px] text-amber-200">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                            <span>{printability.warnings[0].message}</span>
                          </div>
                        )}
                      </div>

                      {/* Primary Multi-Color 3MF & Complete ZIP Export Buttons */}
                      <div className="space-y-2">
                        <button
                          onClick={onExport3MF}
                          disabled={isBlocked}
                          className="w-full py-2.5 bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/25 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          <FileCode className="w-4 h-4" />
                          <span>Download Colored .3MF</span>
                        </button>

                        <button
                          onClick={onExportZip}
                          disabled={isExportingZip || isBlocked}
                          className="w-full py-2.5 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 hover:text-white font-bold text-xs rounded-lg border border-emerald-500/40 transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                          title="Packages 3MF, Base/Relief/Assembly/Key STLs, individual part STLs, JSON config & README"
                        >
                          <Archive className="w-4 h-4 text-emerald-400" />
                          <span>{isExportingZip ? 'Building Complete .ZIP...' : 'Download Complete .ZIP Bundle'}</span>
                        </button>
                      </div>

                      {/* STL Export Buttons */}
                      <div className="space-y-1.5 pt-1">
                        <div className="text-[10px] text-slate-400 font-mono uppercase tracking-wider">STL Options:</div>
                        <button
                          onClick={onExportBaseStl}
                          disabled={isBlocked}
                          className="w-full p-2 bg-slate-950/60 hover:bg-slate-800 border border-slate-800 rounded-lg text-left transition-colors flex items-center justify-between cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          <div>
                            <div className="text-xs font-semibold text-white">{exportLabels.baseTitle}</div>
                            <div className="text-[10px] text-slate-400">{exportLabels.baseSubtitle}</div>
                          </div>
                          <Download className="w-3.5 h-3.5 text-slate-400" />
                        </button>

                        <button
                          onClick={onExportBlocksStl}
                          disabled={isBlocked}
                          className="w-full p-2 bg-slate-950/60 hover:bg-slate-800 border border-slate-800 rounded-lg text-left transition-colors flex items-center justify-between cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          <div>
                            <div className="text-xs font-semibold text-white">{exportLabels.blocksTitle}</div>
                            <div className="text-[10px] text-slate-400">{exportLabels.blocksSubtitle}</div>
                          </div>
                          <Download className="w-3.5 h-3.5 text-slate-400" />
                        </button>

                        <button
                          onClick={onExportAllStl}
                          disabled={isBlocked}
                          className="w-full p-2 bg-slate-950/60 hover:bg-slate-800 border border-slate-800 rounded-lg text-left transition-colors flex items-center justify-between cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          <div>
                            <div className="text-xs font-semibold text-white">{exportLabels.allTitle}</div>
                            <div className="text-[10px] text-slate-400">{exportLabels.allSubtitle}</div>
                          </div>
                          <Download className="w-3.5 h-3.5 text-slate-400" />
                        </button>
                      </div>
                    </>
                  );
                })()}

                {/* System Configuration JSON Import & Export */}
                {(onExportConfig || onImportConfigFile) && (
                  <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <FileJson className="w-4 h-4 text-cyan-400" />
                        <span className="font-bold text-white text-[11px]">System Configuration</span>
                      </div>
                      <span className="text-[10px] font-mono text-cyan-400 font-semibold uppercase">
                        .JSON
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 leading-snug">
                      Save or load all pitch, tolerance, heights, angles, and color cell assignments for this tile system.
                    </p>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      {onExportConfig && (
                        <button
                          onClick={onExportConfig}
                          className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-200 hover:text-white border border-slate-800 rounded-lg text-[11px] font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                          title={`Save norholm_${config.panelSystem ?? 'elevation'}_config.json`}
                        >
                          <Download className="w-3.5 h-3.5 text-cyan-400" />
                          <span>Export JSON</span>
                        </button>
                      )}
                      {onImportConfigFile && (
                        <label
                          className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-200 hover:text-white border border-slate-800 rounded-lg text-[11px] font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                          title="Load a saved .json configuration file"
                        >
                          <Upload className="w-3.5 h-3.5 text-cyan-400" />
                          <span>Import JSON</span>
                          <input
                            type="file"
                            accept=".json,application/json"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                onImportConfigFile(file);
                                e.target.value = '';
                              }
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                )}

                {/* Viewport View Options */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.showDimensions}
                      onChange={(e) => onConfigChange({ showDimensions: e.target.checked })}
                      className="rounded border-slate-700 text-cyan-500"
                    />
                    <span>Dimensions</span>
                  </label>

                  <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.showWireframe}
                      onChange={(e) => onConfigChange({ showWireframe: e.target.checked })}
                      className="rounded border-slate-700 text-cyan-500"
                    />
                    <span>Wireframe</span>
                  </label>

                  <label
                    className="flex items-center gap-1.5 text-[11px] text-fuchsia-300 cursor-pointer"
                    title="X-Ray view highlighting Male connectors (Magenta) vs Female sockets (Yellow)"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(config.showConnectorDebug)}
                      onChange={(e) => onConfigChange({ showConnectorDebug: e.target.checked })}
                      className="rounded border-slate-700 text-fuchsia-500"
                    />
                    <span>Fit Debug</span>
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
};
