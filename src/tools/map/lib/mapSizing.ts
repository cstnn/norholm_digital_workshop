import type { DimensionsConfig } from '../types/map';

export function geographicalBounds(dims: DimensionsConfig) {
  const height = dims.mapShape === 'circle' || dims.mapShape === 'hexagon'
    ? dims.widthMm : dims.heightMm;
  return { halfWidthMeters: dims.coverageMeters / 2,
    halfHeightMeters: dims.coverageMeters * 0.5 * (height / Math.max(dims.widthMm, 1)) };
}

// Full precision: rounding meters or coordinates can reuse geometry for a
// different selected area. Physical size alone is deliberately absent.
export function extentKey(center: { lat: number; lng: number }, bounds: ReturnType<typeof geographicalBounds>) {
  return JSON.stringify([center.lat, center.lng, bounds.halfWidthMeters, bounds.halfHeightMeters]);
}

export function planAxisResize(dims: DimensionsConfig, axis: 'width' | 'height', value: number, lockScale: boolean) {
  const symmetric = dims.mapShape === 'circle' || dims.mapShape === 'hexagon';
  let widthMm = axis === 'width' ? value : dims.widthMm;
  let heightMm = axis === 'height' ? value : dims.heightMm;
  if (symmetric) widthMm = heightMm = value;
  else if (dims.aspectLocked) {
    if (axis === 'width') heightMm = Math.max(100, Math.min(1000, Math.round(value * dims.heightMm / dims.widthMm)));
    else widthMm = Math.max(100, Math.min(1000, Math.round(value * dims.widthMm / dims.heightMm)));
  }
  return { widthMm, heightMm,
    coverageMeters: lockScale ? dims.coverageMeters * widthMm / dims.widthMm : undefined };
}

export function planBedFit(dims: DimensionsConfig, factor: number, lockScale: boolean) {
  const widthMm = Math.max(100, Math.floor(dims.widthMm * factor));
  const heightMm = dims.mapShape === 'circle' || dims.mapShape === 'hexagon'
    ? widthMm : Math.max(100, Math.floor(dims.heightMm * factor));
  return { widthMm, heightMm,
    coverageMeters: lockScale ? dims.coverageMeters * widthMm / dims.widthMm : undefined };
}
