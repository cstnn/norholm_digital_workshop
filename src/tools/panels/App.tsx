/**
 * App.tsx
 * Root state coordinator for NORHOLM Modular Wall Panel Generator.
 * Delegates all CAD geometry generation, validation gates, STL/3MF serialization,
 * and ZIP packaging to the geometry Web Worker (`geometryWorkerClient`).
 */

import { STUDIO_COMMAND_EVENT, STUDIO_EXPORT_STATE_EVENT, type StudioCommand } from '../../studioCommands';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CameraPreset,
  CellData,
  GridConfig,
  PanelSystem,
} from './types/grid';
import {
  ALL_FILAMENTS,
  computeDerivedMetrics,
  DEFAULT_LIGHT_GRAY,
  getActiveTierIndices,
  getPlusConnectorMaxHeight,
} from './utils/cadPrimitives';
import { triggerBinaryDownload } from './utils/browserDownload';
import { MeshDiagnosticReport } from './utils/meshRepair';
import { exportSystemConfig, parseConfigFile } from './utils/configManager';
import { exportActiveSystemZipBundle } from './utils/bundleExporter';
import {
  deleteSavedProject,
  listSavedProjects,
  saveAutosaveSession,
  SavedProjectRecord,
  saveNamedProject,
} from './utils/projectStorage';
import {
  applyDesignPresetToConfig,
  deleteCustomPreset,
  DesignPresetDefinition,
  loadCustomPresets,
  saveCustomPreset,
} from './engine/presets';
import {
  PrintabilityValidationResult,
  sanitizePrintableConfig,
  validatePrintableConfig,
} from './engine/parameterValidator';
import { applySeamlessTransitions } from './engine/seamlessTransitions';
import { geometryWorkerClient } from './engine/geometryWorkerClient';
import { useProjectHistory } from './hooks/useProjectHistory';
import { getTileSystem } from './systems/registry';
import { AnglePatternType, ExportTargetKind, PresetType } from './systems/types';
import { ThreeCanvas } from './components/ThreeCanvas';
import { TopBar } from './components/TopBar';
import { ControlDock } from './components/ControlDock';
import { LandingPage } from './components/LandingPage';
import {
  AlertCircle,
  BookmarkPlus,
  CheckCircle2,
  FolderOpen,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';

export function getSystemDefaults(system: PanelSystem): { config: GridConfig; cells: CellData[] } {
  return getTileSystem(system).configurator.getDefaults();
}

function synchronizeCellColors(
  cells: CellData[],
  config: GridConfig,
  palette: string[]
): CellData[] {
  if (config.colorAssignmentMode === 'by-height') {
    return cells.map((cell) => ({
      ...cell,
      color: palette[cell.heightTier % palette.length],
    }));
  }
  if (config.colorAssignmentMode === 'by-angle') {
    return cells.map((cell) => ({
      ...cell,
      color: palette[(cell.angleDirection ?? 0) % palette.length],
    }));
  }
  if (config.colorAssignmentMode === 'random') {
    return cells.map((cell) => ({
      ...cell,
      color: palette[Math.floor(Math.random() * palette.length)],
    }));
  }
  return cells;
}

function buildSyncedGridCells(
  prevCells: CellData[],
  newCols: number,
  newRows: number,
  config: GridConfig,
  palette: string[]
): CellData[] {
  const existingMap = new Map<string, CellData>();
  prevCells.forEach((c) => existingMap.set(`${c.col}-${c.row}`, c));

  const updated: CellData[] = [];
  for (let r = 0; r < newRows; r++) {
    for (let c = 0; c < newCols; c++) {
      const key = `${c}-${r}`;
      const existing = existingMap.get(key);
      if (existing) {
        updated.push(existing);
      } else {
        const tier = (c + r) % 4;
        const dir = (c + r) % 4;
        const color =
          config.colorAssignmentMode === 'by-height'
            ? palette[tier % palette.length]
            : config.colorAssignmentMode === 'by-angle'
            ? palette[dir % palette.length]
            : config.activeColor || DEFAULT_LIGHT_GRAY;
        updated.push({
          id: `cell-${c}-${r}`,
          col: c,
          row: r,
          heightTier: tier,
          angleDirection: dir,
          color,
          active: true,
        });
      }
    }
  }
  return updated;
}

export default function App() {
  const [activeView, setActiveView] = useState<'landing' | 'studio'>('landing');

  const initialDefaults = useMemo(() => getSystemDefaults('elevation'), []);
  const {
    config,
    cells,
    canUndo,
    canRedo,
    commit,
    resetHistory,
    undo,
    redo,
  } = useProjectHistory(initialDefaults);

  const metrics = useMemo(() => computeDerivedMetrics(config), [config]);

  const activePalette = useMemo(() => {
    return ALL_FILAMENTS.slice(0, config.colorCount || 4);
  }, [config.colorCount]);

  const livePrintability = useMemo(() => validatePrintableConfig(config), [config]);
  const [workerPrintability, setWorkerPrintability] =
    useState<PrintabilityValidationResult | null>(null);
  const printability = workerPrintability ?? livePrintability;

  const [cameraPreset, setCameraPreset] = useState<CameraPreset | null>(null);
  const [repairReport, setRepairReport] = useState<MeshDiagnosticReport | null>(null);
  const [showToast, setShowToast] = useState(false);
  const [configToast, setConfigToast] = useState<{ message: string; isError?: boolean } | null>(null);
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [isExporting3mf, setIsExporting3mf] = useState(false);
  const [isGenerating, setIsGenerating] = useState(true);
  const [isRunningAudit, setIsRunningAudit] = useState(false);

  const [customPresets, setCustomPresets] = useState<DesignPresetDefinition[]>(() =>
    loadCustomPresets()
  );
  const [savedProjects, setSavedProjects] = useState<SavedProjectRecord[]>(() =>
    listSavedProjects()
  );
  const [isProjectsModalOpen, setIsProjectsModalOpen] = useState(false);
  const [projectNameInput, setProjectNameInput] = useState('');

  useEffect(() => {
    setWorkerPrintability(null);
  }, [config]);

  useEffect(() => {
    if (showToast) {
      const timer = setTimeout(() => setShowToast(false), 6000);
      return () => clearTimeout(timer);
    }
  }, [showToast]);

  useEffect(() => {
    if (configToast) {
      const timer = setTimeout(() => setConfigToast(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [configToast]);

  // Debounced autosave while working in Studio
  useEffect(() => {
    if (activeView !== 'studio') return;
    const timer = window.setTimeout(() => {
      saveAutosaveSession(config, cells);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [activeView, config, cells]);

  // Unified config update handler delegating system-specific cell updates & print sanitization
  const handleConfigChange = useCallback(
    (updates: Partial<GridConfig>) => {
      const updateKeys = Object.keys(updates).sort().join(',');
      const isSliderLike =
        updateKeys.length > 0 &&
        updates.mode === undefined &&
        updates.panelSystem === undefined &&
        updates.colorAssignmentMode === undefined;

      const adjustmentsCollected: string[] = [];

      commit(
        (prev) => {
          const merged: GridConfig = { ...prev.config, ...updates };
          const { config: safeConfig, adjustments } = sanitizePrintableConfig(merged);
          adjustmentsCollected.push(...adjustments);

          const system = getTileSystem(safeConfig.panelSystem);
          const nextPalette = ALL_FILAMENTS.slice(0, safeConfig.colorCount || 4);
          let nextCells = prev.cells;

          if (system.configurator.onConfigUpdate) {
            const updatedCells = system.configurator.onConfigUpdate(
              prev.config,
              updates,
              prev.cells,
              nextPalette
            );
            if (updatedCells) {
              nextCells = updatedCells;
            }
          }

          if (
            updates.enableTier2 !== undefined ||
            updates.enableTier3 !== undefined ||
            updates.enableTier4 !== undefined
          ) {
            const activeIndices = getActiveTierIndices(safeConfig);
            nextCells = nextCells.map((cell) => {
              if (!activeIndices.includes(cell.heightTier)) {
                const clampedTier = activeIndices[activeIndices.length - 1];
                const color =
                  safeConfig.colorAssignmentMode === 'by-height'
                    ? nextPalette[clampedTier % nextPalette.length]
                    : cell.color;
                return { ...cell, heightTier: clampedTier, color };
              }
              return cell;
            });
          }

          if (
            updates.colorAssignmentMode !== undefined ||
            updates.colorCount !== undefined
          ) {
            nextCells = synchronizeCellColors(nextCells, safeConfig, nextPalette);
          }

          return { config: safeConfig, cells: nextCells };
        },
        isSliderLike ? { coalesceKey: `cfg:${updateKeys}` } : undefined
      );

      if (adjustmentsCollected.length > 0) {
        setConfigToast({
          message: adjustmentsCollected[0],
          isError: false,
        });
      }
      setRepairReport(null);
    },
    [commit]
  );

  // Switch systems cleanly from Catalogue
  const handleSelectSystem = (system: PanelSystem) => {
    const defaults = getSystemDefaults(system);
    const { config: safeConfig } = sanitizePrintableConfig(defaults.config);
    resetHistory({ config: safeConfig, cells: defaults.cells });
    setRepairReport(null);
    setCameraPreset('iso');
    setActiveView('studio');
  };

  // Resume autosave or saved project from Landing or Modal
  const handleResumeProject = useCallback(
    (record: SavedProjectRecord) => {
      const sys = record.panelSystem || record.config.panelSystem || 'elevation';
      const defaults = getSystemDefaults(sys);
      const merged: GridConfig = {
        ...defaults.config,
        ...record.config,
        panelSystem: sys,
        dimensions: {
          ...defaults.config.dimensions,
          ...(record.config.dimensions || {}),
        },
      };
      const { config: safeConfig } = sanitizePrintableConfig(merged);
      const loadedCells =
        Array.isArray(record.cells) && record.cells.length > 0
          ? record.cells
          : defaults.cells;
      resetHistory({ config: safeConfig, cells: loadedCells });
      setRepairReport(null);
      setIsProjectsModalOpen(false);
      setCameraPreset('iso');
      setActiveView('studio');
      setConfigToast({
        message: `Loaded project: ${record.name}`,
        isError: false,
      });
    },
    [resetHistory]
  );

  // Dimension changes (snapped in 50mm increments up to 350mm) + printable sanitization
  const handleDimensionChange = useCallback(
    (key: 'width' | 'depth' | 'pitch' | 'dividerWidth', value: number) => {
      const adjustmentsCollected: string[] = [];

      commit(
        (prev) => {
          const newDims = { ...prev.config.dimensions };
          if (key === 'width' || key === 'depth') {
            const snapped = Math.min(350, Math.max(100, Math.round(value / 50) * 50));
            newDims[key] = snapped;
          } else if (key === 'dividerWidth') {
            const clampedSpacing = Math.min(4.0, Math.max(1.6, value));
            newDims.dividerWidth = clampedSpacing;
            newDims.outerRim = clampedSpacing / 2;
          } else if (key === 'pitch') {
            newDims.pitch = value;
          }

          const candidate: GridConfig = { ...prev.config, dimensions: newDims };
          const { config: safeConfig, adjustments } = sanitizePrintableConfig(candidate);
          adjustmentsCollected.push(...adjustments);

          let nextCells = prev.cells;
          if (safeConfig.panelSystem === 'elevation' || safeConfig.panelSystem === 'angled') {
            const newCols = Math.max(
              1,
              Math.round(safeConfig.dimensions.width / safeConfig.dimensions.pitch)
            );
            const newRows = Math.max(
              1,
              Math.round(safeConfig.dimensions.depth / safeConfig.dimensions.pitch)
            );
            const palette = ALL_FILAMENTS.slice(0, safeConfig.colorCount || 4);
            nextCells = buildSyncedGridCells(prev.cells, newCols, newRows, safeConfig, palette);
          }
          return { config: safeConfig, cells: nextCells };
        },
        { coalesceKey: `dim:${key}` }
      );

      if (adjustmentsCollected.length > 0) {
        setConfigToast({ message: adjustmentsCollected[0], isError: false });
      }
      setRepairReport(null);
    },
    [commit]
  );

  // Height tier adjustment + printable sanitization
  const handleHeightTierChange = useCallback(
    (index: number, value: number) => {
      const adjustmentsCollected: string[] = [];

      commit(
        (prev) => {
          const newTiers = [...prev.config.heightTiers] as [number, number, number, number];
          newTiers[index] = Math.max(5, value);
          const tempConfig: GridConfig = { ...prev.config, heightTiers: newTiers };
          const maxConnH = getPlusConnectorMaxHeight(tempConfig);
          const connH =
            prev.config.connectorHeight !== undefined
              ? Math.max(1.0, Math.min(prev.config.connectorHeight, maxConnH))
              : maxConnH;
          const { config: safeConfig, adjustments } = sanitizePrintableConfig({
            ...tempConfig,
            connectorHeight: connH,
          });
          adjustmentsCollected.push(...adjustments);
          return { config: safeConfig, cells: prev.cells };
        },
        { coalesceKey: `tier:${index}` }
      );

      if (adjustmentsCollected.length > 0) {
        setConfigToast({ message: adjustmentsCollected[0], isError: false });
      }
      setRepairReport(null);
    },
    [commit]
  );

  // Seamless Panel Transitions toggle
  const handleToggleSeamless = useCallback(() => {
    let nextSeamless = false;
    commit((prev) => {
      nextSeamless = !prev.config.seamlessPanels;
      const transitioned = applySeamlessTransitions(prev.config, nextSeamless);
      const { config: safeConfig } = sanitizePrintableConfig(transitioned);
      return { config: safeConfig, cells: prev.cells };
    });
    setRepairReport(null);
    setConfigToast({
      message: nextSeamless
        ? 'Seamless Panel Transitions enabled (0mm border gap & continuous field flow).'
        : 'Seamless Panel Transitions disabled (standard reveal joints restored).',
      isError: false,
    });
  }, [commit]);

  // Architectural Design Presets (Built-in & Custom)
  const handleApplyDesignPreset = useCallback(
    (preset: DesignPresetDefinition) => {
      let adjustmentsApplied: string[] = [];
      commit((prev) => {
        const res = applyDesignPresetToConfig(preset, prev.config, prev.cells);
        adjustmentsApplied = res.adjustments;
        return { config: res.config, cells: res.cells };
      });
      setRepairReport(null);
      setConfigToast({
        message:
          adjustmentsApplied.length > 0
            ? `Applied "${preset.name}" (${adjustmentsApplied[0]})`
            : `Applied preset "${preset.name}"`,
        isError: false,
      });
    },
    [commit]
  );

  const handleSaveCustomPreset = useCallback(
    (name: string) => {
      const updated = saveCustomPreset(name, config);
      setCustomPresets(updated);
      setConfigToast({
        message: `Saved custom style preset "${name.trim() || 'Custom Style'}"`,
        isError: false,
      });
    },
    [config]
  );

  const handleDeleteCustomPreset = useCallback((id: string) => {
    const updated = deleteCustomPreset(id);
    setCustomPresets(updated);
  }, []);

  // Named Project Save / Quick Save / Delete
  const handleQuickSaveProject = useCallback(() => {
    const defaultName = `${(config.panelSystem ?? 'elevation').toUpperCase()} · ${new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
    const { projects, saved } = saveNamedProject(defaultName, config, cells);
    setSavedProjects(projects);
    setConfigToast({
      message: `Saved project "${saved.name}" locally`,
      isError: false,
    });
  }, [config, cells]);

  const handleSaveNamedProjectFromModal = useCallback(
    (name: string) => {
      const { projects, saved } = saveNamedProject(name, config, cells);
      setSavedProjects(projects);
      setProjectNameInput('');
      setConfigToast({
        message: `Saved project "${saved.name}"`,
        isError: false,
      });
    },
    [config, cells]
  );

  const handleDeleteSavedProject = useCallback((id: string) => {
    setSavedProjects(deleteSavedProject(id));
  }, []);

  // Interactive 3D click handler delegated to active TileSystemModule
  const handleCellClick = useCallback(
    (cellId: string) => {
      commit((prev) => {
        const nextConfig =
          prev.config.panelSystem === 'bauhaus'
            ? { ...prev.config, bauhausSelectedCellId: cellId }
            : prev.config;
        const system = getTileSystem(nextConfig.panelSystem);
        const palette = ALL_FILAMENTS.slice(0, nextConfig.colorCount || 4);
        const nextCells = prev.cells.map((cell) => {
          if (cell.id !== cellId) return cell;
          if (nextConfig.toolMode === 'paint') {
            return { ...cell, color: nextConfig.activeColor };
          }
          if (system.configurator.onCellClick) {
            return system.configurator.onCellClick(cell, nextConfig, palette);
          }
          return cell;
        });
        return { config: nextConfig, cells: nextCells };
      });
      setRepairReport(null);
    },
    [commit]
  );

  const handleUpdateCell = useCallback(
    (cellId: string, patch: Partial<CellData>) => {
      commit((prev) => ({
        config: prev.config,
        cells: prev.cells.map((cell) => (cell.id === cellId ? { ...cell, ...patch } : cell)),
      }));
      setRepairReport(null);
    },
    [commit]
  );

  const handleUpdateAllCells = useCallback(
    (patch: Partial<CellData>) => {
      commit((prev) => ({
        config: prev.config,
        cells: prev.cells.map((cell) => ({ ...cell, ...patch })),
      }));
      setRepairReport(null);
    },
    [commit]
  );

  // Apply Facet Patterns delegated to active TileSystemModule
  const handleApplyAnglePattern = useCallback(
    (pattern: AnglePatternType) => {
      commit((prev) => {
        const system = getTileSystem(prev.config.panelSystem);
        if (!system.configurator.onApplyAnglePattern) return prev;
        const palette = ALL_FILAMENTS.slice(0, prev.config.colorCount || 4);
        return {
          config: prev.config,
          cells: system.configurator.onApplyAnglePattern(pattern, prev.cells, prev.config, palette),
        };
      });
      setRepairReport(null);
    },
    [commit]
  );

  // Deterministic balanced count height randomizer
  const handleRandomizeHeights = useCallback(() => {
    commit((prev) => {
      const activeIndices = getActiveTierIndices(prev.config);
      const k = activeIndices.length;
      if (k === 0 || prev.cells.length === 0) return prev;

      const totalCells = prev.cells.length;
      const baseCount = Math.floor(totalCells / k);
      const remainder = totalCells % k;

      const tierPool: number[] = [];
      activeIndices.forEach((tierIdx, rank) => {
        const countForTier = baseCount + (rank < remainder ? 1 : 0);
        for (let i = 0; i < countForTier; i++) {
          tierPool.push(tierIdx);
        }
      });

      for (let i = tierPool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [tierPool[i], tierPool[j]] = [tierPool[j], tierPool[i]];
      }

      const palette = ALL_FILAMENTS.slice(0, prev.config.colorCount || 4);
      const nextCells = prev.cells.map((cell, idx) => {
        const assignedTier = tierPool[idx];
        const color =
          prev.config.colorAssignmentMode === 'by-height'
            ? palette[assignedTier % palette.length]
            : cell.color;
        return { ...cell, heightTier: assignedTier, color };
      });
      return { config: prev.config, cells: nextCells };
    });
    setRepairReport(null);
  }, [commit]);

  // Height Presets delegated to active TileSystemModule
  const handleApplyHeightPreset = useCallback(
    (preset: PresetType) => {
      commit((prev) => {
        const system = getTileSystem(prev.config.panelSystem);
        if (!system.configurator.onApplyHeightPreset) return prev;
        const palette = ALL_FILAMENTS.slice(0, prev.config.colorCount || 4);
        const prevMetrics = computeDerivedMetrics(prev.config);
        return {
          config: prev.config,
          cells: system.configurator.onApplyHeightPreset(
            preset,
            prev.config,
            prev.cells,
            prevMetrics,
            palette
          ),
        };
      });
      setRepairReport(null);
    },
    [commit]
  );

  // Color Actions
  const handleRandomizeColors = useCallback(() => {
    commit((prev) => {
      const palette = ALL_FILAMENTS.slice(0, prev.config.colorCount || 4);
      return {
        config: prev.config,
        cells: prev.cells.map((cell) => ({
          ...cell,
          color: palette[Math.floor(Math.random() * palette.length)],
        })),
      };
    });
  }, [commit]);

  const handleApplyColorToAll = useCallback(
    (color: string) => {
      commit((prev) => ({
        config: prev.config,
        cells: prev.cells.map((cell) => ({ ...cell, color })),
      }));
    },
    [commit]
  );

  // Reset active system to its defaults (preserved in undo stack!)
  const handleReset = useCallback(() => {
    const defaults = getSystemDefaults(config.panelSystem || 'elevation');
    const { config: safeConfig } = sanitizePrintableConfig(defaults.config);
    commit({ config: safeConfig, cells: defaults.cells });
    setRepairReport(null);
    setCameraPreset('iso');
  }, [commit, config.panelSystem]);

  // Pre-Flight Manifold Audit inside Web Worker
  const runManifoldAudit = useCallback(async () => {
    if (isRunningAudit) return;
    setIsRunningAudit(true);
    try {
      const res = await geometryWorkerClient.auditMesh(config, cells);
      setRepairReport(res.report);
      setWorkerPrintability(res.printability);
      setShowToast(true);
    } catch (err: unknown) {
      setConfigToast({
        message: err instanceof Error ? err.message : 'Manifold audit failed',
        isError: true,
      });
    } finally {
      setIsRunningAudit(false);
    }
  }, [config, cells, isRunningAudit]);

  // Unified Validated Export Pipeline (3MF & STL) via Web Worker with Hard Validation Gate
  const runValidatedExport = useCallback(
    async (target: ExportTargetKind, format: '3mf' | 'stl') => {
      try {
        const res = await geometryWorkerClient.exportModel(config, cells, target, format);
        setRepairReport(res.report);
        setWorkerPrintability(res.printability);
        setShowToast(true);

        if (!res.allowed || !res.bytes) {
          setConfigToast({
            message: res.report.message || 'Export blocked by validation gate.',
            isError: true,
          });
          return;
        }

        triggerBinaryDownload(res.bytes, res.filename, res.mimeType);
      } catch (err: unknown) {
        setConfigToast({
          message: err instanceof Error ? err.message : 'CAD export failed',
          isError: true,
        });
      }
    },
    [config, cells]
  );

  const handleExport3MF = async () => { if (isExporting3mf) return; setIsExporting3mf(true); try { await runValidatedExport('3mf', '3mf'); } finally { setIsExporting3mf(false); } };
  const handleExportBaseStl = () => void runValidatedExport('base-stl', 'stl');
  const handleExportBlocksStl = () => void runValidatedExport('blocks-stl', 'stl');
  const handleExportDucktailKey = () => void runValidatedExport('key-stl', 'stl');
  const handleExportAllStl = () => void runValidatedExport('all-stl', 'stl');

  const handleExportZipBundle = async () => {
    if (isExportingZip) return;
    setIsExportingZip(true);
    try {
      const { allowed, filename, report, entryCount } = await exportActiveSystemZipBundle(
        config,
        cells
      );
      setRepairReport(report);
      setShowToast(true);
      if (!allowed) {
        setConfigToast({
          message: `ZIP export blocked: ${report.message}`,
          isError: true,
        });
      } else {
        setConfigToast({
          message: `Exported ${filename} (${entryCount} files packed)`,
          isError: false,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'ZIP export failed';
      setConfigToast({
        message: `Failed to export ZIP archive: ${msg}`,
        isError: true,
      });
    } finally {
      setIsExportingZip(false);
    }
  };

  // System Configuration JSON Import & Export
  const handleExportConfig = () => {
    try {
      const filename = exportSystemConfig(config, cells);
      setConfigToast({
        message: `Saved configuration: ${filename}`,
        isError: false,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Export failed';
      setConfigToast({
        message: `Failed to export configuration: ${msg}`,
        isError: true,
      });
    }
  };

  const handleImportConfigFile = (file: File) => {
    parseConfigFile(
      file,
      ({ config: importedConfig, cells: importedCells, panelSystem, filename }) => {
        commit((prev) => {
          const defaults = getSystemDefaults(panelSystem);
          const merged: GridConfig = {
            ...defaults.config,
            ...prev.config,
            ...importedConfig,
            panelSystem,
          };
          const { config: safeConfig } = sanitizePrintableConfig(merged);
          const nextCells =
            importedCells && importedCells.length > 0 ? importedCells : prev.cells;
          return { config: safeConfig, cells: nextCells };
        });
        setRepairReport(null);
        setConfigToast({
          message: `Loaded ${filename} (${panelSystem.toUpperCase()} system)`,
          isError: false,
        });
      },
      (errorMsg) => {
        setConfigToast({
          message: errorMsg,
          isError: true,
        });
      }
    );
  };

  const isExportBlocked = Boolean(repairReport && !repairReport.exportAllowed) || Boolean(printability && !printability.isPrintable);
  const exportStatus = isExportBlocked ? 'blocked' : isExporting3mf || isExportingZip ? 'exporting' : isGenerating ? 'preparing' : 'ready';
  useEffect(() => { window.dispatchEvent(new CustomEvent(STUDIO_EXPORT_STATE_EVENT, { detail: { tool: 'panels', status: exportStatus, reason: isExportBlocked ? 'Geometry validation blocked export' : undefined } })); }, [exportStatus, isExportBlocked]);

  useEffect(() => {
    const onCommand = (event: Event) => {
      const command = (event as CustomEvent<StudioCommand>).detail;
      if (command.action === 'export3mf' && exportStatus === 'ready') void handleExport3MF();
      if (command.action === 'exportConfig') handleExportConfig();
      if (command.action === 'importConfig') handleImportConfigFile(command.file);
    };
    window.addEventListener(STUDIO_COMMAND_EVENT, onCommand);
    return () => window.removeEventListener(STUDIO_COMMAND_EVENT, onCommand);
  });

  if (activeView === 'landing') {
    return (
      <div className="w-full h-screen min-h-screen overflow-y-auto overflow-x-hidden bg-slate-950 touch-pan-y overscroll-y-contain">
        <LandingPage
          onSelectSystem={handleSelectSystem}
          onResumeProject={handleResumeProject}
        />
      </div>
    );
  }

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950">


      <ThreeCanvas
        config={config}
        cells={cells}
        onCellClick={handleCellClick}
        onHoverCellChange={() => {}}
        onToolModeChange={(toolMode) => handleConfigChange({ toolMode })}
        onConfigChange={handleConfigChange}
        onPrintabilityChange={setWorkerPrintability}
        onGenerationChange={setIsGenerating}
        cameraPresetTrigger={cameraPreset}
        onCameraPresetHandled={() => setCameraPreset(null)}
      />

      <div className="fixed bottom-4 left-6 z-20 pointer-events-none hidden md:block text-[11px] font-mono text-slate-500 bg-slate-950/70 border border-slate-800/80 px-2.5 py-1.5 rounded-md backdrop-blur-sm">
        Orbit: Left Click · Pan: Right Click · Zoom: Wheel · Undo: Ctrl/Cmd+Z
      </div>

      <ControlDock
        headerContent={<TopBar
        config={config}
        cells={cells}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={undo}
        onRedo={redo}
        onToggleSeamless={handleToggleSeamless}
        onOpenProjectsModal={() => {
          setSavedProjects(listSavedProjects());
          setIsProjectsModalOpen(true);
        }}
        onQuickSaveProject={handleQuickSaveProject}
        savedProjectsCount={savedProjects.length}
        printability={printability}
        isExportBlocked={isExportBlocked}
        onSetCameraPreset={(preset) => setCameraPreset(preset)}
        onConfigChange={handleConfigChange}
        onNavigateToLanding={() => setActiveView('landing')}
        onExportStl={handleExportAllStl}
        onExport3MF={handleExport3MF}
        onExportZip={handleExportZipBundle}
        isExportingZip={isExportingZip}
        onExportConfig={handleExportConfig}
        onImportConfigFile={handleImportConfigFile}
        onReset={handleReset}
      />}
        config={config}
        cells={cells}
        metrics={metrics}
        onConfigChange={handleConfigChange}
        onToggleSeamless={handleToggleSeamless}
        customPresets={customPresets}
        onApplyDesignPreset={handleApplyDesignPreset}
        onSaveCustomPreset={handleSaveCustomPreset}
        onDeleteCustomPreset={handleDeleteCustomPreset}
        printability={printability}
        onUpdateCell={handleUpdateCell}
        onUpdateAllCells={handleUpdateAllCells}
        onDimensionChange={handleDimensionChange}
        onHeightTierChange={handleHeightTierChange}
        onRandomizeHeights={handleRandomizeHeights}
        onApplyHeightPreset={handleApplyHeightPreset}
        onApplyAnglePattern={handleApplyAnglePattern}
        onRandomizeColors={handleRandomizeColors}
        onApplyColorToAll={handleApplyColorToAll}
        onExportBaseStl={handleExportBaseStl}
        onExportBlocksStl={handleExportBlocksStl}
        onExportAllStl={handleExportAllStl}
        onExport3MF={handleExport3MF}
        onExportZip={handleExportZipBundle}
        isExportingZip={isExportingZip}
        onExportConfig={handleExportConfig}
        onImportConfigFile={handleImportConfigFile}
        repairReport={repairReport}
        onRunManifoldAudit={runManifoldAudit}
        onExportDucktailKey={handleExportDucktailKey}
      />

      {/* Saved Projects Modal */}
      {isProjectsModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-cyan-400" />
                <h2 className="text-sm font-bold text-white">Saved Studio Projects</h2>
              </div>
              <button
                type="button"
                onClick={() => setIsProjectsModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-md cursor-pointer"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={projectNameInput}
                  onChange={(e) => setProjectNameInput(e.target.value)}
                  placeholder={`Save current (${(config.panelSystem ?? 'elevation').toUpperCase()}) as...`}
                  className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
                />
                <button
                  type="button"
                  onClick={() => handleSaveNamedProjectFromModal(projectNameInput)}
                  className="px-3.5 py-2 bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs rounded-lg flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>Save Project</span>
                </button>
              </div>

              <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                {savedProjects.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400 bg-slate-950/50 border border-slate-800 rounded-xl">
                    No named projects saved yet. Enter a name above to store this design in your browser.
                  </div>
                ) : (
                  savedProjects.map((proj) => (
                    <div
                      key={proj.id}
                      className="p-3 bg-slate-950/80 border border-slate-800 hover:border-cyan-500/40 rounded-xl flex items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => handleResumeProject(proj)}
                        className="flex-1 text-left min-w-0 cursor-pointer group"
                      >
                        <div className="text-xs font-semibold text-white group-hover:text-cyan-300 truncate">
                          {proj.name}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                          {proj.systemTitle} · {new Date(proj.updatedAt).toLocaleString()}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSavedProject(proj.id)}
                        className="p-1.5 text-slate-500 hover:text-rose-400 rounded-md cursor-pointer"
                        title="Delete project"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Manifold Audit / Validation Gate Toast */}
      {showToast && repairReport && (
        <div
          className={`fixed top-20 left-4 sm:left-6 z-50 max-w-sm w-full bg-slate-900/95 rounded-xl p-3.5 shadow-2xl backdrop-blur-md animate-in fade-in slide-in-from-top-2 duration-200 border ${
            repairReport.exportAllowed ? 'border-cyan-500/40' : 'border-rose-500/60'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div
                className={`p-1.5 rounded-lg shrink-0 mt-0.5 border ${
                  repairReport.exportAllowed
                    ? 'bg-emerald-500/15 border-emerald-500/30'
                    : 'bg-rose-500/15 border-rose-500/40'
                }`}
              >
                {repairReport.exportAllowed ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-rose-400" />
                )}
              </div>
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <span>
                    {repairReport.exportAllowed
                      ? 'Mesh Pre-Check Passed'
                      : 'Export Blocked — Validation Failed'}
                  </span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-mono font-semibold ${
                      repairReport.exportAllowed
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {repairReport.exportAllowed
                      ? repairReport.isManifold
                        ? 'Watertight'
                        : 'Repaired'
                      : 'Blocked'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 mt-1 leading-snug">
                  {repairReport.message}
                </p>
                {repairReport.blockers.length > 0 && (
                  <ul className="list-disc pl-4 mt-1.5 space-y-0.5 text-[10px] text-rose-300">
                    {repairReport.blockers.slice(0, 3).map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                )}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-[10px] text-slate-400 font-mono">
                  <span>
                    Triangles:{' '}
                    <strong className="text-white">
                      {repairReport.finalTriangles.toLocaleString()}
                    </strong>
                  </span>
                  <span>
                    Open Edges:{' '}
                    <strong
                      className={
                        repairReport.boundaryEdgesRemaining === 0
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }
                    >
                      {repairReport.boundaryEdgesRemaining}
                    </strong>
                  </span>
                  <span>
                    Welded:{' '}
                    <strong className="text-cyan-400">
                      {repairReport.weldedVertices}
                    </strong>
                  </span>
                  <span>
                    Manifold:{' '}
                    <strong
                      className={
                        repairReport.isManifold
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }
                    >
                      {repairReport.isManifold ? 'Yes' : 'No'}
                    </strong>
                  </span>
                </div>
              </div>
            </div>
            <button
              onClick={() => setShowToast(false)}
              className="text-slate-400 hover:text-white p-1 rounded-md transition-colors cursor-pointer shrink-0"
              title="Dismiss"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {configToast && (
        <div className="fixed top-20 right-4 sm:right-6 z-50 max-w-sm w-full bg-slate-900/95 border border-cyan-500/40 rounded-xl p-3.5 shadow-2xl backdrop-blur-md animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div
                className={`p-1.5 rounded-lg shrink-0 mt-0.5 border ${
                  configToast.isError
                    ? 'bg-rose-500/15 border-rose-500/30'
                    : 'bg-cyan-500/15 border-cyan-500/30'
                }`}
              >
                {configToast.isError ? (
                  <AlertCircle className="w-4 h-4 text-rose-400" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-cyan-400" />
                )}
              </div>
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <span>{configToast.isError ? 'Validation Notice' : 'Configuration Updated'}</span>
                </div>
                <p className="text-[11px] text-slate-300 mt-1 leading-snug">
                  {configToast.message}
                </p>
              </div>
            </div>
            <button
              onClick={() => setConfigToast(null)}
              className="text-slate-400 hover:text-white p-1 rounded-md transition-colors cursor-pointer shrink-0"
              title="Dismiss"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
