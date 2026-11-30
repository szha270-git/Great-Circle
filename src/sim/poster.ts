import {
  ALL_COASTLINES,
  ANZ_COASTLINES,
  GLOBAL_COASTLINES,
  NORTHERN_AIRSPACE_POLYGON,
} from '../data/coastlines';
import {
  AIRPORTS,
  AIRPORTS_BY_CODE,
  APAC_GATEWAY_CODES,
  GAME_MODE_CONFIG,
  GLOBAL_GATEWAY_CODES,
  formatMoneyCompact,
} from './catalog';
import {
  createMapTransform,
  project,
  sampleRoutePathScreen,
} from './geo';
import {
  GLOBE_COLORS,
  getNetworkGlobeCenter,
  renderMattePaperGlobe,
} from './globeRender';
import {
  CITY_STAMPS,
  STAMP_INK_FINISHES,
} from './logbook';
import type { LogbookState, StampInkFinish } from './logbook';
import { formatBoardDate } from './simulation';
import type { GameState, MapViewMode } from '../types/game';

export type PosterArtworkMode = 'globe' | 'flat';

export interface DispatchPosterOptions {
  artwork: PosterArtworkMode;
  activeViewMode: MapViewMode;
  differentiateWithoutColour?: boolean;
  simClock?: number;
}

export const POSTER_WIDTH = 1080;
export const POSTER_HEIGHT = 1350;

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

function resolvePosterFlatScope(
  state: GameState,
  activeViewMode: MapViewMode
): 'anz' | 'apac' | 'global' {
  if (activeViewMode !== 'globe') return activeViewMode;
  const hasGlobalRoute = state.routes.some(
    (r) => GLOBAL_GATEWAY_CODES.has(r.from) || GLOBAL_GATEWAY_CODES.has(r.to)
  );
  if (hasGlobalRoute || state.globalUnlocked) return 'global';
  const hasApacRoute = state.routes.some(
    (r) => APAC_GATEWAY_CODES.has(r.from) || APAC_GATEWAY_CODES.has(r.to)
  );
  if (hasApacRoute || state.apacUnlocked) return 'apac';
  return 'anz';
}

function renderFlatMapPlate(
  ctx: CanvasRenderingContext2D,
  plateX: number,
  plateY: number,
  plateW: number,
  plateH: number,
  state: GameState,
  scope: 'anz' | 'apac' | 'global',
  diffColor: boolean
) {
  ctx.save();
  drawRoundedRect(ctx, plateX, plateY, plateW, plateH, 10);
  ctx.clip();

  ctx.fillStyle = '#F4F0E5';
  ctx.fillRect(plateX, plateY, plateW, plateH);

  ctx.translate(plateX, plateY);
  const t = createMapTransform(plateW, plateH, 1, 0, 0, scope);

  // Subtle graticule
  ctx.strokeStyle = 'rgba(30, 34, 38, 0.065)';
  ctx.lineWidth = 1;
  const lons =
    scope === 'global'
      ? [0, 30, 60, 90, 120, 150, 180, -150, -120, -90, -60]
      : scope === 'apac'
      ? [100, 120, 140, 160, 180]
      : [115, 125, 135, 145, 155, 165, 175];
  for (const lon of lons) {
    const [x1, y1] = project(lon, scope === 'global' ? 74 : scope === 'apac' ? 42 : -8, t);
    const [x2, y2] = project(lon, -50, t);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  const lats =
    scope === 'global'
      ? [60, 30, 0, -30]
      : scope === 'apac'
      ? [30, 15, 0, -15, -30, -45]
      : [-15, -25, -35, -45];
  for (const lat of lats) {
    const [, y] = project(130, lat, t);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(plateW, y);
    ctx.stroke();
  }

  // Vector coastlines
  const polys =
    scope === 'global'
      ? GLOBAL_COASTLINES
      : scope === 'apac'
      ? ALL_COASTLINES
      : ANZ_COASTLINES;

  ctx.fillStyle = '#E8E1D0';
  ctx.strokeStyle = '#1E2226';
  ctx.lineWidth = scope === 'global' ? 1.25 : 1.7;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const poly of polys) {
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

  // Northern Airspace NOTAM zone in Global view
  if (scope === 'global') {
    const notamPath = new Path2D();
    NORTHERN_AIRSPACE_POLYGON.forEach(([lon, lat], idx) => {
      const [x, y] = project(lon, lat, t);
      if (idx === 0) notamPath.moveTo(x, y);
      else notamPath.lineTo(x, y);
    });
    notamPath.closePath();
    ctx.fillStyle =
      state.northernAirspacePolicy === 'avoid'
        ? 'rgba(184, 50, 39, 0.09)'
        : 'rgba(212, 138, 41, 0.09)';
    ctx.fill(notamPath);
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = 'rgba(184, 50, 39, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.stroke(notamPath);
    ctx.setLineDash([]);
  }

  // Player routes
  for (const route of state.routes) {
    const a = AIRPORTS_BY_CODE[route.from];
    const b = AIRPORTS_BY_CODE[route.to];
    if (!a || !b) continue;
    const useDetour = Boolean(
      route.crossesNorthernAirspace && state.northernAirspacePolicy === 'avoid'
    );
    const pts = sampleRoutePathScreen(a.lat, a.lon, b.lat, b.lon, t, useDetour, 44);
    ctx.beginPath();
    pts.forEach(([x, y], idx) => {
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.lineCap = 'round';
    if (route.aircraftIds.length === 0) {
      ctx.setLineDash([7, 6]);
      ctx.strokeStyle = '#7A828A';
      ctx.lineWidth = 2.2;
      ctx.stroke();
    } else if (diffColor) {
      ctx.setLineDash([]);
      ctx.strokeStyle = '#1E2226';
      ctx.lineWidth = 5.2;
      ctx.stroke();
      ctx.strokeStyle = '#2C6E7F';
      ctx.lineWidth = 2.6;
      ctx.stroke();
    } else {
      ctx.setLineDash([]);
      ctx.strokeStyle = '#2C6E7F';
      ctx.lineWidth = 3.2;
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // Fifth-freedom tag arcs
  const routeById = Object.fromEntries(state.routes.map((r) => [r.id, r]));
  for (const ts of state.tagServices) {
    const oSpec = AIRPORTS_BY_CODE[ts.originCode];
    const sSpec = AIRPORTS_BY_CODE[ts.stopoverCode];
    const gSpec = AIRPORTS_BY_CODE[ts.gatewayCode];
    if (!oSpec || !sSpec || !gSpec) continue;
    const leg1 = routeById[ts.leg1RouteId];
    const leg2 = routeById[ts.leg2RouteId];
    const pts1 = sampleRoutePathScreen(
      oSpec.lat,
      oSpec.lon,
      sSpec.lat,
      sSpec.lon,
      t,
      Boolean(leg1?.crossesNorthernAirspace && state.northernAirspacePolicy === 'avoid'),
      34
    );
    const pts2 = sampleRoutePathScreen(
      sSpec.lat,
      sSpec.lon,
      gSpec.lat,
      gSpec.lon,
      t,
      Boolean(leg2?.crossesNorthernAirspace && state.northernAirspacePolicy === 'avoid'),
      34
    );
    ctx.beginPath();
    pts1.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    pts2.forEach(([x, y], idx) => (idx > 0 ? ctx.lineTo(x, y) : undefined));
    ctx.strokeStyle = '#B5893A';
    ctx.lineWidth = 5.2;
    ctx.stroke();
    ctx.strokeStyle = '#F7F4EC';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Airports & labels
  for (const spec of AIRPORTS) {
    if (scope === 'anz' && (spec.isApacGateway || spec.isGlobalGateway)) continue;
    if (scope === 'apac' && spec.isGlobalGateway) continue;

    const ap = state.airports[spec.code];
    const [x, y] = project(spec.lon, spec.lat, t);
    const isHub = ap?.isHub ?? false;
    const isConnected = ap?.isConnected ?? false;
    const isGateway = Boolean(spec.isApacGateway || spec.isGlobalGateway);

    if (isHub) {
      ctx.beginPath();
      ctx.arc(x, y, 16, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(44, 110, 127, 0.32)';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(x, y, 9.5, 0, Math.PI * 2);
      ctx.fillStyle = '#F7F4EC';
      ctx.fill();
      ctx.strokeStyle = '#1E2226';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(x, y, 4.6, 0, Math.PI * 2);
      ctx.fillStyle = ap?.isPrimaryHub ? '#2C6E7F' : '#B5893A';
      ctx.fill();
    } else if (isConnected) {
      ctx.beginPath();
      ctx.arc(x, y, 6.8, 0, Math.PI * 2);
      ctx.fillStyle = '#1E2226';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, Math.PI * 2);
      ctx.fillStyle = '#F7F4EC';
      ctx.fill();
    } else if (scope === 'anz' || isGateway) {
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#F7F4EC';
      ctx.fill();
      ctx.strokeStyle = isGateway ? '#B5893A' : 'rgba(30, 34, 38, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    if (isHub || isConnected || (scope === 'anz' && spec.basePopulation > 350_000) || (scope === 'global' && isGateway)) {
      const [ox, oy] = spec.labelOffset;
      const lx = x + ox * 1.15;
      const ly = y + oy * 1.15;
      ctx.font = `${isHub || isConnected ? 700 : 600} ${scope === 'global' ? 11.5 : 13}px "IBM Plex Mono", monospace`;
      ctx.textAlign = ox < 0 ? 'right' : ox === 0 ? 'center' : 'left';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.8;
      ctx.strokeStyle = '#F4F0E5';
      ctx.strokeText(spec.code, lx, ly);
      ctx.fillStyle = isHub || isConnected ? '#1E2226' : '#586068';
      ctx.fillText(spec.code, lx, ly);
    }
  }

  ctx.restore();
}

function drawPassportStampOnCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  code: string,
  city: string,
  motif: string,
  finish: StampInkFinish,
  isPinned: boolean
) {
  const ink = STAMP_INK_FINISHES[finish] ?? STAMP_INK_FINISHES.charcoal;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(isPinned ? -0.05 : 0.03);

  // Soft ink pad halo
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = ink.bgTint;
  ctx.fill();

  // Outer dashed passport ring
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.strokeStyle = ink.color;
  ctx.lineWidth = 3.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, radius - 6, 0, Math.PI * 2);
  ctx.setLineDash([3, 3]);
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.setLineDash([]);

  // Top curved-style caption & IATA centrepiece
  ctx.fillStyle = ink.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = '600 10px "IBM Plex Mono", monospace';
  ctx.fillText(city.toUpperCase(), 0, -24, radius * 1.42);

  ctx.font = '700 25px "IBM Plex Mono", monospace';
  ctx.fillText(code, 0, 1);

  ctx.font = '600 8.5px "DM Sans", sans-serif';
  ctx.fillText(motif.toUpperCase(), 0, 24, radius * 1.44);

  if (isPinned) {
    drawRoundedRect(ctx, -20, -radius - 11, 40, 18, 4);
    ctx.fillStyle = ink.color;
    ctx.fill();
    ctx.fillStyle = '#F7F4EC';
    ctx.font = '700 9.5px "IBM Plex Mono", monospace';
    ctx.fillText('PIN', 0, -radius - 1.5);
  }

  ctx.restore();
}

/**
 * Generates a high-DPI 1080x1350 (4:5 portrait) archival Airline Dispatch Poster PNG data URL.
 */
export function generateDispatchPoster(
  state: GameState,
  logbook: LogbookState,
  options: DispatchPosterOptions
): string {
  const canvas = document.createElement('canvas');
  canvas.width = POSTER_WIDTH;
  canvas.height = POSTER_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const W = POSTER_WIDTH;
  const H = POSTER_HEIGHT;

  // 1. Matte Archival Cotton-Paper Background
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#FAF7F0');
  bgGrad.addColorStop(1, '#F2EDE0');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Double Ruled Archival Print Border & Registration Ticks
  ctx.strokeStyle = '#1E2226';
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, W - 48, H - 48);

  ctx.strokeStyle = 'rgba(181, 137, 58, 0.65)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(33, 33, W - 66, H - 66);

  // Corner brass registration crosshairs
  const corners: [number, number][] = [
    [24, 24],
    [W - 24, 24],
    [24, H - 24],
    [W - 24, H - 24],
  ];
  ctx.strokeStyle = '#1E2226';
  ctx.lineWidth = 1.6;
  for (const [cx, cy] of corners) {
    const sx = cx < W / 2 ? 1 : -1;
    const sy = cy < H / 2 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(cx + sx * 16, cy + sy * 16);
    ctx.lineTo(cx + sx * 26, cy + sy * 16);
    ctx.moveTo(cx + sx * 16, cy + sy * 16);
    ctx.lineTo(cx + sx * 16, cy + sy * 26);
    ctx.stroke();
  }

  // 2. Archival Dispatch Header Plate
  const padX = 56;
  const hubSpec = AIRPORTS_BY_CODE[state.startingHubCode];
  const modeCfg = GAME_MODE_CONFIG[state.gameMode];
  const dateLabel = formatBoardDate(state.year, state.month, state.day);

  ctx.fillStyle = '#7A828A';
  ctx.font = '600 13px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('OFFICIAL NETWORK DISPATCH · FLIGHT OPERATIONS RECORD', padX, 58);

  ctx.fillStyle = '#1E2226';
  ctx.font = '700 44px "DM Sans", -apple-system, sans-serif';
  ctx.fillText(state.airlineName.toUpperCase().slice(0, 22), padX, 82);

  // Hub & Mode Pill Row
  const hubText = `BASE HUB · ${state.startingHubCode} ${hubSpec ? hubSpec.name.toUpperCase() : ''}`;
  ctx.font = '600 16px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#555C63';
  ctx.fillText(hubText, padX, 142);
  const hubTextW = ctx.measureText(hubText).width;

  const modePillText = `${modeCfg.label.toUpperCase()} MODE`;
  ctx.font = '700 13px "IBM Plex Mono", monospace';
  const modeW = ctx.measureText(modePillText).width + 24;
  const pillX = Math.min(W - padX - modeW, padX + hubTextW + 18);
  drawRoundedRect(ctx, pillX, 138, modeW, 27, 6);
  ctx.fillStyle =
    state.gameMode === 'rush'
      ? '#C45335'
      : state.gameMode === 'sandbox'
      ? '#367A58'
      : '#2C6E7F';
  ctx.fill();
  ctx.fillStyle = '#F7F4EC';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(modePillText, pillX + modeW / 2, 152);

  // Right Date & Scope Stamp
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#1E2226';
  ctx.font = '700 24px "IBM Plex Mono", monospace';
  ctx.fillText(dateLabel, W - padX, 88);

  const scopeBadge = state.globalUnlocked
    ? 'GLOBAL INTERCONTINENTAL'
    : state.apacUnlocked
    ? 'ASIA-PACIFIC NETWORK'
    : 'ANZ REGIONAL NETWORK';
  ctx.fillStyle = '#B5893A';
  ctx.font = '600 13.5px "IBM Plex Mono", monospace';
  ctx.fillText(
    `YEAR ${Math.max(1, state.year - 2025)} · DAY ${state.totalDays + 1} · ${scopeBadge}`,
    W - padX,
    124
  );

  // Rule below header
  ctx.strokeStyle = 'rgba(30, 34, 38, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, 184);
  ctx.lineTo(W - padX, 184);
  ctx.stroke();

  // 3. Centrepiece Network Map Plate (Globe or Flat Map)
  const plateX = padX;
  const plateY = 204;
  const plateW = W - padX * 2;
  const plateH = 696;

  drawRoundedRect(ctx, plateX, plateY, plateW, plateH, 10);
  ctx.fillStyle = '#F3EFE3';
  ctx.fill();

  if (options.artwork === 'globe') {
    const center = getNetworkGlobeCenter(state);
    ctx.save();
    drawRoundedRect(ctx, plateX, plateY, plateW, plateH, 10);
    ctx.clip();

    // Subtle matte archival studio backdrop behind sphere
    const plateBg = ctx.createRadialGradient(
      plateX + plateW / 2,
      plateY + plateH / 2,
      80,
      plateX + plateW / 2,
      plateY + plateH / 2,
      plateW * 0.62
    );
    plateBg.addColorStop(0, '#FBF8F0');
    plateBg.addColorStop(1, '#EBE4D4');
    ctx.fillStyle = plateBg;
    ctx.fillRect(plateX, plateY, plateW, plateH);

    renderMattePaperGlobe(ctx, {
      state,
      globe: {
        width: plateW,
        height: plateH,
        cx: plateX + plateW / 2,
        cy: plateY + plateH / 2,
        radius: Math.min(plateW, plateH) * 0.435,
        centerLon: center.lon,
        centerLat: center.lat,
        zoom: 1,
      },
      simClock: options.simClock ?? 1.4,
      ts: 0,
      showRivals: false,
      differentiateWithoutColour: Boolean(options.differentiateWithoutColour),
      reduceMotion: true,
      posterMode: true,
    });
    ctx.restore();
  } else {
    const scope = resolvePosterFlatScope(state, options.activeViewMode);
    renderFlatMapPlate(
      ctx,
      plateX,
      plateY,
      plateW,
      plateH,
      state,
      scope,
      Boolean(options.differentiateWithoutColour)
    );
  }

  // Crisp ink border around map plate + archival caption pill
  drawRoundedRect(ctx, plateX, plateY, plateW, plateH, 10);
  ctx.strokeStyle = 'rgba(30, 34, 38, 0.34)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  const plateTag =
    options.artwork === 'globe'
      ? 'ORTHOGRAPHIC 3D GLOBE · SOLAR TERMINATOR'
      : `ARCHIVAL ROUTE CHART · ${resolvePosterFlatScope(state, options.activeViewMode).toUpperCase()}`;
  ctx.font = '600 12px "IBM Plex Mono", monospace';
  const tagW = ctx.measureText(plateTag).width + 22;
  drawRoundedRect(ctx, plateX + 16, plateY + 14, tagW, 26, 5);
  ctx.fillStyle = 'rgba(251, 249, 243, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(30, 34, 38, 0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#555C63';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(plateTag, plateX + 27, plateY + 27);

  // 4. Compact Split-Flap Telemetry Strip
  const stripX = padX;
  const stripY = 924;
  const stripW = W - padX * 2;
  const stripH = 128;

  drawRoundedRect(ctx, stripX, stripY, stripW, stripH, 10);
  ctx.fillStyle = '#1A1D20';
  ctx.fill();
  ctx.strokeStyle = '#2F343A';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Brass top trim inside split-flap board
  ctx.fillStyle = '#B5893A';
  ctx.fillRect(stripX + 12, stripY + 2, stripW - 24, 3);

  const totalDailyPax = state.routes.reduce(
    (sum, r) => sum + Math.round(r.passengersCarried),
    0
  );
  const netToneColor =
    state.dailyNetProfit > 0
      ? '#7FD4A4'
      : state.dailyNetProfit < 0
      ? '#F08870'
      : '#F4EFE3';
  const repColor =
    state.reputation >= 75
      ? '#7FD4A4'
      : state.reputation >= 52
      ? '#F0BC68'
      : '#F08870';

  const tiles: { label: string; value: string; color: string }[] = [
    { label: 'FLEET', value: String(state.fleet.length), color: '#F4EFE3' },
    { label: 'ROUTES', value: String(state.routes.length), color: '#F4EFE3' },
    {
      label: 'DAILY NET',
      value: formatMoneyCompact(state.dailyNetProfit, true),
      color: netToneColor,
    },
    { label: 'REPUTATION', value: `${Math.round(state.reputation)}%`, color: repColor },
    { label: 'PAX / DAY', value: totalDailyPax.toLocaleString(), color: '#F0BC68' },
  ];

  const tileGap = 14;
  const tileW = (stripW - 36 - tileGap * (tiles.length - 1)) / tiles.length;
  tiles.forEach((tile, i) => {
    const tx = stripX + 18 + i * (tileW + tileGap);
    ctx.fillStyle = '#9098A0';
    ctx.font = '600 12px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(tile.label, tx + tileW / 2, stripY + 18);

    const fy = stripY + 42;
    const fh = 64;
    drawRoundedRect(ctx, tx, fy, tileW, fh, 6);
    const fGrad = ctx.createLinearGradient(0, fy, 0, fy + fh);
    fGrad.addColorStop(0, '#2A2E33');
    fGrad.addColorStop(0.49, '#2A2E33');
    fGrad.addColorStop(0.5, '#111315');
    fGrad.addColorStop(0.52, '#22262B');
    fGrad.addColorStop(1, '#22262B');
    ctx.fillStyle = fGrad;
    ctx.fill();
    ctx.strokeStyle = '#383E46';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = tile.color;
    ctx.font = '700 26px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tile.value, tx + tileW / 2, fy + fh / 2 + 1);
  });

  // 5. Footer: Up to 4 Unlocked City Stamps (leading with Pinned Stamp) + GREAT CIRCLE Wordmark
  const footerY = 1094;
  const unlockedIds = Object.keys(logbook.unlockedStamps);
  const orderedStampIds: string[] = [];
  if (logbook.pinnedStampId && logbook.pinnedStampId in logbook.unlockedStamps) {
    orderedStampIds.push(logbook.pinnedStampId);
  }
  for (const id of unlockedIds) {
    if (!orderedStampIds.includes(id)) {
      orderedStampIds.push(id);
    }
    if (orderedStampIds.length >= 4) break;
  }

  if (orderedStampIds.length > 0) {
    ctx.fillStyle = '#7A828A';
    ctx.font = '600 11.5px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('PASSPORT STAMPS COLLECTED', padX, footerY - 12);

    orderedStampIds.forEach((stampId, idx) => {
      const spec = CITY_STAMPS.find((s) => s.id === stampId);
      if (!spec) return;
      const finish = logbook.unlockedStamps[stampId] ?? 'charcoal';
      drawPassportStampOnCanvas(
        ctx,
        padX + 66 + idx * 144,
        footerY + 88,
        56,
        spec.code,
        spec.city,
        spec.motif,
        finish,
        stampId === logbook.pinnedStampId
      );
    });
  } else {
    drawPassportStampOnCanvas(
      ctx,
      padX + 74,
      footerY + 84,
      58,
      state.startingHubCode,
      hubSpec?.name ?? 'Hub Base',
      'First Dispatch',
      'charcoal',
      false
    );
    ctx.fillStyle = '#555C63';
    ctx.font = '500 15px "DM Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Unlock city stamps in Flight Logbook', padX + 154, footerY + 74);
    ctx.fillStyle = '#7A828A';
    ctx.font = '600 12px "IBM Plex Mono", monospace';
    ctx.fillText('19 COLLECTIBLE PASSPORT SEALS', padX + 154, footerY + 100);
  }

  // Right Wordmark Plate
  const wmRight = W - padX;
  const wmCy = footerY + 84;
  ctx.save();
  ctx.beginPath();
  ctx.arc(wmRight - 224, wmCy, 24, 0, Math.PI * 2);
  ctx.strokeStyle = GLOBE_COLORS.brass;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(wmRight - 237, wmCy + 9);
  ctx.quadraticCurveTo(wmRight - 224, wmCy - 14, wmRight - 211, wmCy - 4);
  ctx.strokeStyle = GLOBE_COLORS.ink;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(wmRight - 237, wmCy + 9, 3.2, 0, Math.PI * 2);
  ctx.arc(wmRight - 211, wmCy - 4, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = GLOBE_COLORS.ink;
  ctx.fill();

  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1E2226';
  ctx.font = '700 24px "DM Sans", -apple-system, sans-serif';
  ctx.fillText('GREAT CIRCLE', wmRight, wmCy - 10);

  ctx.fillStyle = '#7A828A';
  ctx.font = '600 11.5px "IBM Plex Mono", monospace';
  ctx.fillText('ARCHIVAL AVIATION DISPATCH', wmRight, wmCy + 14);
  ctx.restore();

  return canvas.toDataURL('image/png');
}
