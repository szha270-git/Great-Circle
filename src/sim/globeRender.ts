import { GLOBAL_COASTLINES, NORTHERN_AIRSPACE_POLYGON } from '../data/coastlines';
import { AIRPORTS, AIRPORTS_BY_CODE } from './catalog';
import {
  computeSolarDot,
  computeSphericalCentroid,
  getSolarSubpoint,
  projectGlobe,
  projectGlobePointOnRoute,
  sampleGlobePolygonClipped,
  sampleGlobeRouteSegments,
} from './geo';
import type { GlobeTransform } from './geo';
import { computeRenderedAircraftSnapshots } from './simulation';
import type { AircraftCategory, GameState, Selection } from '../types/game';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export const GLOBE_COLORS = {
  paperBg: '#F7F4EC',
  landFill: '#EAE3D3',
  ink: '#1E2226',
  inkMuted: '#586068',
  teal: '#2C6E7F',
  terracotta: '#C45335',
  amber: '#D48A29',
  crimson: '#B83227',
  brass: '#B5893A',
  slate: '#7A828A',
  navyGw: '#1F4970',
};

export interface GlobePlaneHit {
  x: number;
  y: number;
  routeId: string;
  aircraftId: string;
}

export interface GlobeRenderOptions {
  state: GameState;
  globe: GlobeTransform;
  simClock: number;
  ts: number;
  selection?: Selection;
  hoveredAirport?: string | null;
  hoveredRouteId?: string | null;
  focusedAircraftId?: string | null;
  showRivals: boolean;
  differentiateWithoutColour: boolean;
  reduceMotion: boolean;
  dragOriginCode?: string | null;
  dragSnapTargetCode?: string | null;
  dragSnapAtMs?: number;
  dragCurrX?: number;
  dragCurrY?: number;
  dragMoved?: boolean;
  posterMode?: boolean;
}

export interface GlobeRenderResult {
  planeHits: GlobePlaneHit[];
  labelBoxes: Record<string, [number, number, number, number]>;
}

/**
 * Generates a closed spherical cap polygon ([lon, lat][]) of angular radius `radiusDeg`
 * centered at `(centerLon, centerLat)` — used for smooth feathered twilight hemispheres.
 */
function buildSphericalCapPolygon(
  centerLon: number,
  centerLat: number,
  radiusDeg: number,
  steps = 84
): [number, number][] {
  const phi1 = centerLat * DEG_TO_RAD;
  const lam1 = centerLon * DEG_TO_RAD;
  const ang = radiusDeg * DEG_TO_RAD;
  const sinPhi1 = Math.sin(phi1);
  const cosPhi1 = Math.cos(phi1);
  const sinAng = Math.sin(ang);
  const cosAng = Math.cos(ang);

  const pts: [number, number][] = [];
  for (let i = 0; i < steps; i++) {
    const bearing = (i / steps) * Math.PI * 2;
    const sinPhi2 =
      sinPhi1 * cosAng + cosPhi1 * sinAng * Math.cos(bearing);
    const phi2 = Math.asin(Math.max(-1, Math.min(1, sinPhi2)));
    const lam2 =
      lam1 +
      Math.atan2(
        Math.sin(bearing) * sinAng * cosPhi1,
        cosAng - sinPhi1 * sinPhi2
      );
    pts.push([lam2 * RAD_TO_DEG, phi2 * RAD_TO_DEG]);
  }
  return pts;
}

export function drawMinimalistPlaneIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angleRad: number,
  category: AircraftCategory,
  scale: number,
  fill: string
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angleRad);
  ctx.scale(scale, scale);

  ctx.beginPath();
  if (category === 'turboprop') {
    ctx.moveTo(8.5, 0);
    ctx.lineTo(2, 1.3);
    ctx.lineTo(1.5, 9.2);
    ctx.lineTo(-0.9, 9.2);
    ctx.lineTo(-1.2, 1.3);
    ctx.lineTo(-6.2, 1.0);
    ctx.lineTo(-8.2, 3.8);
    ctx.lineTo(-9.3, 3.8);
    ctx.lineTo(-8.2, 0);
    ctx.lineTo(-9.3, -3.8);
    ctx.lineTo(-8.2, -3.8);
    ctx.lineTo(-6.2, -1.0);
    ctx.lineTo(-1.2, -1.3);
    ctx.lineTo(-0.9, -9.2);
    ctx.lineTo(1.5, -9.2);
    ctx.lineTo(2, -1.3);
    ctx.closePath();
  } else {
    const wingSweep = category === 'widebody' ? -4.2 : -3.2;
    const wingSpan = category === 'widebody' ? 10.6 : 8.8;
    const nose = category === 'widebody' ? 10.2 : 9.0;
    ctx.moveTo(nose, 0);
    ctx.lineTo(3.2, 1.4);
    ctx.lineTo(wingSweep, wingSpan);
    ctx.lineTo(wingSweep - 2.3, wingSpan);
    ctx.lineTo(-1.4, 1.35);
    ctx.lineTo(-6.6, 1.0);
    ctx.lineTo(-8.5, 3.6);
    ctx.lineTo(-9.8, 3.6);
    ctx.lineTo(-8.4, 0);
    ctx.lineTo(-9.8, -3.6);
    ctx.lineTo(-8.5, -3.6);
    ctx.lineTo(-6.6, -1.0);
    ctx.lineTo(-1.4, -1.35);
    ctx.lineTo(wingSweep - 2.3, -wingSpan);
    ctx.lineTo(wingSweep, -wingSpan);
    ctx.lineTo(3.2, -1.4);
    ctx.closePath();
  }

  ctx.strokeStyle = 'rgba(247, 244, 236, 0.92)';
  ctx.lineWidth = 2.0 / scale;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

/**
 * Computes an evocative starting globe centre focused on the player's active network.
 */
export function getNetworkGlobeCenter(state: GameState): { lon: number; lat: number } {
  const coords: { lat: number; lon: number; weight?: number }[] = [];
  const hubSpec = AIRPORTS_BY_CODE[state.startingHubCode];
  if (hubSpec) {
    coords.push({ lat: hubSpec.lat, lon: hubSpec.lon, weight: 2.5 });
  }
  const seen = new Set<string>();
  for (const r of state.routes) {
    for (const code of [r.from, r.to]) {
      if (seen.has(code)) continue;
      seen.add(code);
      const sp = AIRPORTS_BY_CODE[code];
      if (sp) coords.push({ lat: sp.lat, lon: sp.lon, weight: 1.2 });
    }
  }
  if (coords.length <= 1 && hubSpec) {
    return { lon: hubSpec.lon - 6, lat: Math.max(-32, Math.min(32, hubSpec.lat + 8)) };
  }
  return computeSphericalCentroid(coords, { lon: 145, lat: -24 });
}

/**
 * Shared museum-grade Canvas 2D matte-paper 3D Globe renderer used by both
 * interactive MapCanvas (`viewMode === 'globe'`) and the 1080x1350 Dispatch Poster.
 */
export function renderMattePaperGlobe(
  ctx: CanvasRenderingContext2D,
  opts: GlobeRenderOptions
): GlobeRenderResult {
  const {
    state: st,
    globe: g,
    simClock,
    ts,
    selection: sel = null,
    hoveredAirport: hoverAp = null,
    hoveredRouteId: hoverRt = null,
    focusedAircraftId: focusedAcId = null,
    showRivals,
    differentiateWithoutColour: diffColor,
    reduceMotion: calmMotion,
    dragOriginCode = null,
    dragSnapTargetCode = null,
    dragSnapAtMs = 0,
    dragCurrX = 0,
    dragCurrY = 0,
    dragMoved = false,
    posterMode = false,
  } = opts;

  const { cx, cy, radius } = g;
  const pulsePhase = calmMotion ? 0.35 : (Math.sin(ts / 260) + 1) / 2;
  const { sunLon, sunLat } = getSolarSubpoint(st.month, st.day, simClock);
  const nightCenterLon = sunLon > 0 ? sunLon - 180 : sunLon + 180;
  const nightCenterLat = -sunLat;

  // 1. Soft Ambient Archival Drop Shadow beneath sphere
  ctx.save();
  const shadowGrad = ctx.createRadialGradient(
    cx + radius * 0.04,
    cy + radius * 0.06,
    radius * 0.78,
    cx + radius * 0.04,
    cy + radius * 0.06,
    radius * 1.09
  );
  shadowGrad.addColorStop(0, 'rgba(30, 34, 38, 0.16)');
  shadowGrad.addColorStop(0.65, 'rgba(30, 34, 38, 0.07)');
  shadowGrad.addColorStop(1, 'rgba(30, 34, 38, 0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.arc(cx + radius * 0.04, cy + radius * 0.06, radius * 1.09, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Sphere Surface (clipped inside circular horizon)
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();

  // Matte cotton-rag paper sphere shading (warm sunlit center + subtle paper rim)
  const sphereGrad = ctx.createRadialGradient(
    cx - radius * 0.28,
    cy - radius * 0.28,
    radius * 0.08,
    cx,
    cy,
    radius
  );
  sphereGrad.addColorStop(0, '#FDFBF6');
  sphereGrad.addColorStop(0.58, '#F6F2E7');
  sphereGrad.addColorStop(0.88, '#EAE3D2');
  sphereGrad.addColorStop(1, '#DDD4BE');
  ctx.fillStyle = sphereGrad;
  ctx.fillRect(cx - radius - 2, cy - radius - 2, radius * 2 + 4, radius * 2 + 4);

  // 2b. Fine Archival Graticule Lines (30° meridians & parallels)
  ctx.save();
  ctx.lineWidth = posterMode ? 1.1 : 0.85;
  for (let lon = -180; lon < 180; lon += 30) {
    ctx.strokeStyle =
      lon === 0 ? 'rgba(30, 34, 38, 0.14)' : 'rgba(30, 34, 38, 0.085)';
    ctx.beginPath();
    let drawing = false;
    for (let lat = -84; lat <= 84; lat += 4) {
      const p = projectGlobe(lon, lat, g, 1);
      if (p.cosC >= -0.01) {
        if (!drawing) {
          ctx.moveTo(p.x, p.y);
          drawing = true;
        } else {
          ctx.lineTo(p.x, p.y);
        }
      } else {
        drawing = false;
      }
    }
    ctx.stroke();
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    ctx.strokeStyle =
      lat === 0 ? 'rgba(30, 34, 38, 0.17)' : 'rgba(30, 34, 38, 0.085)';
    if (lat === 0) ctx.setLineDash([4, 4]);
    else ctx.setLineDash([]);
    ctx.beginPath();
    let drawing = false;
    for (let lon = -180; lon <= 180; lon += 4) {
      const p = projectGlobe(lon, lat, g, 1);
      if (p.cosC >= -0.01) {
        if (!drawing) {
          ctx.moveTo(p.x, p.y);
          drawing = true;
        } else {
          ctx.lineTo(p.x, p.y);
        }
      } else {
        drawing = false;
      }
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();

  // 2c. Horizon-Clipped World Coastlines
  ctx.save();
  ctx.fillStyle = GLOBE_COLORS.landFill;
  ctx.strokeStyle = 'rgba(30, 34, 38, 0.82)';
  ctx.lineWidth = posterMode ? 1.45 : Math.max(0.85, Math.min(1.25, radius / 230));
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const poly of GLOBAL_COASTLINES) {
    const pts = sampleGlobePolygonClipped(poly, g);
    if (pts.length < 3) continue;
    ctx.beginPath();
    pts.forEach(([x, y], idx) => {
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // 2d. Northern Airspace Restriction NOTAM Zone wrapped smoothly across the northern hemisphere
  const notamPts = sampleGlobePolygonClipped(NORTHERN_AIRSPACE_POLYGON, g);
  if (notamPts.length >= 3) {
    ctx.save();
    const isAvoiding = st.northernAirspacePolicy === 'avoid';
    const notamPath = new Path2D();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    notamPts.forEach(([x, y], idx) => {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (idx === 0) notamPath.moveTo(x, y);
      else notamPath.lineTo(x, y);
    });
    notamPath.closePath();

    ctx.fillStyle = isAvoiding
      ? 'rgba(184, 50, 39, 0.11)'
      : 'rgba(212, 138, 41, 0.11)';
    ctx.fill(notamPath);

    ctx.save();
    ctx.clip(notamPath);
    ctx.strokeStyle = isAvoiding
      ? 'rgba(184, 50, 39, 0.2)'
      : 'rgba(181, 137, 58, 0.22)';
    ctx.lineWidth = posterMode ? 1.2 : 0.9;
    const hStep = posterMode ? 11 : 8;
    const hSpan = maxY - minY;
    ctx.beginPath();
    for (let hx = minX - hSpan; hx < maxX + hSpan; hx += hStep) {
      ctx.moveTo(hx, minY);
      ctx.lineTo(hx + hSpan, maxY);
    }
    ctx.stroke();
    ctx.restore();

    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = isAvoiding
      ? 'rgba(184, 50, 39, 0.52)'
      : 'rgba(181, 137, 58, 0.56)';
    ctx.lineWidth = posterMode ? 1.4 : 1.05;
    ctx.stroke(notamPath);
    ctx.setLineDash([]);

    const lblPt = projectGlobe(92, 62, g, 1);
    if (lblPt.cosC > 0.28 && maxX - minX > 64) {
      ctx.font = posterMode
        ? '600 10px "IBM Plex Mono", monospace'
        : '600 7.5px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = 'rgba(247, 244, 236, 0.88)';
      const tag = 'NORTHERN AIRSPACE · NOTAM';
      ctx.strokeText(tag, lblPt.x, lblPt.y);
      ctx.fillStyle = isAvoiding
        ? 'rgba(148, 40, 32, 0.8)'
        : 'rgba(138, 94, 20, 0.84)';
      ctx.fillText(tag, lblPt.x, lblPt.y);
    }
    ctx.restore();
  }

  // 2e. Live Solar Terminator: feathered indigo-charcoal twilight shadow across the night hemisphere
  ctx.save();
  const twilightLayers: { radiusDeg: number; fill: string }[] = [
    { radiusDeg: 93, fill: 'rgba(24, 32, 50, 0.11)' },
    { radiusDeg: 86, fill: 'rgba(20, 27, 44, 0.14)' },
    { radiusDeg: 78, fill: 'rgba(16, 22, 36, 0.12)' },
  ];
  for (const layer of twilightLayers) {
    const capGeo = buildSphericalCapPolygon(
      nightCenterLon,
      nightCenterLat,
      layer.radiusDeg,
      76
    );
    const capPts = sampleGlobePolygonClipped(capGeo, g);
    if (capPts.length < 3) continue;
    ctx.beginPath();
    capPts.forEach(([x, y], idx) => {
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = layer.fill;
    ctx.fill();
  }
  ctx.restore();

  // Subtle cotton-rag inner limb vignette for crisp matte 3D depth
  const rimGrad = ctx.createRadialGradient(cx, cy, radius * 0.78, cx, cy, radius);
  rimGrad.addColorStop(0, 'rgba(30, 34, 38, 0)');
  rimGrad.addColorStop(1, 'rgba(30, 34, 38, 0.12)');
  ctx.fillStyle = rimGrad;
  ctx.fillRect(cx - radius - 2, cy - radius - 2, radius * 2 + 4, radius * 2 + 4);

  ctx.restore(); // end sphere clip

  // 3. Crisp Outer Ink Horizon Stroke & Delicate Brass Compass Bezel
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = GLOBE_COLORS.ink;
  ctx.lineWidth = posterMode ? 2.4 : 1.6;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, radius + (posterMode ? 5 : 3.5), 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(181, 137, 58, 0.34)';
  ctx.lineWidth = posterMode ? 1.2 : 0.85;
  ctx.stroke();
  ctx.restore();

  // 4. Rival Airline Corridors (subtle dashed spherical arcs)
  if (showRivals && st.started) {
    for (const rival of st.rivals) {
      for (const rr of rival.routes) {
        const a = AIRPORTS_BY_CODE[rr.from];
        const b = AIRPORTS_BY_CODE[rr.to];
        if (!a || !b) continue;
        const runs = sampleGlobeRouteSegments(a.lat, a.lon, b.lat, b.lon, false, g, 36);
        if (runs.length === 0) continue;
        ctx.save();
        ctx.globalAlpha = diffColor ? 0.68 : 0.5;
        ctx.strokeStyle = rival.color;
        ctx.lineWidth = posterMode ? 1.6 : diffColor ? 1.25 : 1.35;
        ctx.setLineDash(diffColor ? [2.5, 4.5] : [4, 5]);
        for (const pts of runs) {
          ctx.beginPath();
          pts.forEach(([x, y], idx) => {
            if (idx === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.restore();
      }
    }
  }

  // 5. Active Player Great-Circle Routes (with subtle 3D altitude lift!)
  for (const route of st.routes) {
    const a = AIRPORTS_BY_CODE[route.from];
    const b = AIRPORTS_BY_CODE[route.to];
    if (!a || !b) continue;
    const useDetour = Boolean(
      route.crossesNorthernAirspace && st.northernAirspacePolicy === 'avoid'
    );
    const runs = sampleGlobeRouteSegments(a.lat, a.lon, b.lat, b.lon, useDetour, g, 48);
    if (runs.length === 0) continue;

    const isSelected = sel?.type === 'route' && sel.id === route.id;
    const isHovered = hoverRt === route.id;
    const isAogHalted = route.aogAircraftCount > 0 && route.activeAircraftCount === 0;
    const isNotamPaused = Boolean(route.pausedByNotam);
    const isUnassigned = route.aircraftIds.length === 0;
    const isStrained =
      !isUnassigned &&
      !isAogHalted &&
      !isNotamPaused &&
      route.unservedPassengers > 25 &&
      route.loadFactor >= 0.94;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const pts of runs) {
      ctx.beginPath();
      pts.forEach(([x, y], idx) => {
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });

      if (isSelected || isHovered) {
        ctx.strokeStyle = 'rgba(247, 244, 236, 0.9)';
        ctx.lineWidth = isSelected ? 7.0 : 5.5;
        ctx.stroke();
      }

      const scaleW = posterMode ? 1.35 : 1;
      if (isNotamPaused) {
        ctx.setLineDash([4, 5]);
        ctx.strokeStyle = GLOBE_COLORS.amber;
        ctx.lineWidth = (isSelected ? 2.6 : 1.9) * scaleW;
        ctx.stroke();
      } else if (isAogHalted) {
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = GLOBE_COLORS.crimson;
        ctx.lineWidth = (isSelected ? 2.8 : 2.1) * scaleW;
        ctx.stroke();
      } else if (isUnassigned) {
        ctx.setLineDash([6, 5]);
        ctx.strokeStyle = isSelected ? GLOBE_COLORS.ink : GLOBE_COLORS.slate;
        ctx.lineWidth = (isSelected ? 2.4 : 1.7) * scaleW;
        ctx.stroke();
      } else {
        ctx.setLineDash([]);
        const baseW = (1.8 + Math.min(1.8, route.dailySeats / 650)) * scaleW;
        const strokeW = isSelected ? baseW + 1.1 : isHovered ? baseW + 0.6 : baseW;
        if (diffColor) {
          ctx.strokeStyle = GLOBE_COLORS.ink;
          ctx.lineWidth = strokeW + 2.1;
          ctx.stroke();
          ctx.strokeStyle = isSelected
            ? GLOBE_COLORS.paperBg
            : isStrained
            ? GLOBE_COLORS.terracotta
            : GLOBE_COLORS.teal;
          ctx.lineWidth = Math.max(1.5, strokeW * 0.72);
          ctx.stroke();
        } else {
          ctx.strokeStyle = isSelected
            ? GLOBE_COLORS.ink
            : isStrained
            ? GLOBE_COLORS.terracotta
            : GLOBE_COLORS.teal;
          ctx.lineWidth = strokeW;
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  // 5b. Fifth-Freedom One-Stop Tag Route Arcs
  const routeById = Object.fromEntries(st.routes.map((r) => [r.id, r]));
  for (const ts of st.tagServices) {
    const oSpec = AIRPORTS_BY_CODE[ts.originCode];
    const sSpec = AIRPORTS_BY_CODE[ts.stopoverCode];
    const gSpec = AIRPORTS_BY_CODE[ts.gatewayCode];
    if (!oSpec || !sSpec || !gSpec) continue;

    const leg1 = routeById[ts.leg1RouteId];
    const leg2 = routeById[ts.leg2RouteId];
    const d1 = Boolean(leg1?.crossesNorthernAirspace && st.northernAirspacePolicy === 'avoid');
    const d2 = Boolean(leg2?.crossesNorthernAirspace && st.northernAirspacePolicy === 'avoid');
    const runs1 = sampleGlobeRouteSegments(oSpec.lat, oSpec.lon, sSpec.lat, sSpec.lon, d1, g, 32);
    const runs2 = sampleGlobeRouteSegments(sSpec.lat, sSpec.lon, gSpec.lat, gSpec.lon, d2, g, 32);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const w = posterMode ? 4.8 : diffColor ? 4.4 : 3.6;
    for (const pts of [...runs1, ...runs2]) {
      ctx.beginPath();
      pts.forEach(([x, y], idx) => {
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = 'rgba(181, 137, 58, 0.82)';
      ctx.lineWidth = w;
      ctx.stroke();
      ctx.strokeStyle = GLOBE_COLORS.paperBg;
      ctx.lineWidth = diffColor ? 1.9 : 1.2;
      ctx.setLineDash(diffColor ? [2, 5.5] : [4, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const sp = projectGlobe(sSpec.lon, sSpec.lat, g, 1);
    if (sp.cosC >= 0) {
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, posterMode ? 9.5 : 7.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(247, 244, 236, 0.94)';
      ctx.fill();
      ctx.strokeStyle = GLOBE_COLORS.brass;
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 5c. Live Drag-to-Create Route Preview Arc on 3D Globe
  if (!posterMode && dragOriginCode && dragMoved) {
    const oSpec = AIRPORTS_BY_CODE[dragOriginCode];
    if (oSpec) {
      const op = projectGlobe(oSpec.lon, oSpec.lat, g, 1);
      const tSpec = dragSnapTargetCode ? AIRPORTS_BY_CODE[dragSnapTargetCode] : null;
      ctx.save();
      if (tSpec) {
        const runs = sampleGlobeRouteSegments(
          oSpec.lat,
          oSpec.lon,
          tSpec.lat,
          tSpec.lon,
          false,
          g,
          36
        );
        ctx.strokeStyle = GLOBE_COLORS.terracotta;
        ctx.lineWidth = 2.4;
        ctx.setLineDash([7, 5]);
        for (const pts of runs) {
          ctx.beginPath();
          pts.forEach(([x, y], i) => {
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.stroke();
        }
        ctx.setLineDash([]);
      } else if (op.cosC >= 0) {
        ctx.strokeStyle = 'rgba(30, 34, 38, 0.52)';
        ctx.lineWidth = 1.7;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(op.x, op.y);
        ctx.lineTo(dragCurrX, dragCurrY);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
  }

  // 6. Airports, Night-Side Warm-Gold Pinprick Lights, Overcrowding Rings & Labels
  interface GlobeLabelCand {
    code: string;
    x: number;
    y: number;
    priority: number;
    isHub: boolean;
    isGateway: boolean;
    isConnected: boolean;
    isLocked: boolean;
    isNight: boolean;
    cosC: number;
  }
  const labelCands: GlobeLabelCand[] = [];
  const visiblePins: { code: string; x: number; y: number }[] = [];

  for (const spec of AIRPORTS) {
    const pt = projectGlobe(spec.lon, spec.lat, g, 1);
    if (pt.cosC < 0.01) continue;

    const ap = st.airports[spec.code];
    const isHub = ap?.isHub ?? false;
    const isConnected = ap?.isConnected ?? false;
    const isApacGw = Boolean(spec.isApacGateway);
    const isGlobalGw = Boolean(spec.isGlobalGateway);
    const isGateway = isApacGw || isGlobalGw;
    const isLocked =
      (isApacGw && !st.apacUnlocked) || (isGlobalGw && !st.globalUnlocked);
    const isSelected = sel?.type === 'airport' && sel.code === spec.code;
    const isHovered = hoverAp === spec.code;
    const isSnapTarget = !posterMode && dragSnapTargetCode === spec.code;
    const isDragOrigin = !posterMode && dragOriginCode === spec.code;
    const pressure = ap?.pressure ?? 0;
    const slotOverflow = ap ? ap.usedSlots > ap.gateSlots : false;

    const sDot = computeSolarDot(spec.lon, spec.lat, sunLon, sunLat);
    const isNight = sDot < -0.02;

    visiblePins.push({ code: spec.code, x: pt.x, y: pt.y });

    ctx.save();
    // Smooth limb fade near the sphere horizon
    const limbAlpha = Math.min(1, pt.cosC * 3.8);
    ctx.globalAlpha = (isLocked ? 0.55 : 1) * limbAlpha;

    // Warm-gold glowing city pinprick lights on the night hemisphere
    if (isNight) {
      const nightStrength = Math.min(1, (-sDot - 0.02) / 0.28);
      const glowR = (isHub ? 14 : isGateway || isConnected ? 11 : 8) * (posterMode ? 1.25 : 1);
      const glow = ctx.createRadialGradient(pt.x, pt.y, 0.5, pt.x, pt.y, glowR);
      glow.addColorStop(0, `rgba(255, 224, 145, ${0.82 * nightStrength})`);
      glow.addColorStop(0.42, `rgba(240, 188, 92, ${0.42 * nightStrength})`);
      glow.addColorStop(1, 'rgba(240, 188, 92, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, glowR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Overcrowding / Rush countdown ring on connected airports
    if (isConnected && ap && !posterMode) {
      const ringR = isHub ? 12.5 : isGateway ? 11 : 9.5;
      if (pressure > 0.04 || slotOverflow) {
        const ringColor =
          pressure >= 0.8 || slotOverflow
            ? GLOBE_COLORS.crimson
            : pressure >= 0.48
            ? GLOBE_COLORS.amber
            : GLOBE_COLORS.teal;
        ctx.beginPath();
        ctx.arc(
          pt.x,
          pt.y,
          ringR,
          -Math.PI / 2,
          -Math.PI / 2 + Math.min(1, slotOverflow ? 0.9 : pressure) * Math.PI * 2
        );
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }

    // Magnetic snap reticle or selection halo
    if (isSnapTarget) {
      const snapAge = Math.min(1, Math.max(0, (ts - dragSnapAtMs) / 180));
      const sScale = calmMotion ? 1 : 1 + (1 - snapAge) * 0.3 * Math.cos(snapAge * Math.PI * 1.5);
      const r = (isHub ? 18 : 15) * sScale;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = GLOBE_COLORS.terracotta;
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (isSelected || isHovered || isDragOrigin) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, isHub ? 16 : 13, 0, Math.PI * 2);
      ctx.strokeStyle = isDragOrigin ? GLOBE_COLORS.terracotta : GLOBE_COLORS.teal;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Airport node marker
    const nScale = posterMode ? 1.25 : 1;
    if (isHub) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 7.2 * nScale, 0, Math.PI * 2);
      ctx.fillStyle = GLOBE_COLORS.paperBg;
      ctx.fill();
      ctx.strokeStyle = GLOBE_COLORS.ink;
      ctx.lineWidth = 2.1 * nScale;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.5 * nScale, 0, Math.PI * 2);
      ctx.fillStyle = ap?.isPrimaryHub ? GLOBE_COLORS.teal : GLOBE_COLORS.brass;
      ctx.fill();
    } else if (isGateway) {
      const accent = isGlobalGw ? GLOBE_COLORS.navyGw : GLOBE_COLORS.brass;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 6.2 * nScale, 0, Math.PI * 2);
      ctx.fillStyle = isConnected ? GLOBE_COLORS.ink : GLOBE_COLORS.paperBg;
      ctx.fill();
      if (isLocked) ctx.setLineDash([2.5, 2.5]);
      ctx.strokeStyle = isLocked ? GLOBE_COLORS.slate : accent;
      ctx.lineWidth = 2.0 * nScale;
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.3 * nScale, 0, Math.PI * 2);
      ctx.fillStyle = isNight && !isLocked ? '#F6C86E' : isLocked ? GLOBE_COLORS.slate : accent;
      ctx.fill();
    } else if (isConnected) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5.0 * nScale, 0, Math.PI * 2);
      ctx.fillStyle = GLOBE_COLORS.ink;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.0 * nScale, 0, Math.PI * 2);
      ctx.fillStyle = isNight ? '#F6C86E' : GLOBE_COLORS.paperBg;
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.6 * nScale, 0, Math.PI * 2);
      ctx.fillStyle = isNight ? '#F8D482' : GLOBE_COLORS.paperBg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(30, 34, 38, 0.72)';
      ctx.lineWidth = 1.4 * nScale;
      ctx.stroke();
    }

    // Queue label for high-priority front-hemisphere airports
    const shouldLabel =
      pt.cosC > 0.2 &&
      (isHub ||
        isConnected ||
        isGateway ||
        isSelected ||
        isHovered ||
        g.zoom >= 1.45 ||
        posterMode);
    if (shouldLabel) {
      const priority =
        (isSelected || isHovered ? 1000 : 0) +
        (ap?.isPrimaryHub ? 500 : isHub ? 360 : 0) +
        (isConnected ? 260 : 0) +
        (isGateway ? 190 : 0) +
        spec.basePopulation / 1e8;
      labelCands.push({
        code: spec.code,
        x: pt.x,
        y: pt.y,
        priority,
        isHub,
        isGateway,
        isConnected,
        isLocked,
        isNight,
        cosC: pt.cosC,
      });
    }

    ctx.restore();
  }

  // 6b. Priority-ordered collision-free IATA labels on the 3D globe
  labelCands.sort((a, b) => b.priority - a.priority);
  const placed: { code: string; x1: number; y1: number; x2: number; y2: number }[] = [];
  const fontSize = posterMode ? 13 : g.radius < 150 ? 9 : 10;
  const labelBoxes: Record<string, [number, number, number, number]> = {};
  const maxLabels = posterMode ? 14 : g.zoom >= 1.4 ? 22 : 16;

  for (const item of labelCands) {
    if (placed.length >= maxLabels && !item.isHub && !item.isConnected) continue;
    ctx.save();
    ctx.font = `${item.isHub || item.isGateway ? 700 : 600} ${fontSize}px "IBM Plex Mono", monospace`;
    const tw = ctx.measureText(item.code).width;
    const th = fontSize + 2;

    const offsets: [number, number][] = [
      [10, -4],
      [-10, -4],
      [10, 10],
      [-10, 10],
      [0, -13],
      [0, 14],
    ];

    let chosen: { lx: number; ly: number; align: CanvasTextAlign; x1: number; y1: number; x2: number; y2: number } | null = null;
    for (const [ox, oy] of offsets) {
      const lx = item.x + ox;
      const ly = item.y + oy;
      const align: CanvasTextAlign = ox < 0 ? 'right' : ox === 0 ? 'center' : 'left';
      const x1 = align === 'right' ? lx - tw : align === 'center' ? lx - tw / 2 : lx;
      const x2 = x1 + tw;
      const y1 = ly - th / 2;
      const y2 = ly + th / 2;

      const overlaps = placed.some(
        (p) => !(x2 + 3 <= p.x1 || p.x2 + 3 <= x1 || y2 + 2 <= p.y1 || p.y2 + 2 <= y1)
      );
      const hitsPin = visiblePins.some(
        (p) => p.code !== item.code && p.x >= x1 - 4 && p.x <= x2 + 4 && p.y >= y1 - 4 && p.y <= y2 + 4
      );
      if (!overlaps && !hitsPin) {
        chosen = { lx, ly, align, x1, y1, x2, y2 };
        break;
      }
    }

    if (chosen) {
      placed.push({ code: item.code, x1: chosen.x1, y1: chosen.y1, x2: chosen.x2, y2: chosen.y2 });
      labelBoxes[item.code] = [
        Math.round(chosen.x1),
        Math.round(chosen.y1),
        Math.round(chosen.x2),
        Math.round(chosen.y2),
      ];
      ctx.globalAlpha = (item.isLocked ? 0.62 : 1) * Math.min(1, item.cosC * 3.2);
      ctx.textAlign = chosen.align;
      ctx.textBaseline = 'middle';
      ctx.lineWidth = posterMode ? 3.8 : 3.0;
      ctx.strokeStyle = item.isNight
        ? 'rgba(22, 28, 42, 0.85)'
        : 'rgba(247, 244, 236, 0.92)';
      ctx.strokeText(item.code, chosen.lx, chosen.ly);
      ctx.fillStyle = item.isNight
        ? '#F8E7BD'
        : item.isHub || item.isConnected || item.isGateway
        ? GLOBE_COLORS.ink
        : GLOBE_COLORS.inkMuted;
      ctx.fillText(item.code, chosen.lx, chosen.ly);
    }
    ctx.restore();
  }

  // 7. Live Moving Physical Aircraft Silhouettes Oriented Along 3D Curved Headings
  const planeHits: GlobePlaneHit[] = [];
  if (!posterMode) {
    const snaps = computeRenderedAircraftSnapshots(st, simClock);
    for (const snap of snaps) {
      const route = routeById[snap.routeId];
      const useDetour = Boolean(
        route?.crossesNorthernAirspace && st.northernAirspacePolicy === 'avoid'
      );
      const isRouteSelected = sel?.type === 'route' && sel.id === snap.routeId;
      const fill =
        focusedAcId === snap.aircraftId || isRouteSelected
          ? GLOBE_COLORS.terracotta
          : GLOBE_COLORS.ink;

      if (snap.phase === 'flight') {
        const fromSpec = AIRPORTS_BY_CODE[snap.fromCode];
        const toSpec = AIRPORTS_BY_CODE[snap.toCode];
        if (!fromSpec || !toSpec) continue;
        const frac = 0.05 + snap.progress * 0.9;
        const proj = projectGlobePointOnRoute(
          fromSpec.lat,
          fromSpec.lon,
          toSpec.lat,
          toSpec.lon,
          useDetour,
          frac,
          g
        );
        if (!proj.visible) continue;
        drawMinimalistPlaneIcon(
          ctx,
          proj.x,
          proj.y,
          proj.heading,
          snap.category,
          snap.silhouetteScale * 0.86,
          fill
        );
        planeHits.push({
          x: proj.x,
          y: proj.y,
          routeId: snap.routeId,
          aircraftId: snap.aircraftId,
        });
      } else {
        const apSpec = AIRPORTS_BY_CODE[snap.airportCode ?? snap.fromCode];
        if (!apSpec) continue;
        const p = projectGlobe(apSpec.lon, apSpec.lat, g, 1);
        if (p.cosC < 0.05) continue;
        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y, 6 + pulsePhase * 2, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(44, 110, 127, ${(1 - pulsePhase) * 0.45})`;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  return { planeHits, labelBoxes };
}
