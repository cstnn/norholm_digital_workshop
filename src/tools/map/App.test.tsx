import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import type { RightSidebar } from './components/RightSidebar';
import type { Viewport3D } from './components/Viewport3D';
import { DEFAULT_DIMENSIONS } from './lib/configMigration';
import { planAxisResize } from './lib/mapSizing';
import type { NormalizedMapData } from './types/map';

const state = vi.hoisted(() => ({ sidebar: null as unknown, viewport: null as unknown, top: null as unknown, fetch: vi.fn(), export3mf: vi.fn() }));
vi.mock('./components/RightSidebar', () => ({ RightSidebar: (props: unknown) => { state.sidebar = props; return null; } }));
vi.mock('./components/TopBar', () => ({ TopBar: (props: unknown) => { state.top = props; return null; } }));
vi.mock('./components/Viewport3D', async () => {
  const React = await import('react');
  return { Viewport3D: React.forwardRef((props: unknown, ref) => {
    state.viewport = props;
    React.useImperativeHandle(ref, () => ({ getAssembly: () => ({}) }));
    return null;
  }) };
});
vi.mock('./lib/exporters', () => ({ export3mf: state.export3mf, exportCombinedStl: vi.fn(), exportConfigurationJson: vi.fn(), exportMultiPartStlZip: vi.fn(), exportObj: vi.fn(), exportPngSnapshot: vi.fn() }));
vi.mock('./lib/geo', async importOriginal => ({ ...await importOriginal<typeof import('./lib/geo')>(), fetchOsmMapData: state.fetch }));
import App from './App';

const sidebar = () => state.sidebar as ComponentProps<typeof RightSidebar>;
const viewport = () => state.viewport as ComponentProps<typeof Viewport3D>;
const top = () => sidebar().locationControls as React.ReactElement<{ onFetchLiveChicago: () => void; onImportConfig: (json: string) => void; onSearchLocation: (query: string) => Promise<void>; onStopBuilding: () => void }>;
function data(lat: number, lng: number, halfWidthMeters: number, halfHeightMeters: number): NormalizedMapData {
  return { centerLat: lat, centerLng: lng, halfWidthMeters, halfHeightMeters, buildings: [], water: [], parks: [], roads: [], sourceLabel: 'test live' };
}
async function live() { await act(async () => top().props.onFetchLiveChicago()); state.fetch.mockClear(); }
async function resize(axis: 'width' | 'height', value: number, locked: boolean) {
  const next = planAxisResize(sidebar().dimensions, axis, value, locked);
  await act(async () => sidebar().onSetPrintSize(next.widthMm, next.heightMm, next.coverageMeters));
}

beforeEach(() => {
  window.localStorage.clear();
  state.fetch.mockReset().mockImplementation(async (lat, lng, w, h) => data(lat, lng, w, h));
  state.export3mf.mockClear();
});
afterEach(cleanup);

describe.each(['rectangle', 'circle', 'hexagon'] as const)('%s resize synchronization', shape => {
  it.each([false, true])('sample and live, scale locked=%s', async locked => {
    render(<App />);
    await act(async () => sidebar().onChangeDimensions({ mapShape: shape, widthMm: 200, heightMm: 200, aspectLocked: false }));
    const coverage = sidebar().dimensions.coverageMeters;
    await resize('height', 300, locked);
    const expectedW = shape === 'rectangle' ? 200 : 300;
    const expectedSpan = locked ? coverage * expectedW / 200 : coverage;
    expect(viewport().mapData.halfWidthMeters).toBe(expectedSpan / 2);
    expect(viewport().mapData.halfHeightMeters).toBe(shape === 'rectangle' ? coverage * .75 : expectedSpan / 2);
    expect(state.fetch).not.toHaveBeenCalled();
    await live();
    await resize('height', 250, locked);
    const changed = shape === 'rectangle' || locked;
    expect(state.fetch).toHaveBeenCalledTimes(changed ? 1 : 0);
    expect(viewport().mapData.halfWidthMeters * 2).toBe(sidebar().dimensions.coverageMeters);
    expect(viewport().mapData.halfHeightMeters / viewport().mapData.halfWidthMeters).toBeCloseTo(shape === 'rectangle' ? 1.25 : 1);
    state.fetch.mockClear();
    await act(async () => sidebar().onChangeDimensions({ baseThicknessMm: 5 }));
    expect(state.fetch).not.toHaveBeenCalled();
  });

  it.each([[false, false], [true, false], [false, true], [true, true]])('Fit to bed uses actual width scale, locked=%s live=%s', async (locked, useLive) => {
    render(<App />);
    await act(async () => sidebar().onChangeDimensions({ mapShape: shape, widthMm: 500, heightMm: 400 }));
    if (useLive) await live();
    const prev = sidebar().dimensions;
    await act(async () => sidebar().onChangeFrame({ style: 'none' }));
    await act(async () => sidebar().onFitToBed(245, locked));
    expect(sidebar().dimensions.widthMm).toBe(245);
    expect(sidebar().dimensions.heightMm).toBe(shape === 'rectangle' ? 196 : 245);
    expect(state.fetch).toHaveBeenCalledTimes(locked && useLive ? 1 : 0);
    expect(viewport().mapData.halfWidthMeters * 2).toBe(locked ? prev.coverageMeters * 245 / 500 : prev.coverageMeters);
  });
});

it('refreshes small aspect changes, caches exact extents and clears loading on cache hits', async () => {
  render(<App />);
  await act(async () => sidebar().onChangeDimensions({ mapShape: 'rectangle', widthMm: 200, heightMm: 200, aspectLocked: false }));
  await live();
  await resize('height', 201, false);
  expect(state.fetch).toHaveBeenCalledTimes(1);
  await resize('height', 200, false);
  expect(state.fetch).toHaveBeenCalledTimes(1);
  expect(sidebar().isLoading).toBe(false);
  expect(viewport().mapData.halfHeightMeters).toBe(viewport().mapData.halfWidthMeters);
});

it('preserves aspect lock in both axes; physical-only changes do not fetch', async () => {
  render(<App />);
  await act(async () => sidebar().onChangeDimensions({ mapShape: 'rectangle', widthMm: 200, heightMm: 300, aspectLocked: true }));
  await live();
  await resize('height', 600, false);
  expect(sidebar().dimensions.widthMm).toBe(400);
  expect(state.fetch).not.toHaveBeenCalled();
  await resize('width', 200, true);
  expect(sidebar().dimensions.heightMm).toBe(300);
  expect(state.fetch).toHaveBeenCalledTimes(1);
});

it('coalesces coverage+aspect changes and rejects stale responses after a pending selection is resized', async () => {
  render(<App />);
  await act(async () => sidebar().onChangeDimensions({ ...DEFAULT_DIMENSIONS, mapShape: 'rectangle', widthMm: 200, heightMm: 200 }));
  const pending: Array<{ resolve: (value: NormalizedMapData) => void; args: number[] }> = [];
  state.fetch.mockImplementation((...args: number[]) => new Promise<NormalizedMapData>(resolve => pending.push({ resolve, args })));
  act(() => { void top().props.onSearchLocation('48, 12'); });
  expect(state.fetch).toHaveBeenCalledTimes(1);
  await act(async () => sidebar().onSetPrintSize(200, 300, 2400));
  expect(state.fetch).toHaveBeenCalledTimes(2);
  expect(pending[1].args.slice(0, 4)).toEqual([48, 12, 1200, 1800]);
  await act(async () => sidebar().onExport3mf());
  expect(state.export3mf).not.toHaveBeenCalled();
  await act(async () => pending[1].resolve(data(48, 12, 1200, 1800)));
  await act(async () => pending[0].resolve(data(48, 12, 1000, 1000)));
  expect(viewport().mapData.halfHeightMeters).toBe(1800);
  expect(sidebar().isLoading).toBe(false);
  await act(async () => sidebar().onExport3mf());
  expect(state.export3mf).toHaveBeenCalledOnce();
  expect(state.export3mf.mock.calls[0][2]).toMatchObject({ widthMm: 200, heightMm: 300, coverageMeters: 2400 });
});

it('imports live coverage and aspect with one request', async () => {
  render(<App />);
  await act(async () => top().props.onImportConfig(JSON.stringify({ dimensions: { ...DEFAULT_DIMENSIONS, mapShape: 'rectangle', widthMm: 200, heightMm: 300, coverageMeters: 2400 }, location: { lat: 48, lng: 12, source: 'coords', displayName: 'Test', queryText: '48,12' } })));
  expect(state.fetch).toHaveBeenCalledTimes(1);
  expect(viewport().mapData.halfHeightMeters).toBe(1800);
});


it('refreshes shape switches and coverage exactly once in sample and live modes', async () => {
  render(<App />);
  await act(async () => sidebar().onChangeDimensions({ mapShape: 'rectangle', widthMm: 200, heightMm: 300 }));
  expect(viewport().mapData.halfHeightMeters / viewport().mapData.halfWidthMeters).toBe(1.5);
  await act(async () => sidebar().onApplyCoverageSpan(2600));
  expect(viewport().mapData.halfHeightMeters).toBe(1950);
  expect(state.fetch).not.toHaveBeenCalled();
  await live();
  await act(async () => sidebar().onChangeDimensions({ mapShape: 'circle' }));
  expect(state.fetch).toHaveBeenCalledOnce();
  expect(viewport().mapData.halfHeightMeters).toBe(1300);
  state.fetch.mockClear();
  await act(async () => sidebar().onChangeDimensions({ mapShape: 'hexagon' }));
  expect(state.fetch).not.toHaveBeenCalled();
  await act(async () => sidebar().onApplyCoverageSpan(2800));
  expect(state.fetch).toHaveBeenCalledOnce();
  expect(viewport().mapData.halfHeightMeters).toBe(1400);
});

it('wires the actual planner controls to shared resizing and bed fitting', async () => {
  render(<App />);
  await act(async () => sidebar().onChangeDimensions({ mapShape: 'rectangle', widthMm: 200, heightMm: 200, aspectLocked: true }));
  const { RightSidebar: ActualSidebar } = await vi.importActual<typeof import('./components/RightSidebar')>('./components/RightSidebar');
  const onSetPrintSize = vi.fn();
  const onFitToBed = vi.fn();
  const ui = render(<ActualSidebar {...sidebar()} locationControls={null} onSetPrintSize={onSetPrintSize} onFitToBed={onFitToBed} />);
  fireEvent.click(ui.getByLabelText('Keep scale when resizing'));
  fireEvent.change(ui.getByLabelText('Map height (mm)'), { target: { value: '300' } });
  expect(onSetPrintSize).toHaveBeenLastCalledWith(300, 300, sidebar().dimensions.coverageMeters * 1.5);
  ui.rerender(<ActualSidebar {...sidebar()} locationControls={null} dimensions={{ ...sidebar().dimensions, mapShape: 'circle', widthMm: 500, heightMm: 500 }} stats={null} onSetPrintSize={onSetPrintSize} onFitToBed={onFitToBed} />);
  fireEvent.click(ui.getByText('Fit to P2S bed'));
  expect(onFitToBed).toHaveBeenLastCalledWith(245, true);
});
