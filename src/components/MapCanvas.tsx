import { useEffect, useRef } from 'react';
import { ALL_COASTLINES, ANZ_COASTLINES } from '../data/coastlines';
import {
  AIRCRAFT_BY_CODE,
  AIRPORTS,
  AIRPORTS_BY_CODE,
  APAC_GATEWAY_CODES,
} from '../sim/catalog';
import {
  createMapTransform,
  distanceToPolyline,
  interpolateGreatCircle,
  project,
  sampleGreatCircleScreen,
  sampleRangeRingScreen,
} from '../sim/geo';
import type { MapTransform } from '../sim/geo';
import {
  calculateDirectODDemand,
  checkAircraftRouteCompatibility,
  checkAircraftRouteConnectivity,
  computeRenderedAircraftSnapshots,
  getAircraftUtilisation,
  getMaxAdditionalRoundTrips,
  routeKey,
} from '../sim/simulation';
import type {
  AircraftCategory,
  GameState,
  MapViewMode,
  Selection,
} from '../types/game';

interface MapCanvasProps {
  state: GameState;
  selection: Selection;
  hoveredHubCode: string | null;
  focusedAircraftId: string | null;
  showRivals: boolean;
  viewMode: MapViewMode;
  zoom: number;
  pan: { x: number; y: number };
  onPanChange: (next: { x: number; y: number }) => void;
  onZoomChange: (nextZoom: number) => void;
  onSwitchViewMode: (mode: MapViewMode) => void;
  onSelect: (sel: Selection) => void;
  onCreateRoute: (fromCode: string, toCode: string) => void;
}

interface DragState {
  mode: 'none' | 'route' | 'pan';
  originCode: string | null;
  startX: number;
  startY: number;
  currX: number;
  currY: number;
  moved: boolean;
  snapTargetCode: string | null;
  panStart: { x: number; y: number };
}

interface PlaneHitBox {
  x: number;
  y: number;
  routeId: string;
  aircraftId: string;
}

interface EdgeMarkerHitBox {
  x: number;
  y: number;
  w: number;
  h: number;
  routeId: string;
  gatewayCode: string;
}

const COLORS = {
  paperBg: '#F7F4EC',
  landFill: '#EFEAE0',
  landShadow: '#E4DEC9',
  ink: '#1E2226',
  inkMuted: '#586068',
  inkFaint: 'rgba(30, 34, 38, 0.06)',
  seaLabel: 'rgba(30, 34, 38, 0.16)',
  teal: '#2C6E7F',
  tealFaint: 'rgba(44, 110, 127, 0.16)',
  terracotta: '#C45335',
  amber: '#D48A29',
  crimson: '#B83227',
  sage: '#367A58',
  brass: '#B5893A',
  slate: '#7A828A',
};

function drawMinimalistPlane(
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
    // Crisp straight-wing turboprop silhouette pointing +X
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
    // Sleek swept-wing jet silhouette pointing +X
    const wingSweep = category === 'widebody' ? -4.2 : -3.2;
    const wingSpan = category === 'widebody' ? 10.6 : 8.8;
    const nose = category === 'widebody' ? 10.2 : 9.0;
    ctx.moveTo(nose, 0);
    ctx.lineTo(3.2, 1.4);
    ctx.lineTo(wingSweep, wingSpan);
    ctx.lineTo(wingSweep - 2.1, wingSpan);
    ctx.lineTo(-0.8, 1.5);
    ctx.lineTo(-6.3, 1.1);
    ctx.lineTo(-8.6, 4.1);
    ctx.lineTo(-9.9, 4.1);
    ctx.lineTo(-8.4, 0);
    ctx.lineTo(-9.9, -4.1);
    ctx.lineTo(-8.6, -4.1);
    ctx.lineTo(-6.3, -1.1);
    ctx.lineTo(-0.8, -1.5);
    ctx.lineTo(wingSweep - 2.1, -wingSpan);
    ctx.lineTo(wingSweep, -wingSpan);
    ctx.lineTo(3.2, -1.4);
    ctx.closePath();
  }

  ctx.strokeStyle = COLORS.paperBg;
  ctx.lineWidth = 2.6 / scale;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function MapCanvas({
  state,
  selection,
  hoveredHubCode,
  focusedAircraftId,
  showRivals,
  viewMode,
  zoom,
  pan,
  onPanChange,
  onZoomChange,
  onSwitchViewMode,
  onSelect,
  onCreateRoute,
}: MapCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Store reactive props in refs for zero-lag 60fps canvas rendering
  const stateRef = useRef(state);
  const selectionRef = useRef(selection);
  const hoveredHubRef = useRef(hoveredHubCode);
  const focusedAcRef = useRef(focusedAircraftId);
  const showRivalsRef = useRef(showRivals);
  const viewModeRef = useRef<MapViewMode>(viewMode);
  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);

  useEffect(() => {
    stateRef.current = state;
    selectionRef.current = selection;
    hoveredHubRef.current = hoveredHubCode;
    focusedAcRef.current = focusedAircraftId;
    showRivalsRef.current = showRivals;
    viewModeRef.current = viewMode;
    zoomRef.current = zoom;
    panRef.current = pan;
  }, [
    state,
    selection,
    hoveredHubCode,
    focusedAircraftId,
    showRivals,
    viewMode,
    zoom,
    pan,
  ]);

  const hoverAirportRef = useRef<string | null>(null);
  const hoverRouteRef = useRef<string | null>(null);
  const planeHitsRef = useRef<PlaneHitBox[]>([]);
  const edgeHitsRef = useRef<EdgeMarkerHitBox[]>([]);
  const transformRef = useRef<MapTransform>(createMapTransform(1280, 720));
  const simClockRef = useRef(0);

  const dragRef = useRef<DragState>({
    mode: 'none',
    originCode: null,
    startX: 0,
    startY: 0,
    currX: 0,
    currY: 0,
    moved: false,
    snapTargetCode: null,
    panStart: { x: 0, y: 0 },
  });

  // Main 60fps Canvas render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const render = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;

      const st = stateRef.current;
      const sel = selectionRef.current;
      const drag = dragRef.current;
      const hoverAp = hoverAirportRef.current;
      const hoverRt = hoverRouteRef.current;
      const hubPreview = hoveredHubRef.current;
      const focusedAcId = focusedAcRef.current;
      const curViewMode = viewModeRef.current;

      if (st.started && st.speed > 0) {
        simClockRef.current += dt * st.speed;
      }

      const rect = canvas.getBoundingClientRect();
      const width = rect.width;
      const height = rect.height;
      const t = createMapTransform(
        width,
        height,
        zoomRef.current,
        panRef.current.x,
        panRef.current.y,
        curViewMode
      );
      transformRef.current = t;
      if (canvas.dataset.viewMode !== curViewMode) {
        canvas.dataset.viewMode = curViewMode;
      }

      // 1. Archival Paper Fill
      ctx.fillStyle = COLORS.paperBg;
      ctx.fillRect(0, 0, width, height);

      // 2. Subtle Lat/Lon Graticule
      ctx.save();
      ctx.strokeStyle = COLORS.inkFaint;
      ctx.lineWidth = 1;
      ctx.font = '500 9.5px "IBM Plex Mono", monospace';
      ctx.fillStyle = 'rgba(30, 34, 38, 0.25)';

      const lonStart = curViewMode === 'apac' ? 100 : 115;
      const lonStep = curViewMode === 'apac' ? 20 : 10;
      const topLat = curViewMode === 'apac' ? 45 : -9;

      for (let lon = lonStart; lon <= 180; lon += lonStep) {
        const [x1, y1] = project(lon, topLat, t);
        const [x2, y2] = project(lon, -49, t);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        if (x1 > 28 && x1 < width - 40) {
          ctx.fillText(`${lon}°E`, x1 + 4, height - 10);
        }
      }

      const latList =
        curViewMode === 'apac'
          ? [40, 20, 0, -20, -40]
          : [-15, -25, -35, -45];
      for (const lat of latList) {
        const [x1, y1] = project(curViewMode === 'apac' ? 96 : 110, lat, t);
        const [x2, y2] = project(184, lat, t);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        if (y1 > 74 && y1 < height - 24) {
          const latLabel =
            lat === 0 ? 'EQUATOR' : lat > 0 ? `${lat}°N` : `${Math.abs(lat)}°S`;
          ctx.fillText(latLabel, 10, y1 - 4);
        }
      }

      // Tropic of Capricorn reference dash (ANZ) or Equator accent (APAC)
      const refLineLat = curViewMode === 'apac' ? 0 : -23.436;
      const refLineLabel =
        curViewMode === 'apac' ? 'EQUATOR · 0°' : 'TROPIC OF CAPRICORN';
      const [, refY] = project(130, refLineLat, t);
      if (refY > 70 && refY < height - 24) {
        ctx.setLineDash([4, 6]);
        ctx.strokeStyle = 'rgba(30, 34, 38, 0.1)';
        ctx.beginPath();
        ctx.moveTo(0, refY);
        ctx.lineTo(width, refY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(30, 34, 38, 0.22)';
        ctx.fillText(refLineLabel, width - (curViewMode === 'apac' ? 100 : 150), refY - 4);
      }
      ctx.restore();

      // 3. Cartographic Ocean Typography
      ctx.save();
      ctx.font =
        curViewMode === 'apac'
          ? '500 9.5px "IBM Plex Mono", monospace'
          : '500 11px "IBM Plex Mono", monospace';
      ctx.fillStyle = COLORS.seaLabel;
      ctx.textAlign = 'center';
      const seaLabels: [string, number, number][] =
        curViewMode === 'apac'
          ? [
              ['TASMAN SEA', 161.2, -37.2],
              ['CORAL SEA', 160.5, -18.5],
              ['SOUTH CHINA SEA', 114.2, 13.5],
              ['PHILIPPINE SEA', 135.5, 19.5],
              ['PACIFIC OCEAN', 164.0, 14.0],
              ['INDIAN OCEAN', 105.0, -24.0],
            ]
          : [
              ['TASMAN SEA', 161.2, -37.2],
              ['CORAL SEA', 159.5, -18.5],
              ['INDIAN OCEAN', 110.2, -28.2],
              ['SOUTHERN OCEAN', 132.5, -42.5],
            ];
      for (const [label, lon, lat] of seaLabels) {
        const [sx, sy] = project(lon, lat, t);
        ctx.fillText(label.split('').join(' '), sx, sy);
      }
      ctx.restore();

      // 4. Vector Coastlines (Soft offset shadow + archival landmass + charcoal ink stroke)
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      const coastlines =
        curViewMode === 'apac' ? ALL_COASTLINES : ANZ_COASTLINES;

      // Soft depth offset
      ctx.fillStyle = COLORS.landShadow;
      for (const poly of coastlines) {
        ctx.beginPath();
        poly.forEach(([lon, lat], idx) => {
          const [x, y] = project(lon, lat, t);
          if (idx === 0) ctx.moveTo(x + 2.8, y + 3.2);
          else ctx.lineTo(x + 2.8, y + 3.2);
        });
        ctx.closePath();
        ctx.fill();
      }

      // Crisp land fill & charcoal ink coastline
      ctx.fillStyle = COLORS.landFill;
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 1.35;
      for (const poly of coastlines) {
        ctx.beginPath();
        poly.forEach(([lon, lat], idx) => {
          const [x, y] = project(lon, lat, t);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      // 5. Geodesic Range Rings (during route drag or when focusing an idle aircraft)
      const drawRangeRing = (
        centerCode: string,
        radiusKm: number,
        label: string,
        color: string
      ) => {
        const origin = AIRPORTS_BY_CODE[centerCode];
        if (!origin) return;
        const ringPts = sampleRangeRingScreen(origin.lat, origin.lon, radiusKm, t, 84);
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ringPts.forEach(([x, y], i) => {
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.setLineDash([]);

        // Label at north-most point of ring
        const topPt = ringPts[0];
        if (topPt && topPt[1] > 74 && topPt[1] < height - 20) {
          ctx.font = '600 10px "IBM Plex Mono", monospace';
          const tw = ctx.measureText(label).width;
          drawRoundedRect(ctx, topPt[0] - tw / 2 - 5, topPt[1] - 9, tw + 10, 17, 4);
          ctx.fillStyle = COLORS.paperBg;
          ctx.fill();
          ctx.strokeStyle = color;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = color;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, topPt[0], topPt[1]);
        }
        ctx.restore();
      };

      if (drag.mode === 'route' && drag.originCode) {
        const availableSpecs = Array.from(
          new Set(
            st.fleet
              .filter(
                (f) =>
                  f.aogDaysRemaining === 0 &&
                  getAircraftUtilisation(f, st.routes).remainingHours >= 2.0
              )
              .map((f) => f.specCode)
          )
        )
          .map((code) => AIRCRAFT_BY_CODE[code])
          .sort((a, b) => a.maxRangeKm - b.maxRangeKm);

        if (availableSpecs.length > 0) {
          availableSpecs.forEach((spec, idx) => {
            drawRangeRing(
              drag.originCode!,
              spec.maxRangeKm,
              `${spec.code} · ${spec.maxRangeKm.toLocaleString()} km`,
              idx === 0 ? 'rgba(44, 110, 127, 0.55)' : 'rgba(181, 137, 58, 0.65)'
            );
          });
        } else if (st.fleet.length > 0) {
          const maxSpec = st.fleet
            .map((f) => AIRCRAFT_BY_CODE[f.specCode])
            .sort((a, b) => b.maxRangeKm - a.maxRangeKm)[0];
          drawRangeRing(
            drag.originCode,
            maxSpec.maxRangeKm,
            `Fleet max (${maxSpec.code}) · ${maxSpec.maxRangeKm.toLocaleString()} km`,
            'rgba(88, 96, 104, 0.45)'
          );
        }
      } else if (focusedAcId) {
        const focusedAc = st.fleet.find((f) => f.id === focusedAcId);
        if (focusedAc) {
          const spec = AIRCRAFT_BY_CODE[focusedAc.specCode];
          const anchorCode =
            sel?.type === 'airport'
              ? sel.code
              : Object.values(st.airports).find((a) => a.isPrimaryHub)?.code;
          if (anchorCode && spec) {
            drawRangeRing(
              anchorCode,
              spec.maxRangeKm,
              `${spec.code} RANGE · ${spec.maxRangeKm.toLocaleString()} km`,
              'rgba(44, 110, 127, 0.72)'
            );
          }
        }
      }

      // 5b. Subtle Muted Rival Airline Corridors (optional toggle)
      if (showRivalsRef.current && st.started) {
        for (const rival of st.rivals) {
          for (const rr of rival.routes) {
            const fromSpec = AIRPORTS_BY_CODE[rr.from];
            const toSpec = AIRPORTS_BY_CODE[rr.to];
            if (!fromSpec || !toSpec) continue;

            const pts = sampleGreatCircleScreen(
              fromSpec.lat,
              fromSpec.lon,
              toSpec.lat,
              toSpec.lon,
              t,
              32
            );
            ctx.save();
            ctx.globalAlpha = 0.58;
            ctx.strokeStyle = rival.color;
            ctx.lineWidth = 1.7;
            ctx.setLineDash([4, 5]);
            ctx.beginPath();
            pts.forEach(([x, y], idx) => {
              if (idx === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            });
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
          }
        }
      }

      // 6. Active Great-Circle Routes
      for (const route of st.routes) {
        const fromSpec = AIRPORTS_BY_CODE[route.from];
        const toSpec = AIRPORTS_BY_CODE[route.to];
        if (!fromSpec || !toSpec) continue;

        const pts = sampleGreatCircleScreen(
          fromSpec.lat,
          fromSpec.lon,
          toSpec.lat,
          toSpec.lon,
          t,
          40
        );

        const isSelected = sel?.type === 'route' && sel.id === route.id;
        const isHovered = hoverRt === route.id;
        const isAogHalted = route.aogAircraftCount > 0 && route.activeAircraftCount === 0;
        const isUnassigned = route.aircraftIds.length === 0;
        const isStrained =
          !isUnassigned &&
          !isAogHalted &&
          route.unservedPassengers > 25 &&
          route.loadFactor >= 0.94;

        ctx.save();
        ctx.beginPath();
        pts.forEach(([x, y], idx) => {
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });

        // Subtle paper halo on selected/hovered arcs
        if (isSelected || isHovered) {
          ctx.strokeStyle = 'rgba(247, 244, 236, 0.92)';
          ctx.lineWidth = isSelected ? 7.5 : 6;
          ctx.stroke();
        }

        if (isAogHalted) {
          ctx.setLineDash([5, 5]);
          ctx.strokeStyle = COLORS.crimson;
          ctx.lineWidth = isSelected ? 2.8 : 2.1;
        } else if (isUnassigned) {
          ctx.setLineDash([6, 5]);
          ctx.strokeStyle = isSelected ? COLORS.ink : COLORS.slate;
          ctx.lineWidth = isSelected ? 2.4 : 1.7;
        } else {
          ctx.setLineDash([]);
          const baseWidth = 1.9 + Math.min(2.1, route.dailySeats / 650);
          ctx.lineWidth = isSelected ? baseWidth + 1.1 : isHovered ? baseWidth + 0.6 : baseWidth;
          ctx.strokeStyle = isSelected
            ? COLORS.ink
            : isStrained
            ? COLORS.terracotta
            : COLORS.teal;
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Midpoint label pill on selected, hovered, or AOG-halted route
        if (isSelected || isHovered || isAogHalted) {
          const mid = pts[Math.floor(pts.length / 2)];
          const tag = isAogHalted
            ? `${route.from} ⇄ ${route.to} · AOG HALTED`
            : `${route.from} ⇄ ${route.to} · ${route.distanceKm.toLocaleString()} km`;
          ctx.font = '600 10.5px "IBM Plex Mono", monospace';
          const tw = ctx.measureText(tag).width;
          drawRoundedRect(ctx, mid[0] - tw / 2 - 7, mid[1] - 11, tw + 14, 21, 5);
          ctx.fillStyle = isAogHalted
            ? COLORS.crimson
            : isSelected
            ? COLORS.ink
            : COLORS.paperBg;
          ctx.fill();
          ctx.strokeStyle = isAogHalted ? COLORS.crimson : COLORS.ink;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = isAogHalted || isSelected ? COLORS.paperBg : COLORS.ink;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(tag, mid[0], mid[1]);
        }

        ctx.restore();
      }

      // 6b. Fifth-Freedom One-Stop Tag Route Overlays & Stopover Dots
      for (const ts of st.tagServices) {
        const originSpec = AIRPORTS_BY_CODE[ts.originCode];
        const stopSpec = AIRPORTS_BY_CODE[ts.stopoverCode];
        const gwSpec = AIRPORTS_BY_CODE[ts.gatewayCode];
        if (!originSpec || !stopSpec || !gwSpec) continue;

        const legSelected =
          sel?.type === 'route' &&
          (sel.id === ts.leg1RouteId || sel.id === ts.leg2RouteId);
        const legHovered =
          hoverRt === ts.leg1RouteId || hoverRt === ts.leg2RouteId;

        const pts1 = sampleGreatCircleScreen(
          originSpec.lat,
          originSpec.lon,
          stopSpec.lat,
          stopSpec.lon,
          t,
          36
        );
        const pts2 = sampleGreatCircleScreen(
          stopSpec.lat,
          stopSpec.lon,
          gwSpec.lat,
          gwSpec.lon,
          t,
          36
        );

        ctx.save();
        // Crisp two-segment brass/gold fifth-freedom contour
        ctx.strokeStyle = legSelected
          ? '#A97B24'
          : legHovered
          ? 'rgba(181, 137, 58, 0.92)'
          : 'rgba(181, 137, 58, 0.68)';
        ctx.lineWidth = legSelected ? 5.6 : 4.2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        pts1.forEach(([x, y], idx) => {
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        pts2.forEach(([x, y], idx) => {
          if (idx > 0) ctx.lineTo(x, y);
        });
        ctx.stroke();

        // Inner dashed cream-gold stitch to distinguish a 1-stop through-flight
        ctx.strokeStyle = COLORS.paperBg;
        ctx.lineWidth = 1.25;
        ctx.setLineDash([4, 5]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Crisp stopover dot marker at the intermediate stopover city
        const [sx, sy] = project(stopSpec.lon, stopSpec.lat, t);
        ctx.beginPath();
        ctx.arc(sx, sy, legSelected ? 10.5 : 9, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(247, 244, 236, 0.94)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#B5893A';
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(sx, sy, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = '#C45335';
        ctx.fill();

        if (legSelected || legHovered) {
          const pill = `1-STOP TAG · ${ts.originCode}–${ts.stopoverCode}–${ts.gatewayCode}`;
          ctx.font = '600 9.5px "IBM Plex Mono", monospace';
          const tw = ctx.measureText(pill).width;
          const py = sy - 24;
          drawRoundedRect(ctx, sx - tw / 2 - 6, py - 9, tw + 12, 18, 4);
          ctx.fillStyle = '#1E2226';
          ctx.fill();
          ctx.strokeStyle = '#B5893A';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = '#F7F4EC';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(pill, sx, py);
        }

        ctx.restore();
      }

      // 7. Live Drag-to-Create Route Preview Arc
      if (drag.mode === 'route' && drag.originCode && drag.moved) {
        const originSpec = AIRPORTS_BY_CODE[drag.originCode];
        if (originSpec) {
          const [ox, oy] = project(originSpec.lon, originSpec.lat, t);
          const targetSpec = drag.snapTargetCode
            ? AIRPORTS_BY_CODE[drag.snapTargetCode]
            : null;

          ctx.save();
          if (targetSpec) {
            const pts = sampleGreatCircleScreen(
              originSpec.lat,
              originSpec.lon,
              targetSpec.lat,
              targetSpec.lon,
              t,
              36
            );
            ctx.strokeStyle = COLORS.terracotta;
            ctx.lineWidth = 2.4;
            ctx.setLineDash([7, 5]);
            ctx.beginPath();
            pts.forEach(([x, y], i) => {
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            });
            ctx.stroke();
            ctx.setLineDash([]);

            // Floating Route Estimation Tooltip
            const mid = pts[Math.floor(pts.length / 2)];
            const popA = st.airports[originSpec.code]?.population ?? originSpec.basePopulation;
            const popB = st.airports[targetSpec.code]?.population ?? targetSpec.basePopulation;
            const od = calculateDirectODDemand(
              originSpec,
              targetSpec,
              popA,
              popB,
              st.month,
              st.reputation
            );
            const draftId = routeKey(originSpec.code, targetSpec.code);
            const alreadyOpen = st.routes.some((r) => r.id === draftId);
            const avgBiz = (originSpec.businessIndex + targetSpec.businessIndex) / 2;
            const draftTier = avgBiz >= 8 ? 'full-service' : 'low-cost';
            const draftRoute = {
              id: draftId,
              from: originSpec.code,
              to: targetSpec.code,
              distanceKm: od.distanceKm,
              serviceTier: draftTier as 'full-service' | 'low-cost',
            };
            const availCompat = st.fleet
              .filter((ac) => {
                if (ac.aogDaysRemaining > 0) return false;
                const acSpec = AIRCRAFT_BY_CODE[ac.specCode];
                if (
                  !checkAircraftRouteCompatibility(
                    acSpec,
                    originSpec,
                    targetSpec,
                    od.distanceKm
                  ).compatible
                ) {
                  return false;
                }
                if (
                  !checkAircraftRouteConnectivity(ac, draftRoute, st.routes)
                    .compatible
                ) {
                  return false;
                }
                return getMaxAdditionalRoundTrips(ac, draftRoute, st.routes) >= 1;
              })
              .sort((a, b) => {
                const aIdle = a.assignments.length === 0 ? 0 : 1;
                const bIdle = b.assignments.length === 0 ? 0 : 1;
                if (aIdle !== bIdle) return aIdle - bIdle;
                return (
                  getAircraftUtilisation(b, st.routes).remainingHours -
                  getAircraftUtilisation(a, st.routes).remainingHours
                );
              });

            const line1 = `${originSpec.code} → ${targetSpec.code} · ${od.distanceKm.toLocaleString()} km`;
            const line2 = `Est. ${od.demand} pax/day${
              od.seasonMultiplier > 1.05
                ? ` (+${Math.round((od.seasonMultiplier - 1) * 100)}% season)`
                : od.hasDrivingPenalty
                ? ' (short-haul drive penalty)'
                : ''
            }`;
            const line3 = alreadyOpen
              ? 'Route already active — release to inspect'
              : availCompat.length > 0
              ? `Auto-assign: ${availCompat[0].specCode} (${availCompat[0].registration}) · ${getAircraftUtilisation(availCompat[0], st.routes).remainingHours.toFixed(1)}h free`
              : 'No connected aircraft with spare hours (opens unassigned)';

            ctx.font = '600 11px "IBM Plex Mono", monospace';
            const w1 = ctx.measureText(line1).width;
            ctx.font = '500 10.5px "DM Sans", sans-serif';
            const w2 = ctx.measureText(line2).width;
            const w3 = ctx.measureText(line3).width;
            const boxW = Math.max(w1, w2, w3) + 22;
            const boxH = 60;
            const bx = Math.max(12, Math.min(width - boxW - 12, mid[0] - boxW / 2));
            const by = Math.max(72, mid[1] - boxH - 14);

            drawRoundedRect(ctx, bx, by, boxW, boxH, 7);
            ctx.fillStyle = '#FBF9F3';
            ctx.fill();
            ctx.strokeStyle = COLORS.ink;
            ctx.lineWidth = 1.3;
            ctx.stroke();

            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.font = '600 11px "IBM Plex Mono", monospace';
            ctx.fillStyle = COLORS.ink;
            ctx.fillText(line1, bx + 11, by + 9);

            ctx.font = '500 10.5px "DM Sans", sans-serif';
            ctx.fillStyle = COLORS.inkMuted;
            ctx.fillText(line2, bx + 11, by + 25);

            ctx.fillStyle = alreadyOpen
              ? COLORS.teal
              : availCompat.length > 0
              ? COLORS.sage
              : COLORS.terracotta;
            ctx.font = '600 10.5px "DM Sans", sans-serif';
            ctx.fillText(line3, bx + 11, by + 40);
          } else {
            ctx.strokeStyle = 'rgba(30, 34, 38, 0.52)';
            ctx.lineWidth = 1.7;
            ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.moveTo(ox, oy);
            ctx.lineTo(drag.currX, drag.currY);
            ctx.stroke();
            ctx.setLineDash([]);
          }
          ctx.restore();
        }
      }

      // 8. Airports & Mini Metro Overcrowding Rings
      const pulsePhase = (Math.sin(ts / 260) + 1) / 2;

      for (const spec of AIRPORTS) {
        if (curViewMode === 'anz' && spec.isApacGateway) continue;

        const ap = st.airports[spec.code];
        const [x, y] = project(spec.lon, spec.lat, t);

        const isSelected = sel?.type === 'airport' && sel.code === spec.code;
        const isHovered = hoverAp === spec.code || hubPreview === spec.code;
        const isDragOrigin = drag.mode === 'route' && drag.originCode === spec.code;
        const isSnapTarget = drag.mode === 'route' && drag.snapTargetCode === spec.code;
        const isHub = ap?.isHub ?? false;
        const isConnected = ap?.isConnected ?? false;
        const isGateway = Boolean(spec.isApacGateway);
        const isLockedGateway = isGateway && !st.apacUnlocked;
        const slotOverflow = ap ? ap.usedSlots > ap.gateSlots : false;
        const pressure = ap?.pressure ?? 0;

        ctx.save();
        if (isLockedGateway) {
          ctx.globalAlpha = isSelected || isHovered ? 0.85 : 0.52;
        }

        // Mini Metro Overcrowding Ring around connected airports
        if (isConnected && ap) {
          const ringR = isHub ? 15 : isGateway ? 13 : 12;

          // Subtle capacity frame
          ctx.beginPath();
          ctx.arc(x, y, ringR, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(30, 34, 38, 0.11)';
          ctx.lineWidth = 2.6;
          ctx.stroke();

          if (pressure > 0.04 || slotOverflow) {
            const fillFrac = slotOverflow ? Math.max(0.85, Math.min(1, pressure)) : Math.min(1, pressure);
            const ringColor =
              pressure >= 0.8 || slotOverflow
                ? COLORS.crimson
                : pressure >= 0.48
                ? COLORS.amber
                : COLORS.teal;

            // Gentle danger pulse when red
            if (pressure >= 0.8 || slotOverflow) {
              ctx.beginPath();
              ctx.arc(x, y, ringR + 2.5 + pulsePhase * 4.5, 0, Math.PI * 2);
              ctx.strokeStyle = `rgba(184, 50, 39, ${(1 - pulsePhase) * 0.45})`;
              ctx.lineWidth = 1.6;
              ctx.stroke();
            }

            ctx.beginPath();
            ctx.arc(
              x,
              y,
              ringR,
              -Math.PI / 2,
              -Math.PI / 2 + fillFrac * Math.PI * 2
            );
            ctx.strokeStyle = ringColor;
            ctx.lineWidth = 3.1;
            ctx.lineCap = 'round';
            ctx.stroke();
          }

          // Rush mode: high-contrast crimson radial overflow countdown ring
          if (st.gameMode === 'rush' && ap.overflowTimer > 0) {
            const countR = isHub ? 21.5 : 18.5;
            const timerFrac = Math.min(1, ap.overflowTimer / 100);
            const isCritical = ap.overflowTimer >= 70;

            // Gentle outer warning pulse above 70%
            if (isCritical) {
              ctx.beginPath();
              ctx.arc(x, y, countR + 2.5 + pulsePhase * 5.5, 0, Math.PI * 2);
              ctx.strokeStyle = `rgba(217, 43, 32, ${(1 - pulsePhase) * 0.65})`;
              ctx.lineWidth = 2.2;
              ctx.stroke();
            }

            // Crisp backing track for contrast on archival paper
            ctx.beginPath();
            ctx.arc(x, y, countR, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(184, 50, 39, 0.22)';
            ctx.lineWidth = 4.0;
            ctx.stroke();

            // High-contrast crimson radial countdown arc
            ctx.beginPath();
            ctx.arc(
              x,
              y,
              countR,
              -Math.PI / 2,
              -Math.PI / 2 + timerFrac * Math.PI * 2
            );
            ctx.strokeStyle = isCritical ? '#D92B20' : COLORS.crimson;
            ctx.lineWidth = isCritical ? 4.4 : 3.8;
            ctx.lineCap = 'round';
            ctx.stroke();
          }
        }

        // Hover / Selection / Snap Halo
        if (isSelected || isHovered || isDragOrigin || isSnapTarget) {
          ctx.beginPath();
          ctx.arc(x, y, isHub ? 19.5 : 15.5, 0, Math.PI * 2);
          ctx.strokeStyle = isSnapTarget || isDragOrigin ? COLORS.terracotta : COLORS.teal;
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }

        // Airport Node Geometry
        if (isHub) {
          // Iconic double-ring Hub station
          ctx.beginPath();
          ctx.arc(x, y, curViewMode === 'apac' && zoomRef.current < 1.25 ? 7.4 : 8.8, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.paperBg;
          ctx.fill();
          ctx.strokeStyle = COLORS.ink;
          ctx.lineWidth = 2.3;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(x, y, curViewMode === 'apac' && zoomRef.current < 1.25 ? 3.8 : 4.4, 0, Math.PI * 2);
          ctx.fillStyle = ap.isPrimaryHub ? COLORS.teal : COLORS.brass;
          ctx.fill();
        } else if (isGateway) {
          // Distinct brass-accented APAC international gateway ring
          ctx.beginPath();
          ctx.arc(x, y, 7.6, 0, Math.PI * 2);
          ctx.fillStyle = isConnected ? COLORS.ink : COLORS.paperBg;
          ctx.fill();
          if (isLockedGateway) {
            ctx.setLineDash([2.5, 2.5]);
          }
          ctx.strokeStyle = isLockedGateway ? COLORS.slate : COLORS.brass;
          ctx.lineWidth = 2.2;
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.beginPath();
          ctx.arc(x, y, 2.8, 0, Math.PI * 2);
          ctx.fillStyle = isConnected
            ? COLORS.brass
            : isLockedGateway
            ? COLORS.slate
            : COLORS.brass;
          ctx.fill();
        } else if (isConnected) {
          ctx.beginPath();
          ctx.arc(x, y, 6.2, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.ink;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(x, y, 2.3, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.paperBg;
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(x, y, curViewMode === 'apac' && zoomRef.current < 1.25 ? 4.2 : 5.2, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.paperBg;
          ctx.fill();
          ctx.strokeStyle = isHovered ? COLORS.ink : 'rgba(30, 34, 38, 0.72)';
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }

        // Crisp Archival City & IATA Label (compact density in zoomed-out APAC view to avoid mobile overlap)
        const compactApacMinor =
          curViewMode === 'apac' &&
          zoomRef.current < 1.35 &&
          !isGateway &&
          !isHub &&
          !isConnected &&
          !isHovered &&
          !isSelected;

        if (!compactApacMinor) {
          const [ox, oy] = spec.labelOffset;
          const alignRight = ox < 0;
          const lx = x + ox;
          const ly = y + oy;

          ctx.textAlign = alignRight ? 'right' : ox === 0 ? 'center' : 'left';
          ctx.textBaseline = 'middle';

          ctx.font =
            isHub || isGateway
              ? '700 11px "IBM Plex Mono", monospace'
              : '600 10px "IBM Plex Mono", monospace';
          ctx.lineWidth = 3.2;
          ctx.strokeStyle = COLORS.paperBg;
          const codeLabel = isLockedGateway ? `${spec.code} 🔒` : spec.code;
          ctx.strokeText(codeLabel, lx, ly);
          ctx.fillStyle = isLockedGateway
            ? COLORS.slate
            : isHub || isGateway || isConnected
            ? COLORS.ink
            : COLORS.inkMuted;
          ctx.fillText(codeLabel, lx, ly);

          const showCityName =
            curViewMode === 'anz' ||
            isGateway ||
            isHub ||
            isHovered ||
            isSelected ||
            zoomRef.current >= 1.35;

          if (showCityName) {
            ctx.font = '500 9.2px "DM Sans", sans-serif';
            ctx.lineWidth = 2.8;
            ctx.strokeStyle = COLORS.paperBg;
            ctx.strokeText(spec.name, lx, ly + 11);
            ctx.fillStyle =
              isConnected || isHovered || isGateway
                ? COLORS.inkMuted
                : 'rgba(88, 96, 104, 0.72)';
            ctx.fillText(spec.name, lx, ly + 11);
          }
        }

        ctx.restore();
      }

      // 8b. Active Physical Fleet Aircraft (strictly 1 icon per active physical plane)
      const planeHits: PlaneHitBox[] = [];
      const routeById = Object.fromEntries(st.routes.map((r) => [r.id, r]));
      const aircraftSnapshots = computeRenderedAircraftSnapshots(
        st,
        simClockRef.current
      );

      for (const snap of aircraftSnapshots) {
        const activeRoute = routeById[snap.routeId];
        const isRouteSelected = sel?.type === 'route' && sel.id === snap.routeId;
        const isStrained =
          Boolean(activeRoute) &&
          activeRoute.unservedPassengers > 25 &&
          activeRoute.loadFactor >= 0.94;

        const planeFill =
          focusedAcId === snap.aircraftId || isRouteSelected
            ? COLORS.terracotta
            : isStrained
            ? '#983920'
            : COLORS.ink;

        if (snap.phase === 'flight') {
          const fromSpec = AIRPORTS_BY_CODE[snap.fromCode];
          const toSpec = AIRPORTS_BY_CODE[snap.toCode];
          if (!fromSpec || !toSpec) continue;

          // Keep smoothly clear of airport node centers while tracing the exact directional leg
          const clampedFrac = 0.05 + snap.progress * 0.9;
          const [lon1, lat1] = interpolateGreatCircle(
            fromSpec.lat,
            fromSpec.lon,
            toSpec.lat,
            toSpec.lon,
            clampedFrac
          );
          const [lon2, lat2] = interpolateGreatCircle(
            fromSpec.lat,
            fromSpec.lon,
            toSpec.lat,
            toSpec.lon,
            Math.min(1, clampedFrac + 0.014)
          );

          const [px, py] = project(lon1, lat1, t);
          const [nx, ny] = project(lon2, lat2, t);
          const heading = Math.atan2(ny - py, nx - px);

          drawMinimalistPlane(
            ctx,
            px,
            py,
            heading,
            snap.category,
            snap.silhouetteScale,
            planeFill
          );

          planeHits.push({
            x: px,
            y: py,
            routeId: snap.routeId,
            aircraftId: snap.aircraftId,
          });
        } else {
          // Brief turnaround pause: subtly parked on the airport apron pointing toward the next leg
          const apSpec = AIRPORTS_BY_CODE[snap.airportCode ?? snap.fromCode];
          const nextSpec = AIRPORTS_BY_CODE[snap.toCode];
          if (!apSpec || !nextSpec) continue;

          const [ax, ay] = project(apSpec.lon, apSpec.lat, t);
          const [nLon, nLat] = interpolateGreatCircle(
            apSpec.lat,
            apSpec.lon,
            nextSpec.lat,
            nextSpec.lon,
            0.06
          );
          const [nx, ny] = project(nLon, nLat, t);
          const heading = Math.atan2(ny - ay, nx - ax);

          const parkDist = 10.5;
          const px = ax + Math.cos(heading) * parkDist;
          const py = ay + Math.sin(heading) * parkDist;

          ctx.save();
          // Subtle turnaround pulse ring
          ctx.beginPath();
          ctx.arc(px, py, 6.2 + pulsePhase * 2.8, 0, Math.PI * 2);
          ctx.strokeStyle =
            focusedAcId === snap.aircraftId || isRouteSelected
              ? `rgba(196, 83, 53, ${(1 - pulsePhase) * 0.55})`
              : `rgba(44, 110, 127, ${(1 - pulsePhase) * 0.45})`;
          ctx.lineWidth = 1.25;
          ctx.stroke();

          ctx.globalAlpha = 0.88;
          drawMinimalistPlane(
            ctx,
            px,
            py,
            heading,
            snap.category,
            snap.silhouetteScale * 0.86,
            planeFill
          );
          ctx.restore();

          planeHits.push({
            x: px,
            y: py,
            routeId: snap.routeId,
            aircraftId: snap.aircraftId,
          });
        }
      }
      planeHitsRef.current = planeHits;
      const renderedCountStr = String(planeHits.length);
      if (canvas.dataset.renderedAircraftCount !== renderedCountStr) {
        canvas.dataset.renderedAircraftCount = renderedCountStr;
      }

      // 8c. Edge-of-Map Directional Markers for active APAC flights when viewing ANZ
      const edgeHits: EdgeMarkerHitBox[] = [];
      if (curViewMode === 'anz') {
        const marginLeft = 48;
        const marginRight = width - 48;
        const marginTop = 94;
        const marginBottom = height - 96;

        const isInside = (px: number, py: number) =>
          px >= marginLeft &&
          px <= marginRight &&
          py >= marginTop &&
          py <= marginBottom;

        for (const route of st.routes) {
          const fromIsApac = APAC_GATEWAY_CODES.has(route.from);
          const toIsApac = APAC_GATEWAY_CODES.has(route.to);
          if (fromIsApac === toIsApac) continue;

          const anzCode = fromIsApac ? route.to : route.from;
          const apacCode = fromIsApac ? route.from : route.to;
          const anzSpec = AIRPORTS_BY_CODE[anzCode];
          const apacSpec = AIRPORTS_BY_CODE[apacCode];
          if (!anzSpec || !apacSpec) continue;

          const [gx, gy] = project(apacSpec.lon, apacSpec.lat, t);
          if (isInside(gx, gy)) continue;

          const pts = sampleGreatCircleScreen(
            anzSpec.lat,
            anzSpec.lon,
            apacSpec.lat,
            apacSpec.lon,
            t,
            40
          );

          // Find first segment exiting the inner screen box
          let exitX = Math.max(marginLeft, Math.min(marginRight, gx));
          let exitY = Math.max(marginTop, Math.min(marginBottom, gy));
          let dirAngle = Math.atan2(gy - pts[0][1], gx - pts[0][0]);

          for (let i = 1; i < pts.length; i++) {
            const [x1, y1] = pts[i - 1];
            const [x2, y2] = pts[i];
            if (isInside(x1, y1) && !isInside(x2, y2)) {
              const dx = x2 - x1;
              const dy = y2 - y1;
              let bestT = 1;
              if (dx !== 0) {
                const tx =
                  dx > 0 ? (marginRight - x1) / dx : (marginLeft - x1) / dx;
                if (tx >= 0 && tx < bestT) bestT = tx;
              }
              if (dy !== 0) {
                const ty =
                  dy > 0 ? (marginBottom - y1) / dy : (marginTop - y1) / dy;
                if (ty >= 0 && ty < bestT) bestT = ty;
              }
              exitX = x1 + dx * bestT;
              exitY = y1 + dy * bestT;
              dirAngle = Math.atan2(dy, dx);
              break;
            }
          }

          const arrowChar =
            dirAngle < -2.35 || dirAngle > 2.35
              ? '←'
              : dirAngle < -0.78
              ? dirAngle < -1.9
                ? '↖'
                : dirAngle > -1.25
                ? '↗'
                : '↑'
              : dirAngle < 0.78
              ? '→'
              : '↘';
          const hasFlyingPlane = route.activeAircraftCount > 0;
          const label = `${arrowChar} ${apacCode}`;

          ctx.save();
          ctx.font = '700 10px "IBM Plex Mono", monospace';
          const tw = ctx.measureText(label).width;
          const pw = tw + (hasFlyingPlane ? 22 : 14);
          const ph = 20;
          const minEdgeY = width <= 768 ? 102 : 76;
          const bx = Math.max(10, Math.min(width - pw - 10, exitX - pw / 2));
          const by = Math.max(minEdgeY, Math.min(height - ph - 74, exitY - ph / 2));

          drawRoundedRect(ctx, bx, by, pw, ph, 6);
          ctx.fillStyle = hasFlyingPlane ? '#1E2226' : '#FBF9F3';
          ctx.fill();
          ctx.strokeStyle = hasFlyingPlane ? COLORS.brass : COLORS.ink;
          ctx.lineWidth = 1.25;
          ctx.stroke();

          if (hasFlyingPlane) {
            ctx.beginPath();
            ctx.arc(bx + 9, by + ph / 2, 3, 0, Math.PI * 2);
            ctx.fillStyle = COLORS.brass;
            ctx.fill();
          }

          ctx.fillStyle = hasFlyingPlane ? '#F7F4EC' : COLORS.ink;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, bx + (hasFlyingPlane ? 16 : 7), by + ph / 2 + 0.5);
          ctx.restore();

          edgeHits.push({
            x: bx,
            y: by,
            w: pw,
            h: ph,
            routeId: route.id,
            gatewayCode: apacCode,
          });
        }
      }
      edgeHitsRef.current = edgeHits;

      // 9. Minimalist Cartographic Compass & Scale Bar (Bottom-Right when no inspector, else subtle top-left below bar)
      ctx.save();
      const compX = 36;
      const compY = 98;
      ctx.strokeStyle = 'rgba(30, 34, 38, 0.35)';
      ctx.fillStyle = 'rgba(30, 34, 38, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(compX, compY, 13, 0, Math.PI * 2);
      ctx.stroke();
      // North arrow
      ctx.beginPath();
      ctx.moveTo(compX, compY - 10);
      ctx.lineTo(compX + 3, compY + 2);
      ctx.lineTo(compX, compY - 1);
      ctx.lineTo(compX - 3, compY + 2);
      ctx.closePath();
      ctx.fill();
      ctx.font = '600 8.5px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('N', compX, compY - 16);

      // Scale bar (1,000 km in ANZ, 2,000 km in APAC)
      const scaleKm = curViewMode === 'apac' ? 2000 : 1000;
      const refScaleLat = curViewMode === 'apac' ? -8.0 : -30.5;
      const [sx1] = project(130, refScaleLat, t);
      const [sx2] = project(
        130 + scaleKm / (111.32 * Math.cos((refScaleLat * Math.PI) / 180)),
        refScaleLat,
        t
      );
      const barPx = Math.max(40, Math.min(180, sx2 - sx1));
      const scaleX = 66;
      const scaleY = 102;
      ctx.strokeStyle = 'rgba(30, 34, 38, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(scaleX, scaleY - 3);
      ctx.lineTo(scaleX, scaleY);
      ctx.lineTo(scaleX + barPx, scaleY);
      ctx.lineTo(scaleX + barPx, scaleY - 3);
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.fillText(`${scaleKm.toLocaleString()} KM`, scaleX, scaleY - 7);
      ctx.restore();

      rafId = requestAnimationFrame(render);
    };

    const preventTouchScroll = (ev: TouchEvent) => {
      ev.preventDefault();
    };
    canvas.addEventListener('touchmove', preventTouchScroll, { passive: false });

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('touchmove', preventTouchScroll);
    };
  }, []);

  // Multi-touch pointer tracking for native two-finger pinch-zoom on mobile
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{
    dist: number;
    midX: number;
    midY: number;
    zoom: number;
    panX: number;
    panY: number;
  } | null>(null);

  const resetDrag = () => {
    dragRef.current = {
      mode: 'none',
      originCode: null,
      startX: 0,
      startY: 0,
      currX: 0,
      currY: 0,
      moved: false,
      snapTargetCode: null,
      panStart: { ...panRef.current },
    };
  };

  // Hit-testing helpers (generous radii for touch fingers)
  const findAirportAt = (
    px: number,
    py: number,
    radius = 19,
    unlockedOnly = false
  ): string | null => {
    const t = transformRef.current;
    const curView = viewModeRef.current;
    const unlocked = stateRef.current.apacUnlocked;
    let best: string | null = null;
    let bestDist = radius;
    for (const spec of AIRPORTS) {
      if (curView === 'anz' && spec.isApacGateway) continue;
      if (unlockedOnly && spec.isApacGateway && !unlocked) continue;
      const [ax, ay] = project(spec.lon, spec.lat, t);
      const d = Math.hypot(px - ax, py - ay);
      if (d < bestDist) {
        bestDist = d;
        best = spec.code;
      }
    }
    return best;
  };

  const findEdgeMarkerAt = (px: number, py: number): EdgeMarkerHitBox | null => {
    for (const hit of edgeHitsRef.current) {
      if (
        px >= hit.x - 4 &&
        px <= hit.x + hit.w + 4 &&
        py >= hit.y - 4 &&
        py <= hit.y + hit.h + 4
      ) {
        return hit;
      }
    }
    return null;
  };

  const findPlaneAt = (px: number, py: number, radius = 14): PlaneHitBox | null => {
    for (const hit of planeHitsRef.current) {
      if (Math.hypot(px - hit.x, py - hit.y) <= radius) {
        return hit;
      }
    }
    return null;
  };

  const findRouteAt = (px: number, py: number, radius = 11): string | null => {
    const t = transformRef.current;
    let best: string | null = null;
    let bestDist = radius;
    for (const route of stateRef.current.routes) {
      const a = AIRPORTS_BY_CODE[route.from];
      const b = AIRPORTS_BY_CODE[route.to];
      if (!a || !b) continue;
      const pts = sampleGreatCircleScreen(a.lat, a.lon, b.lat, b.lon, t, 28);
      const d = distanceToPolyline(px, py, pts);
      if (d < bestDist) {
        bestDist = d;
        best = route.id;
      }
    }
    return best;
  };

  const getPointerXY = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!stateRef.current.started) return;
    const { x, y } = getPointerXY(e);
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x, y });

    // If a second finger touches down, transition cleanly into two-finger pinch/pan
    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = {
        dist: Math.max(10, dist),
        midX: (pts[0].x + pts[1].x) / 2,
        midY: (pts[0].y + pts[1].y) / 2,
        zoom: zoomRef.current,
        panX: panRef.current.x,
        panY: panRef.current.y,
      };
      resetDrag();
      return;
    }

    if (activePointersRef.current.size > 2) return;

    // Tapping an APAC edge-of-map directional marker switches to APAC view and inspects the route
    const edgeHit = findEdgeMarkerAt(x, y);
    if (edgeHit) {
      onSwitchViewMode('apac');
      onSelect({ type: 'route', id: edgeHit.routeId });
      return;
    }

    const isTouch = e.pointerType === 'touch';
    const airportCode = findAirportAt(x, y, isTouch ? 30 : 20);
    if (airportCode) {
      const apSpec = AIRPORTS_BY_CODE[airportCode];
      if (apSpec?.isApacGateway && !stateRef.current.apacUnlocked) {
        onSelect({ type: 'airport', code: airportCode });
        return;
      }
      dragRef.current = {
        mode: 'route',
        originCode: airportCode,
        startX: x,
        startY: y,
        currX: x,
        currY: y,
        moved: false,
        snapTargetCode: null,
        panStart: { ...panRef.current },
      };
      return;
    }

    // Check plane or route before falling back to map pan
    const plane = findPlaneAt(x, y, isTouch ? 22 : 14);
    if (plane) {
      onSelect({ type: 'route', id: plane.routeId });
      return;
    }

    const routeId = findRouteAt(x, y, isTouch ? 18 : 11);
    if (routeId) {
      onSelect({ type: 'route', id: routeId });
      return;
    }

    dragRef.current = {
      mode: 'pan',
      originCode: null,
      startX: x,
      startY: y,
      currX: x,
      currY: y,
      moved: false,
      snapTargetCode: null,
      panStart: { ...panRef.current },
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = getPointerXY(e);

    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x, y });
    }

    // Handle active two-finger pinch-zoom + pan
    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const ps = pinchStartRef.current;

      const nextZoom = Math.max(
        0.85,
        Math.min(2.8, Number((ps.zoom * (dist / ps.dist)).toFixed(2)))
      );
      onZoomChange(nextZoom);
      onPanChange({
        x: Math.max(-520, Math.min(520, ps.panX + (midX - ps.midX))),
        y: Math.max(-360, Math.min(360, ps.panY + (midY - ps.midY))),
      });
      return;
    }

    const drag = dragRef.current;
    const isTouch = e.pointerType === 'touch';

    if (drag.mode === 'route') {
      drag.currX = x;
      drag.currY = y;
      if (Math.hypot(x - drag.startX, y - drag.startY) > (isTouch ? 10 : 7)) {
        drag.moved = true;
      }
      const target = findAirportAt(x, y, isTouch ? 36 : 26, true);
      drag.snapTargetCode = target && target !== drag.originCode ? target : null;
      e.currentTarget.style.cursor = drag.snapTargetCode ? 'crosshair' : 'grabbing';
      return;
    }

    if (drag.mode === 'pan') {
      const dx = x - drag.startX;
      const dy = y - drag.startY;
      if (Math.hypot(dx, dy) > 5) {
        drag.moved = true;
      }
      if (drag.moved) {
        onPanChange({
          x: Math.max(-520, Math.min(520, drag.panStart.x + dx)),
          y: Math.max(-360, Math.min(360, drag.panStart.y + dy)),
        });
        e.currentTarget.style.cursor = 'grabbing';
      }
      return;
    }

    // Hover detection (desktop mouse/pen only)
    if (isTouch) return;

    const ap = findAirportAt(x, y, 20);
    hoverAirportRef.current = ap;
    if (ap) {
      hoverRouteRef.current = null;
      e.currentTarget.style.cursor = 'pointer';
      return;
    }

    const plane = findPlaneAt(x, y);
    if (plane) {
      hoverRouteRef.current = plane.routeId;
      e.currentTarget.style.cursor = 'pointer';
      return;
    }

    const rt = findRouteAt(x, y);
    hoverRouteRef.current = rt;
    e.currentTarget.style.cursor = rt ? 'pointer' : 'grab';
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasPinching = pinchStartRef.current !== null;
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }

    const drag = dragRef.current;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (!wasPinching) {
      if (drag.mode === 'route' && drag.originCode) {
        if (drag.moved && drag.snapTargetCode) {
          onCreateRoute(drag.originCode, drag.snapTargetCode);
        } else if (!drag.moved) {
          onSelect({ type: 'airport', code: drag.originCode });
        }
      } else if (drag.mode === 'pan' && !drag.moved) {
        onSelect(null);
      }
    }

    resetDrag();
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    resetDrag();
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!stateRef.current.started) return;
    const delta = e.deltaY > 0 ? -0.14 : 0.14;
    const next = Math.max(0.85, Math.min(2.6, Number((zoomRef.current + delta).toFixed(2))));
    onZoomChange(next);
  };

  return (
    <div className="map-stage">
      <canvas
        ref={canvasRef}
        id="anz-map-canvas"
        className="map-canvas"
        style={{ touchAction: 'none' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onWheel={handleWheel}
        aria-label="Australia and New Zealand interactive aviation map"
      />
    </div>
  );
}
