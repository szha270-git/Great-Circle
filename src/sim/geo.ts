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

// Pacific/ANZ-centered Global atlas framing Europe & Africa (left), Middle East, Asia-Pacific & ANZ (center), and the Americas (right)
// Longitudes < -25° unwrap by +360° so trans-Pacific, Kangaroo Route, and South Pacific arcs stay unbroken!
export const GLOBAL_BOUNDS = {
  minLon: -25.0,
  maxLon: 332.0,
  minLat: -62.5,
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
  const safeW = Number.isFinite(width) && width > 0 ? width : 390;
  const safeH = Number.isFinite(height) && height > 0 ? height : 844;
  const safeZoom =
    Number.isFinite(zoom) && zoom > 0 ? Math.max(0.5, Math.min(4, zoom)) : 1;
  const safePanX = Number.isFinite(panX) ? panX : 0;
  const safePanY = Number.isFinite(panY) ? panY : 0;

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

  const isPhoneLandscape = safeH <= 500 && safeW > safeH;
  const padX = isPhoneLandscape
    ? Math.max(26, safeW * (viewMode === 'global' ? 0.03 : 0.045))
    : Math.max(
        14,
        safeW * (viewMode === 'global' ? 0.02 : viewMode === 'apac' ? 0.035 : 0.045)
      );
  const padTop = isPhoneLandscape ? 54 : safeW <= 768 ? 96 : 76; // clear single-row landscape/desktop or two-row portrait header
  const padBottom = isPhoneLandscape ? 58 : Math.max(44, safeH * 0.06);

  const availW = Math.max(200, safeW - padX * 2);
  const availH = Math.max(160, safeH - padTop - padBottom);

  const spanX = Math.max(1, (bounds.maxLon - bounds.minLon) * cosRefLat);
  const spanY = Math.max(1, bounds.maxLat - bounds.minLat);

  const baseScale = Math.min(availW / spanX, availH / spanY);
  const scale = baseScale * safeZoom;

  const mapW = spanX * baseScale;
  const mapH = spanY * baseScale;

  const baseOffsetX = padX + (availW - mapW) / 2;
  const baseOffsetY = padTop + (availH - mapH) / 2;

  const centerX = safeW / 2;
  const centerY = padTop + availH / 2;

  const offsetX = centerX + (baseOffsetX - centerX) * safeZoom + safePanX;
  const offsetY = centerY + (baseOffsetY - centerY) * safeZoom + safePanY;

  return {
    width: safeW,
    height: safeH,
    scale,
    offsetX,
    offsetY,
    minLon: bounds.minLon,
    maxLat: bounds.maxLat,
    cosRefLat,
    viewMode,
    zoom: safeZoom,
    panX: safePanX,
    panY: safePanY,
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
 * Returns true if two consecutive projected points jump across the -25°W wrap seam in flat GLOBAL view.
 */
export function isWrappedScreenJump(
  ax: number,
  bx: number,
  transform: MapTransform
): boolean {
  if (transform.viewMode !== 'global') return false;
  const thresholdPx = 140 * transform.cosRefLat * transform.scale;
  return Math.abs(bx - ax) > thresholdPx;
}

/**
 * Traces a screen-space polyline into a Canvas2D path, lifting the pen across any
 * Atlantic wrap seam so transatlantic great-circle routes never draw horizontal streaks.
 */
export function traceProjectedPolyline(
  ctx: CanvasRenderingContext2D,
  pts: [number, number][],
  transform: MapTransform
): void {
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    if (i === 0 || isWrappedScreenJump(pts[i - 1][0], x, transform)) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
  }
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
  pts: [number, number][],
  maxDx?: number
): number {
  let minDistSq = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const dx = x2 - x1;
    if (maxDx !== undefined && Math.abs(dx) > maxDx) continue;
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

// ============================================================================
// Matte-Paper 3D Orthographic Globe Projection & Live Solar Terminator Helpers
// ============================================================================

export interface GlobeTransform {
  width: number;
  height: number;
  cx: number;
  cy: number;
  radius: number;
  centerLon: number;
  centerLat: number;
  zoom: number;
}

export interface GlobePoint {
  x: number;
  y: number;
  nx: number;
  ny: number;
  cosC: number;
  visible: boolean;
}

export function normalizeLon(lon: number): number {
  if (!Number.isFinite(lon)) return 0;
  let l = ((lon + 180) % 360 + 360) % 360 - 180;
  if (l === -180) l = 180;
  return l;
}

export function clampGlobeLat(lat: number): number {
  if (!Number.isFinite(lat)) return 0;
  return Math.max(-68, Math.min(68, lat));
}

export function createGlobeTransform(
  width: number,
  height: number,
  centerLon = 144,
  centerLat = -22,
  zoom = 1
): GlobeTransform {
  const safeW = Number.isFinite(width) && width > 0 ? width : 390;
  const safeH = Number.isFinite(height) && height > 0 ? height : 844;
  const safeZoom =
    Number.isFinite(zoom) && zoom > 0 ? Math.max(0.75, Math.min(2.6, zoom)) : 1;

  const isPhoneLandscape = safeH <= 500 && safeW > safeH;
  const padTop = isPhoneLandscape ? 54 : safeW <= 768 ? 96 : 70;
  const padBottom = isPhoneLandscape ? 56 : safeW <= 768 ? 86 : 68;
  const padX = isPhoneLandscape ? 26 : 18;

  const availW = Math.max(160, safeW - padX * 2);
  const availH = Math.max(160, safeH - padTop - padBottom);
  const baseRadius = Math.min(availW, availH) * 0.455;
  const radius = baseRadius * safeZoom;

  return {
    width: safeW,
    height: safeH,
    cx: safeW / 2,
    cy: padTop + availH / 2,
    radius,
    centerLon: normalizeLon(centerLon),
    centerLat: clampGlobeLat(centerLat),
    zoom: safeZoom,
  };
}

/**
 * Orthographic projection of (lon, lat) onto a 3D unit sphere rotated to (centerLon, centerLat).
 * `altitudeScale > 1` elevates points smoothly above the sphere surface for arched long-haul routes.
 */
export function projectGlobe(
  lon: number,
  lat: number,
  g: GlobeTransform,
  altitudeScale = 1
): GlobePoint {
  const phi = lat * DEG_TO_RAD;
  const phi0 = g.centerLat * DEG_TO_RAD;
  const dLon = (lon - g.centerLon) * DEG_TO_RAD;

  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const sinPhi0 = Math.sin(phi0);
  const cosPhi0 = Math.cos(phi0);
  const cosDLon = Math.cos(dLon);
  const sinDLon = Math.sin(dLon);

  const cosC = sinPhi0 * sinPhi + cosPhi0 * cosPhi * cosDLon;
  const nx = cosPhi * sinDLon;
  const ny = -(cosPhi0 * sinPhi - sinPhi0 * cosPhi * cosDLon);

  return {
    x: g.cx + nx * g.radius * altitudeScale,
    y: g.cy + ny * g.radius * altitudeScale,
    nx,
    ny,
    cosC,
    visible: cosC >= 0,
  };
}

/**
 * Clips a closed GeoPolygon ([lon, lat][]) against the orthographic front hemisphere (z >= 0),
 * smoothly tracing along the curved horizon limb when polygons wrap around the back of the globe.
 */
export function sampleGlobePolygonClipped(
  poly: [number, number][],
  g: GlobeTransform
): [number, number][] {
  if (poly.length < 3) return [];

  // Densify long coastline edges so horizon intersections hug the curved sphere smoothly
  const dense: { nx: number; ny: number; z: number }[] = [];
  for (let i = 0; i < poly.length; i++) {
    const [lonA, latA] = poly[i];
    const [lonB, latB] = poly[(i + 1) % poly.length];
    const dLon = Math.abs(lonB - lonA);
    const dLat = Math.abs(latB - latA);
    const steps = Math.max(1, Math.min(10, Math.ceil(Math.max(dLon, dLat) / 5)));
    for (let s = 0; s < steps; s++) {
      const f = s / steps;
      const p = projectGlobe(lonA + (lonB - lonA) * f, latA + (latB - latA) * f, g, 1);
      dense.push({ nx: p.nx, ny: p.ny, z: p.cosC });
    }
  }

  let anyFront = false;
  let anyBack = false;
  for (const v of dense) {
    if (v.z >= 0) anyFront = true;
    else anyBack = true;
  }
  if (!anyFront) return [];
  if (!anyBack) {
    return dense.map((v) => [g.cx + v.nx * g.radius, g.cy + v.ny * g.radius]);
  }

  // Sutherland-Hodgman clip against front hemisphere z >= 0, connecting horizon crossings along rim arc
  const out: [number, number][] = [];
  let lastExitRim: [number, number] | null = null;
  let firstEntryRim: [number, number] | null = null;

  const pushRimArc = (from: [number, number], to: [number, number]) => {
    const a1 = Math.atan2(from[1], from[0]);
    let da = Math.atan2(to[1], to[0]) - a1;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    const arcSteps = Math.max(2, Math.ceil(Math.abs(da) / 0.1));
    for (let k = 1; k < arcSteps; k++) {
      const ang = a1 + (da * k) / arcSteps;
      out.push([g.cx + Math.cos(ang) * g.radius, g.cy + Math.sin(ang) * g.radius]);
    }
  };

  const n = dense.length;
  for (let i = 0; i < n; i++) {
    const curr = dense[i];
    const next = dense[(i + 1) % n];
    const currIn = curr.z >= 0;
    const nextIn = next.z >= 0;

    if (currIn) {
      out.push([g.cx + curr.nx * g.radius, g.cy + curr.ny * g.radius]);
    }

    if (currIn !== nextIn) {
      const t = curr.z / (curr.z - next.z);
      let ix = curr.nx + (next.nx - curr.nx) * t;
      let iy = curr.ny + (next.ny - curr.ny) * t;
      const len = Math.hypot(ix, iy) || 1;
      ix /= len;
      iy /= len;

      if (currIn && !nextIn) {
        out.push([g.cx + ix * g.radius, g.cy + iy * g.radius]);
        lastExitRim = [ix, iy];
      } else if (!currIn && nextIn) {
        if (lastExitRim) {
          pushRimArc(lastExitRim, [ix, iy]);
          lastExitRim = null;
        } else {
          firstEntryRim = [ix, iy];
        }
        out.push([g.cx + ix * g.radius, g.cy + iy * g.radius]);
      }
    }
  }

  if (lastExitRim && firstEntryRim) {
    pushRimArc(lastExitRim, firstEntryRim);
  }

  return out;
}

/**
 * Computes subtle altitude lift factor for an arched 3D great-circle route segment.
 */
export function getGlobeRouteAltitudeScale(
  distanceKm: number,
  frac: number
): number {
  const maxLift = Math.min(0.085, Math.max(0.012, (distanceKm / 18_000) * 0.08));
  return 1 + maxLift * Math.sin(Math.PI * Math.max(0, Math.min(1, frac)));
}

/**
 * Samples visible front-hemisphere runs of a 3D route arc with subtle altitude lift.
 * Supports Northern Airspace southern detours naturally across the sphere.
 */
export function sampleGlobeRouteSegments(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
  useNorthernDetour: boolean,
  g: GlobeTransform,
  segments = 48
): [number, number][][] {
  const distKm = greatCircleDistanceKm(lat1, lon1, lat2, lon2);
  const runs: [number, number][][] = [];
  let current: [number, number][] = [];

  for (let i = 0; i <= segments; i++) {
    const frac = i / segments;
    const [lon, lat] = interpolateRoutePath(lat1, lon1, lat2, lon2, useNorthernDetour, frac);
    const alt = getGlobeRouteAltitudeScale(distKm, frac);
    const pt = projectGlobe(lon, lat, g, alt);
    // An elevated arc remains visible slightly behind cosC = 0 until obscured by the sphere limb (r^2 < 1)
    const rimDist = Math.hypot(pt.nx * alt, pt.ny * alt);
    const visible = pt.cosC >= 0 || rimDist >= 0.995;

    if (visible) {
      current.push([pt.x, pt.y]);
    } else if (current.length > 0) {
      if (current.length >= 2) runs.push(current);
      current = [];
    }
  }
  if (current.length >= 2) runs.push(current);
  return runs;
}

/**
 * Projects a moving aircraft along its 3D altitude-lifted route with exact screen-space tangent heading.
 */
export function projectGlobePointOnRoute(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
  useNorthernDetour: boolean,
  frac: number,
  g: GlobeTransform
): { x: number; y: number; heading: number; visible: boolean } {
  const distKm = greatCircleDistanceKm(lat1, lon1, lat2, lon2);
  const f1 = Math.max(0, Math.min(1, frac));
  const f2 = Math.min(1, f1 + 0.015);
  const [lonA, latA] = interpolateRoutePath(lat1, lon1, lat2, lon2, useNorthernDetour, f1);
  const [lonB, latB] = interpolateRoutePath(lat1, lon1, lat2, lon2, useNorthernDetour, f2);
  const alt1 = getGlobeRouteAltitudeScale(distKm, f1);
  const alt2 = getGlobeRouteAltitudeScale(distKm, f2);
  const p1 = projectGlobe(lonA, latA, g, alt1);
  const p2 = projectGlobe(lonB, latB, g, alt2);
  const rimDist = Math.hypot(p1.nx * alt1, p1.ny * alt1);
  return {
    x: p1.x,
    y: p1.y,
    heading: Math.atan2(p2.y - p1.y, p2.x - p1.x),
    visible: p1.cosC >= -0.02 || rimDist >= 1.0,
  };
}

/**
 * Computes the subsolar [lon, lat] position tied to the in-game calendar & continuous clock
 * so the 3D globe's twilight terminator glides naturally across hemispheres.
 */
export function getSolarSubpoint(
  month: number,
  day: number,
  simClock: number
): { sunLon: number; sunLat: number } {
  const dayOfYear = ((month - 1) * 30.4 + day) % 365;
  // Realistic seasonal axial tilt (-23.4° in Dec southern summer, +23.4° in Jun northern summer)
  const sunLat = -23.44 * Math.cos(((dayOfYear + 10) / 365) * Math.PI * 2);
  // Start with evocative dusk-over-Pacific / dawn-over-Europe angle, advancing gently with simClock
  const sunLon = normalizeLon(112 - simClock * 9.5);
  return { sunLon, sunLat };
}

/**
 * Cosine of the solar zenith angle at (lon, lat): > 0 is daylight, < 0 is night hemisphere.
 */
export function computeSolarDot(
  lon: number,
  lat: number,
  sunLon: number,
  sunLat: number
): number {
  const p = lat * DEG_TO_RAD;
  const sp = sunLat * DEG_TO_RAD;
  const dL = (lon - sunLon) * DEG_TO_RAD;
  return Math.sin(p) * Math.sin(sp) + Math.cos(p) * Math.cos(sp) * Math.cos(dL);
}

/**
 * Computes a smooth spherical centroid [lon, lat] for a list of geographic coordinates
 * (used to centre the 3D globe and Dispatch Poster on the player's active network).
 */
export function computeSphericalCentroid(
  coords: { lat: number; lon: number; weight?: number }[],
  fallback: { lon: number; lat: number } = { lon: 145, lat: -26 }
): { lon: number; lat: number } {
  if (coords.length === 0) return fallback;
  let x = 0;
  let y = 0;
  let z = 0;
  for (const c of coords) {
    const w = c.weight ?? 1;
    const phi = c.lat * DEG_TO_RAD;
    const lam = c.lon * DEG_TO_RAD;
    x += w * Math.cos(phi) * Math.cos(lam);
    y += w * Math.cos(phi) * Math.sin(lam);
    z += w * Math.sin(phi);
  }
  const len = Math.hypot(x, y, z);
  if (len < 1e-4) return fallback;
  return {
    lon: normalizeLon(Math.atan2(y, x) * RAD_TO_DEG),
    lat: clampGlobeLat(Math.asin(Math.max(-1, Math.min(1, z / len))) * RAD_TO_DEG),
  };
}
