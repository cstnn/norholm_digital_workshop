import { buildMapAssembly } from './geometryBuilder';
import { planBedFit } from './mapSizing';
import type { DimensionsConfig, FrameConfig, LayerStyleConfig, NormalizedMapData } from '../types/map';

// Measure candidate footprints with the same geometry code used by export.
// This includes fixed frame margins and frames reactivated below 350 mm.
// Feature meshes are unnecessary for measuring the panel/frame footprint.
export function fitMapToBed(dims: DimensionsConfig, layers: LayerStyleConfig, frame: FrameConfig,
  data: NormalizedMapData, safeBedMm: number, lockScale: boolean) {
  const footprintData = { ...data, buildings: [], water: [], parks: [], roads: [], elevationGrid: undefined };
  let factor = 1;
  for (let attempt = 0; attempt < 24; attempt++) {
    const size = planBedFit(dims, factor, lockScale);
    const candidate = { ...dims, ...size, terrainMode: 'flat' as const,
      coverageMeters: size.coverageMeters ?? dims.coverageMeters };
    const assembly = buildMapAssembly(footprintData, candidate, layers, frame);
    const { outerWidthMm, outerHeightMm } = assembly.stats;
    assembly.dispose();
    const largestTile = Math.max(outerWidthMm / dims.tileSplitCols, outerHeightMm / dims.tileSplitRows);
    if (largestTile <= safeBedMm) return size;
    // The minimum supported dimensions may make a fit impossible.
    if (size.widthMm === 100 && size.heightMm === 100) return null;
    factor *= Math.min(0.99, safeBedMm / largestTile);
  }
  return null;
}
