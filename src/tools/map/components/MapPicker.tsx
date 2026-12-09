import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { DimensionsConfig, MapLocation } from '../types/map';

type Center = { lat: number; lng: number };

function selection(center: Center, dimensions: DimensionsConfig): GeoJSON.Feature<GeoJSON.Polygon> {
  const radiusX = dimensions.coverageMeters / 2;
  const effectiveH = dimensions.mapShape === 'circle' || dimensions.mapShape === 'hexagon' ? dimensions.widthMm : dimensions.heightMm;
  const radiusY = radiusX * effectiveH / dimensions.widthMm;
  const count = dimensions.mapShape === 'circle' ? 64 : dimensions.mapShape === 'hexagon' ? 6 : 4;
  const ring: number[][] = [];
  for (let i = 0; i <= count; i++) {
    const theta = dimensions.mapShape === 'hexagon' ? (i * 2 * Math.PI / count + Math.PI / 6) : (i * 2 * Math.PI / count + Math.PI / 4);
    const x = dimensions.mapShape === 'circle' || dimensions.mapShape === 'hexagon' ? Math.cos(theta) * radiusX : Math.sign(Math.cos(theta)) * radiusX;
    const y = dimensions.mapShape === 'circle' || dimensions.mapShape === 'hexagon' ? Math.sin(theta) * radiusY : Math.sign(Math.sin(theta)) * radiusY;
    ring.push([center.lng + x / (111320 * Math.max(.05, Math.cos(center.lat * Math.PI / 180))), center.lat + y / 111320]);
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}

interface Props {
  location: MapLocation;
  dimensions: DimensionsConfig;
  onApply: (center: Center) => void;
  isLoading: boolean;
}

export function MapPicker({ location, dimensions, onApply, isLoading }: Props) {
  const mount = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const [center, setCenter] = useState<Center>({ lat: location.lat, lng: location.lng });
  const centerRef = useRef(center);
  const [mapError, setMapError] = useState(false);
  centerRef.current = center;

  useEffect(() => {
    setCenter({ lat: location.lat, lng: location.lng });
    mapRef.current?.easeTo({ center: [location.lng, location.lat], duration: 350 });
  }, [location.lat, location.lng]);

  useEffect(() => {
    if (!mount.current) return;
    let map: MapLibreMap;
    try {
      map = new maplibregl.Map({
        container: mount.current,
        style: {
          version: 8,
          sources: { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, attribution: '© OpenStreetMap contributors' } },
          layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
        },
        center: [centerRef.current.lng, centerRef.current.lat],
        zoom: 13,
        attributionControl: false,
      });
    } catch { setMapError(true); return; }
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new maplibregl.AttributionControl({ compact: false }), 'bottom-right');
    const marker = new maplibregl.Marker({ color: '#2F6F65', draggable: true })
      .setLngLat([centerRef.current.lng, centerRef.current.lat]).addTo(map);
    markerRef.current = marker;
    marker.on('drag', () => { const p = marker.getLngLat(); setCenter({ lat: p.lat, lng: p.lng }); });
    map.on('click', event => setCenter({ lat: event.lngLat.lat, lng: event.lngLat.lng }));
    map.on('error', event => { if (/webgl|context/i.test(String(event.error))) setMapError(true); });
    map.on('load', () => {
      map.addSource('selection', { type: 'geojson', data: selection(centerRef.current, dimensions) });
      map.addLayer({ id: 'selection-fill', type: 'fill', source: 'selection', paint: { 'fill-color': '#2F6F65', 'fill-opacity': .16 } });
      map.addLayer({ id: 'selection-outline', type: 'line', source: 'selection', paint: { 'line-color': '#255B52', 'line-width': 3 } });
      const bounds = new maplibregl.LngLatBounds();
      selection(centerRef.current, dimensions).geometry.coordinates[0].forEach(p => bounds.extend(p as [number, number]));
      map.fitBounds(bounds, { padding: 80, maxZoom: 16, duration: 0 });
    });
    const observer = new ResizeObserver(() => map.resize());
    observer.observe(mount.current);
    return () => { observer.disconnect(); marker.remove(); map.remove(); mapRef.current = null; markerRef.current = null; };
  }, []); // Keep the map/camera steady while changing the selection.

  useEffect(() => {
    const map = mapRef.current;
    markerRef.current?.setLngLat([center.lng, center.lat]);
    if (map?.isStyleLoaded()) (map.getSource('selection') as GeoJSONSource | undefined)?.setData(selection(center, dimensions));
  }, [center, dimensions]);

  return <div className="map-picker" aria-label="Choose map location">
    <div ref={mount} className="map-picker-canvas" />
    <div className="map-picker-card">
      <strong>Choose your area</strong>
      <span>Click the map or drag the pin. Pan and zoom to explore.</span>
      <span className="map-picker-coords">{center.lat.toFixed(5)}, {center.lng.toFixed(5)} · {(dimensions.coverageMeters / 1000).toFixed(2)} km wide</span>
      <button type="button" className="map-picker-apply" onClick={() => onApply(center)} disabled={isLoading}>Use this area</button>
    </div>
    {mapError && <div className="map-picker-error" role="alert">Map graphics are unavailable in this browser. You can still enter an address or coordinates in Settings.</div>}
  </div>;
}
