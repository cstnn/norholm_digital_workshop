import type { FrameConfig, LayerStyleConfig } from '../types/map';

export const PRINT_PALETTES = [
  { id: 'norholm', name: 'NORHOLM', description: 'Stone, sage, and water', colors: ['#C7C3B9', '#738D7A', '#33413B', '#6C9DA7'] },
  { id: 'terracotta', name: 'Terracotta', description: 'Warm architectural relief', colors: ['#DED4C2', '#B87961', '#493F38', '#8AA4A4'] },
  { id: 'graphite', name: 'Graphite', description: 'Quiet monochrome', colors: ['#DEDCD4', '#A8ACA6', '#373D3A', '#7F9692'] },
] as const;

export function planPrintPalette(palette: typeof PRINT_PALETTES[number], budget: number, layers: LayerStyleConfig, frame: FrameConfig) {
  const [stone, landmark, dark, water] = palette.colors;
  // Four physical materials at most: parks share the base, roads and frame share the dark ink.
  // With fewer slots water merges into stone, then buildings merge into ink.
  const nextLayers: LayerStyleConfig = {
    ...layers,
    baseColor: stone,
    buildingColor: budget >= 3 ? landmark : budget >= 2 ? dark : stone,
    parksColor: stone,
    parksColored: true,
    roadColor: budget >= 2 ? dark : stone,
    roadsColored: true,
    waterColor: budget >= 4 ? water : stone,
    waterColored: true,
    contourColor: budget >= 2 ? dark : stone,
    elevationBandsEnabled: false,
  };
  const frameColor = budget >= 2 ? dark : stone;
  const nextFrame: FrameConfig = {
    ...frame,
    frameColorHex: frameColor,
    backPlateColorHex: frameColor,
    restFoot: { ...frame.restFoot, colorHex: frameColor },
    nameplate: { ...frame.nameplate, textColor: budget >= 2 ? stone : frameColor },
  };
  return { layers: nextLayers, frame: nextFrame };
}
