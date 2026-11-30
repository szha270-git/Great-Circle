import { NORTHERN_AIRSPACE_POLYGON } from '../data/coastlines';
import type { MapViewMode } from '../types/game';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EARTH_RADIUS_KM = 6371;

// Reference latitudes for cosine-corrected equirectangular projection
const ANZ_COS_REF_LAT = Math.cos(-30.5 * DEG_TO_RAD);
const APAC_COS_REF_LAT = Math.cos(-8.0 * DEG_TO_RAD);
const GLOBAL_COS_REF_LAT = Math.cos(14.0 * DEG_TO_RAD);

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

// Pacific/ANZ-centered Global atlas framing Europe (left), Middle East, Asia-Pacific & ANZ (center), and North America (right)
// Longitudes < -25° unwrap by +360° so trans-Pacific & Kangaroo Route arcs stay unbroken!
export const GLOBAL_BOUNDS = {
  minLon: -25.0,
  maxLon: 305.0,
  minLat: -52.0,
  maxLat: 75.0,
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
  const bounds =
    viewMode === 'global'
      ? GLOBAL_BOUNDS
      : viewMode === 'apac'
      ? APAC_BOUNDS
      : ANZ_BOUNDS;
  const cosRefLat =
    viewMode === 'global'
      ? GLOBAL_COS_REF_LAT
      : viewMode === 'apac'
      ? APAC_COS_REF_LAT
      : ANZ_COS_REF_LAT;

  const isPhoneLandscape = height <= 500 && width > height;
  const padX = isPhoneLandscape
    ? Math.max(26, width * (viewMode === 'global' ? 0.03 : 0.045))
    : Math.max(
        14,
        width * (viewMode === 'global' ? 0.02 : viewMode === 'apac' ? 0.035 : 0.045)
      );
  const padTop = isPhoneLandscape ? 54 : width <= 768 ? 96 : 76; // clear single-row landscape/desktop or two-row portrait header
  const padBottom = isPhoneLandscape ? 58 : Math.max(44, height * 0.06);

  const availW = Math.max(200, width - padX * 2);
  const availH = Math.max(160, height - padTop - padBottom);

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

export function unwrapLonForView(lon: number, viewMode: MapViewMode): number {
  if (viewMode === 'global' && lon < GLOBAL_BOUNDS.minLon) {
    return lon + 360;
  }
  return lon;
}

export function project(lon: number, lat: number, t: MapTransform): [number, number] {
  const adjLon = unwrapLonForView(lon, t.viewMode);
  const x = t.offsetX + (adjLon - t.minLon) * t.cosRefLat * t.scale;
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

function pointInPolygon(lon: number, lat: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersects =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Checks whether the direct great-circle track between two airports passes through
 * the Northern Airspace Restriction polygon over Russia.
 */
export function doesRouteCrossNorthernAirspace(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): boolean {
  const samples = 28;
  for (let i = 1; i < samples; i++) {
    const [lon, lat] = interpolateGreatCircle(lat1, lon1, lat2, lon2, i / samples);
    if (lat >= 43 && lon >= 28 && lon <= 173 && pointInPolygon(lon, lat, NORTHERN_AIRSPACE_POLYGON)) {
      return true;
    }
  }
  return false;
}

/**
 * Returns ordered [lon, lat] waypoints for a route that detours south of restricted
 * northern airspace via the Black Sea / Caspian / Central Asia corridor.
 */
export function getNorthernDetourWaypoints(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): [number, number][] {
  // Orient from west-to-east across Eurasia, then reverse back if original direction was east-to-west
  const wLon1 = unwrapLonForView(lon1, 'global');
  const wLon2 = unwrapLonForView(lon2, 'global');
  const reversed = wLon1 > wLon2;

  const start: [number, number] = reversed ? [lon2, lat2] : [lon1, lat1];
  const end: [number, number] = reversed ? [lon1, lat1] : [lon2, lat2];
  const endUnwrapped = unwrapLonForView(end[0], 'global');

  let mids: [number, number][];
  if (endUnwrapped > 195) {
    // Trans-polar Asia <-> North America crossing: route eastward across the North Pacific
    mids = [
      [148.0, 26.0],
      [-162.0, 36.0],
      [-122.0, 38.0],
    ];
  } else {
    // Classic Europe <-> East Asia southern detour via Black Sea / Caspian / Central Asia
    mids = [
      [34.0, 41.2],
      [58.0, 39.2],
      [85.0, 38.8],
    ];
  }

  const ordered: [number, number][] = [start, ...mids, end];
  return reversed ? ordered.reverse() : ordered;
}

/**
 * Computes detoured distance & percentage uplift (~14-18%) for corridors avoiding Northern Airspace.
 */
export function getNorthernDetourMetrics(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): {
  crossesNorthernAirspace: boolean;
  directDistanceKm: number;
  detourDistanceKm: number;
  detourPct: number;
} {
  const directDistanceKm = greatCircleDistanceKm(lat1, lon1, lat2, lon2);
  const crosses = doesRouteCrossNorthernAirspace(lat1, lon1, lat2, lon2);
  if (!crosses) {
    return {
      crossesNorthernAirspace: false,
      directDistanceKm,
      detourDistanceKm: directDistanceKm,
      detourPct: 0,
    };
  }

  const waypoints = getNorthernDetourWaypoints(lat1, lon1, lat2, lon2);
  let polyDist = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    polyDist += greatCircleDistanceKm(
      waypoints[i][1],
      waypoints[i][0],
      waypoints[i + 1][1],
      waypoints[i + 1][0]
    );
  }
  const rawPct = Math.round(((polyDist - directDistanceKm) / Math.max(1, directDistanceKm)) * 100);
  // Keep realistic real-world +14% to +18% detour penalty
  const detourPct = Math.max(14, Math.min(18, rawPct));
  const detourDistanceKm = Math.round(directDistanceKm * (1 + detourPct / 100));

  return {
    crossesNorthernAirspace: true,
    directDistanceKm,
    detourDistanceKm,
    detourPct,
  };
}

/**
 * Computes screen-space points along a great-circle arc.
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
 * Samples a route path (direct great-circle OR multi-waypoint southern detour around Northern Airspace)
 * as screen coordinates for MapCanvas rendering & hit-testing.
 */
export function sampleRoutePathScreen(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
  transform: MapTransform,
  useNorthernDetour: boolean,
  segments = 40
): [number, number][] {
  if (!useNorthernDetour) {
    return sampleGreatCircleScreen(lat1, lon1, lat2, lon2, transform, segments);
  }

  const waypoints = getNorthernDetourWaypoints(lat1, lon1, lat2, lon2);
  const segCount = waypoints.length - 1;
  const perLeg = Math.max(6, Math.round(segments / segCount));
  const pts: [number, number][] = [];

  for (let leg = 0; leg < segCount; leg++) {
    const [aLon, aLat] = waypoints[leg];
    const [bLon, bLat] = waypoints[leg + 1];
    const startIdx = leg === 0 ? 0 : 1;
    for (let i = startIdx; i <= perLeg; i++) {
      const [lon, lat] = interpolateGreatCircle(aLat, aLon, bLat, bLon, i / perLeg);
      pts.push(project(lon, lat, transform));
    }
  }
  return pts;
}

/**
 * Interpolates [lon, lat] at `frac` in [0, 1] along either a direct great circle
 * or a distance-weighted Northern Airspace detour polyline so aircraft follow the visible arc.
 */
export function interpolateRoutePath(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
  useNorthernDetour: boolean,
  frac: number
): [number, number] {
  const clamped = Math.max(0, Math.min(1, frac));
  if (!useNorthernDetour) {
    return interpolateGreatCircle(lat1, lon1, lat2, lon2, clamped);
  }

  const waypoints = getNorthernDetourWaypoints(lat1, lon1, lat2, lon2);
  const legLengths: number[] = [];
  let total = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const d = greatCircleDistanceKm(
      waypoints[i][1],
      waypoints[i][0],
      waypoints[i + 1][1],
      waypoints[i + 1][0]
    );
    legLengths.push(d);
    total += d;
  }

  let targetDist = clamped * total;
  for (let i = 0; i < legLengths.length; i++) {
    const len = legLengths[i];
    if (targetDist <= len || i === legLengths.length - 1) {
      const legFrac = len > 0 ? Math.max(0, Math.min(1, targetDist / len)) : 0;
      return interpolateGreatCircle(
        waypoints[i][1],
        waypoints[i][0],
        waypoints[i + 1][1],
        waypoints[i + 1][0],
        legFrac
      );
    }
    targetDist -= len;
  }

  return [lon2, lat2];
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
