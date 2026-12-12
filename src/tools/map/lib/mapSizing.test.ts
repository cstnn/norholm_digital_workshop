// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import JSZip from 'jszip';
import { geographicalBounds, planAxisResize, planBedFit } from './mapSizing';
import { buildMapAssembly } from './geometryBuilder';
import { generate3mfBlob } from './export3mf';
import { DEFAULT_DIMENSIONS, DEFAULT_FRAME, DEFAULT_LAYERS, DEFAULT_LOCATION } from './configMigration';
import type { NormalizedMapData } from '../types/map';

const frame = { ...DEFAULT_FRAME, style: 'none' as const, enabled: false,
  nameplate: { ...DEFAULT_FRAME.nameplate, enabled: false }, restFoot: { ...DEFAULT_FRAME.restFoot, style: 'none' as const } };

describe.each(['rectangle', 'circle', 'hexagon'] as const)('%s geometry and serialized 3MF', mapShape => {
  it.each([false, true])('matches resized geographical and physical dimensions, scale lock=%s', async locked => {
    const initial = { ...DEFAULT_DIMENSIONS, mapShape, widthMm: 200, heightMm: 200, coverageMeters: 2000, aspectLocked: false, cropBufferMm: 0 };
    const size = planAxisResize(initial, 'height', 300, locked);
    const dims = { ...initial, ...size, coverageMeters: size.coverageMeters ?? initial.coverageMeters };
    const bounds = geographicalBounds(dims);
    const data: NormalizedMapData = { centerLat: DEFAULT_LOCATION.lat, centerLng: DEFAULT_LOCATION.lng, ...bounds, buildings: [], water: [], parks: [], roads: [], sourceLabel: 'fixture' };
    const assembly = buildMapAssembly(data, dims, DEFAULT_LAYERS, frame);
    try {
      const box = new THREE.Box3().setFromObject(assembly.groups.base);
      const extent = box.getSize(new THREE.Vector3());
      // Symmetric shapes use width for both physical bounds.
      expect(extent.z).toBeCloseTo(dims.heightMm, 2);
      expect(extent.x).toBeCloseTo(dims.widthMm, 2);
      const blob = await generate3mfBlob(assembly, DEFAULT_LOCATION, dims, DEFAULT_LAYERS, frame, false);
      const zip = await JSZip.loadAsync(await blob.arrayBuffer());
      const models = await Promise.all(Object.values(zip.files).filter(f => /3D\/Objects\/.*\.model$/.test(f.name)).map(f => f.async('string')));
      expect(models.length).toBeGreaterThan(0);
      const vertices = models.join('').matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g);
      const points = [...vertices].map(v => [Number(v[1]), Number(v[2])]);
      expect(points.length).toBeGreaterThan(0);
      const span = (axis: number) => Math.max(...points.map(p => p[axis])) - Math.min(...points.map(p => p[axis]));
      expect(span(0)).toBeCloseTo(extent.x, 2);
      expect(span(1)).toBeCloseTo(extent.z, 2);
      expect(await zip.file('3D/3dmodel.model')!.async('string')).toContain('unit="millimeter"');
    } finally { assembly.dispose(); }
  });
});

it('uses actual rounded width to preserve scale during bed fitting', () => {
  const dims = { ...DEFAULT_DIMENSIONS, widthMm: 333, heightMm: 500, coverageMeters: 2000 };
  const fit = planBedFit(dims, 245 / 500, true);
  expect(fit.widthMm).toBe(163);
  expect(fit.coverageMeters! / fit.widthMm).toBe(dims.coverageMeters / dims.widthMm);
});

import { fitMapToBed } from './bedFit';
it.each(['rectangle', 'circle', 'hexagon'] as const)('fits the actual %s footprint when a frame reactivates below 350 mm', mapShape => {
  const dims = { ...DEFAULT_DIMENSIONS, mapShape, widthMm: 500, heightMm: 500 };
  const data: NormalizedMapData = { centerLat: DEFAULT_LOCATION.lat, centerLng: DEFAULT_LOCATION.lng, ...geographicalBounds(dims), buildings: [], water: [], parks: [], roads: [], sourceLabel: 'fixture' };
  const fitFrame = { ...DEFAULT_FRAME, nameplate: { ...DEFAULT_FRAME.nameplate, enabled: false }, restFoot: { ...DEFAULT_FRAME.restFoot, style: 'none' as const } };
  const fit = fitMapToBed(dims, DEFAULT_LAYERS, fitFrame, data, 245, true)!;
  expect(fit).not.toBeNull();
  const assembly = buildMapAssembly(data, { ...dims, ...fit, coverageMeters: fit.coverageMeters! }, DEFAULT_LAYERS, fitFrame);
  try {
    expect(assembly.stats.outerWidthMm).toBeLessThanOrEqual(245);
    expect(assembly.stats.outerHeightMm).toBeLessThanOrEqual(245);
    expect(fit.coverageMeters! / fit.widthMm).toBe(dims.coverageMeters / dims.widthMm);
  } finally { assembly.dispose(); }
});

it('fits per tile and leaves an impossible minimum-size fit unapplied', () => {
  const dims = { ...DEFAULT_DIMENSIONS, widthMm: 500, heightMm: 500, tileSplitCols: 2 as const, tileSplitRows: 2 as const };
  const data: NormalizedMapData = { centerLat: DEFAULT_LOCATION.lat, centerLng: DEFAULT_LOCATION.lng, ...geographicalBounds(dims), buildings: [], water: [], parks: [], roads: [], sourceLabel: 'fixture' };
  const fit = fitMapToBed(dims, DEFAULT_LAYERS, frame, data, 245, false)!;
  expect(fit.widthMm).toBe(490);
  expect(fit.heightMm).toBe(490);
  expect(fit.coverageMeters).toBeUndefined();
  expect(fitMapToBed({ ...dims, tileSplitCols: 1, tileSplitRows: 1 }, DEFAULT_LAYERS, frame, data, 50, false)).toBeNull();
});
