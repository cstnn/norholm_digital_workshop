import { useState } from 'react';
import { Bookmark, Compass, FolderOpen, Redo2, RotateCcw, Undo2 } from 'lucide-react';
import type { CameraPreset, CellData, GridConfig } from '../types/grid';
import { SYSTEM_TITLES } from '../systems/defaultsRegistry';
import { computeTileSystemTelemetry } from '../systems/generatorRegistry';
import type { PrintabilityValidationResult } from '../engine/parameterValidator';

interface TopBarProps {
  config: GridConfig; cells: CellData[]; canUndo: boolean; canRedo: boolean;
  onUndo: () => void; onRedo: () => void; onToggleSeamless: () => void;
  onOpenProjectsModal: () => void; onQuickSaveProject: () => void; savedProjectsCount: number;
  printability?: PrintabilityValidationResult | null; isExportBlocked?: boolean;
  onSetCameraPreset: (preset: CameraPreset) => void; onConfigChange: (updates: Partial<GridConfig>) => void;
  onNavigateToLanding: () => void; onExportStl: () => void; onExport3MF: () => void;
  onExportZip: () => void; isExportingZip?: boolean; onExportConfig: () => void;
  onImportConfigFile: (file: File) => void; onReset: () => void;
}

/** Panel-specific commands occupy the settings column, not another application bar. */
export function TopBar({ config, cells, canUndo, canRedo, onUndo, onRedo,
  onToggleSeamless, onOpenProjectsModal, onQuickSaveProject, savedProjectsCount,
  printability, onSetCameraPreset, onConfigChange, onNavigateToLanding,
  onExportStl, onExportZip, isExportingZip, onReset }: TopBarProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const system = SYSTEM_TITLES[config.panelSystem ?? 'elevation'];
  const telemetry = computeTileSystemTelemetry(config, cells);
  return <section className="panel-workbench-controls" aria-label="Panel composition">
    <div className="panel-workbench-system"><div><span className="panel-workbench-eyebrow">SELECTED SYSTEM</span><strong>{system?.shortTitle ?? config.panelSystem}</strong></div><button type="button" onClick={onNavigateToLanding}>← Catalogue</button></div>
    <div className="panel-workbench-row" role="group" aria-label="Assembly mode">
      <button type="button" className={config.mode === 'standard' ? 'selected' : ''} onClick={() => onConfigChange({mode:'standard'})}>Standard</button>
      <button type="button" className={config.mode === 'modular' ? 'selected' : ''} onClick={() => onConfigChange({mode:'modular'})}>Modular</button>
      <button type="button" className={config.seamlessPanels ? 'selected' : ''} onClick={onToggleSeamless} aria-pressed={config.seamlessPanels}>Seamless</button>
    </div>
    <div className="panel-workbench-row panel-workbench-commands">
      <button type="button" onClick={onUndo} disabled={!canUndo} aria-label="Undo"><Undo2 size={15}/></button>
      <button type="button" onClick={onRedo} disabled={!canRedo} aria-label="Redo"><Redo2 size={15}/></button>
      <button type="button" onClick={onQuickSaveProject}><Bookmark size={15}/> Save</button>
      <button type="button" onClick={onOpenProjectsModal}><FolderOpen size={15}/> Projects{savedProjectsCount > 0 ? ` (${savedProjectsCount})` : ''}</button>
      <button type="button" onClick={() => setMoreOpen(v => !v)} aria-expanded={moreOpen}>More</button>
    </div>
    {moreOpen && <div className="panel-workbench-row panel-workbench-commands"><button type="button" onClick={onReset}><RotateCcw size={15}/> Reset</button><button type="button" onClick={() => onSetCameraPreset('iso')}><Compass size={15}/> Iso</button><button type="button" disabled={printability ? !printability.isPrintable : false} onClick={onExportStl}>STL</button><button type="button" disabled={isExportingZip} onClick={onExportZip}>ZIP</button></div>}
    <details className="panel-workbench-status"><summary>Plate {config.dimensions.width} × {config.dimensions.depth} mm · {telemetry.items[0]?.value} · Details</summary><div>{telemetry.items.map(item => `${item.label}: ${item.value}`).join(' · ')}</div></details>
  </section>;
}
