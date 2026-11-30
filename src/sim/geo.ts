import type { MapViewMode } from '../types/game';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EARTH_RADIUS_KM = 6371;

// Reference latitudes for cosine-corrected equirectangular projection
const ANZ_COS_REF_LAT = Math.cos(-30.5 * DEG_TO_RAD);
const APAC_COS_REF_LAT = Math.cos(-8.0 * DEG_TO_RAD);

// Geographic bounding box of Australia + New Zealand with comfortable cartographic margins
export const ANZ_BOUNDS = {
  minLon: 109.5,
  maxLon: 180.5,
  minLat: -48.5,
  maxLat: -8.6,
};

// Wider Asia-Pacific bounding box framing ANZ, Fiji, Southeast Asia, and Northeast Asia
export const APAC_BOUNDS = {
  minLon: 98.5,
  maxLon: 182.0,
  minLat: -48.5,
  maxLat: 41.5,
};

export interface MapTransform {
  width: number;
  height: number;
  scale: number; // pixels per projected degree
  offsetX: number;
  offsetY: number;
  minLon: number;
  maxLat: number;
  cosRefLat: number;
  viewMode: MapViewMode;
  zoom: number;
  panX: number;
  panY: number;
}

export function createMapTransform(
  width: number,
  height: number,
  zoom = 1,
  panX = 0,
  panY = 0,
  viewMode: MapViewMode = 'anz'
): MapTransform {
  const bounds = viewMode === 'apac' ? APAC_BOUNDS : ANZ_BOUNDS;
  const cosRefLat = viewMode === 'apac' ? APAC_COS_REF_LAT : ANZ_COS_REF_LAT;

  const padX = Math.max(24, width * (viewMode === 'apac' ? 0.035 : 0.045));
  const padTop = width <= 768 ? 96 : 76; // clear single-row desktop or two-row mobile header
  const padBottom = Math.max(44, height * 0.06);

  const availW = Math.max(200, width - padX * 2);
  const availH = Math.max(200, height - padTop - padBottom);

  const spanX = (bounds.maxLon - bounds.minLon) * cosRefLat;
  const spanY = bounds.maxLat - bounds.minLat;

  const baseScale = Math.min(availW / spanX, availH / spanY);
  const scale = baseScale * zoom;

  const mapW = spanX * baseScale;
  const mapH = spanY * baseScale;

  const baseOffsetX = padX + (availW - mapW) / 2;
  const baseOffsetY = padTop + (availH - mapH) / 2;

  const centerX = width / 2;
  const centerY = padTop + availH / 2;

  const offsetX = centerX + (baseOffsetX - centerX) * zoom + panX;
  const offsetY = centerY + (baseOffsetY - centerY) * zoom + panY;

  return {
    width,
    height,
    scale,
    offsetX,
    offsetY,
    minLon: bounds.minLon,
    maxLat: bounds.maxLat,
    cosRefLat,
    viewMode,
    zoom,
    panX,
    panY,
  };
}

export function project(lon: number, lat: number, t: MapTransform): [number, number] {
  const x = t.offsetX + (lon - t.minLon) * t.cosRefLat * t.scale;
  const y = t.offsetY + (t.maxLat - lat) * t.scale;
  return [x, y];
}

export function greatCircleDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * DEG_TO_RAD) *
      Math.cos(lat2 * DEG_TO_RAD) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c);
}

/**
 * Spherical linear interpolation along a great-circle arc.
 * Returns [lon, lat] at parameter frac in [0, 1].
 */
export function interpolateGreatCircle(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
  frac: number
): [number, number] {
  const phi1 = lat1 * DEG_TO_RAD;
  const lam1 = lon1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const lam2 = lon2 * DEG_TO_RAD;

  const x1 = Math.cos(phi1) * Math.cos(lam1);
  const y1 = Math.cos(phi1) * Math.sin(lam1);
  const z1 = Math.sin(phi1);

  const x2 = Math.cos(phi2) * Math.cos(lam2);
  const y2 = Math.cos(phi2) * Math.sin(lam2);
  const z2 = Math.sin(phi2);

  const dot = Math.max(-1, Math.min(1, x1 * x2 + y1 * y2 + z1 * z2));
  const omega = Math.acos(dot);

  if (omega < 1e-5) {
    return [lon1, lat1];
  }

  const sinOmega = Math.sin(omega);
  const w1 = Math.sin((1 - frac) * omega) / sinOmega;
  const w2 = Math.sin(frac * omega) / sinOmega;

  const x = w1 * x1 + w2 * x2;
  const y = w1 * y1 + w2 * y2;
  const z = w1 * z1 + w2 * z2;

  const lat = Math.atan2(z, Math.sqrt(x * x + y * y)) * RAD_TO_DEG;
  const lon = Math.atan2(y, x) * RAD_TO_DEG;
  return [lon, lat];
}

/**
 * Computes screen-space points along a great-circle arc with a subtle cartographic curve
 * (naturally curved in projected ANZ space, plus graceful arc separation).
 */
export function sampleGreatCircleScreen(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
  transform: MapTransform,
  segments = 36
): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i <= segments; i++) {
    const frac = i / segments;
    const [lon, lat] = interpolateGreatCircle(lat1, lon1, lat2, lon2, frac);
    pts.push(project(lon, lat, transform));
  }
  return pts;
}

/**
 * Computes an approximate screen-space polygon for a geodesic range ring around (lat, lon)
 * of radius `radiusKm` so range rings stay accurate across latitude.
 */
export function sampleRangeRingScreen(
  lat: number,
  lon: number,
  radiusKm: number,
  transform: MapTransform,
  segments = 72
): [number, number][] {
  const angularDist = radiusKm / EARTH_RADIUS_KM;
  const phi1 = lat * DEG_TO_RAD;
  const lam1 = lon * DEG_TO_RAD;
  const pts: [number, number][] = [];

  for (let i = 0; i <= segments; i++) {
    const bearing = (i / segments) * Math.PI * 2;
    const sinPhi2 =
      Math.sin(phi1) * Math.cos(angularDist) +
      Math.cos(phi1) * Math.sin(angularDist) * Math.cos(bearing);
    const phi2 = Math.asin(Math.max(-1, Math.min(1, sinPhi2)));
    const lam2 =
      lam1 +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angularDist) * Math.cos(phi1),
        Math.cos(angularDist) - Math.sin(phi1) * Math.sin(phi2)
      );
    pts.push(project(lam2 * RAD_TO_DEG, phi2 * RAD_TO_DEG, transform));
  }

  return pts;
}

/**
 * Shortest distance from point (px, py) to a polyline in screen coordinates.
 */
export function distanceToPolyline(
  px: number,
  py: number,
  pts: [number, number][]
): number {
  let minDistSq = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0) {
      t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    }
    const cx = x1 + t * dx;
    const cy = y1 + t * dy;
    const dSq = (px - cx) * (px - cx) + (py - cy) * (py - cy);
    if (dSq < minDistSq) minDistSq = dSq;
  }
  return Math.sqrt(minDistSq);
}
