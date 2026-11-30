import {
  AIRCRAFT_BY_CODE,
  AIRPORTS,
  AIRPORTS_BY_CODE,
  APAC_GATEWAY_CODES,
  CODESHARE_PARTNERS_BY_ID,
  CODESHARE_PARTNER_BY_HUB,
  FUEL_PRICE_CONFIG,
  GAME_MODE_CONFIG,
  GLOBAL_GATEWAY_CODES,
  HAZARDS_CATALOG,
  LONG_HAUL_WIDEBODY_CODES,
  MAINTENANCE_POLICY_CONFIG,
  MONTH_NAMES,
  SERVICE_TIER_CONFIG,
  SOUTH_AMERICA_CODES,
  formatMoneyCompact,
  getAircraftBellyCargoTonnes,
  getAircraftDailyHoursLimit,
  getAircraftFuelWeight,
  getBitreBaseline,
  isRegionalStarterHub,
} from './catalog';
import { getNorthernDetourMetrics, greatCircleDistanceKm } from './geo';
import type {
  ActiveGlobalEvent,
  ActiveGlobalModifiers,
  ActiveOpsEvent,
  AircraftCategory,
  AircraftSpec,
  AirportRuntime,
  AirportSpec,
  CodeshareAgreement,
  CountryCode,
  FuelPriceTier,
  GameMode,
  GameOverInfo,
  GameState,
  GlobalEventKind,
  HazardSpec,
  MaintenancePolicy,
  NorthernAirspacePolicy,
  OpsResolutionChoice,
  OwnedAircraft,
  RivalAirline,
  RivalShareEntry,
  Route,
  ServiceTier,
  TagService,
  ToastNotice,
  UsedAircraftListing,
} from '../types/game';

export const STARTING_CASH = 15_000_000;
export const SANDBOX_STARTING_CASH = 250_000_000;
export const SANDBOX_REPLENISH_FLOOR = 25_000_000;
export const EXECUTIVE_INSOLVENCY_THRESHOLD = -250_000;
export const EXECUTIVE_INSOLVENCY_DAYS_LIMIT = 30;
export const RUSH_OVERFLOW_DAYS_TO_FAIL = 20;
export const HUB_UPGRADE_COST = 6_500_000;
export const HUB_EXTRA_SLOTS = 6;
export const GATE_SLOT_BUNDLE_SIZE = 2;
export const MAX_ROUTE_UPLIFT_MULT = 1.45; // +45% soft ceiling on stacked seasonal + hub feed + codeshare bonuses
export const NORTHERN_WAR_RISK_DAILY_PER_ROUTE = 18_000;
export const NORTHERN_PERMIT_DAILY_REP_DRAG = 0.3;

export const GULF_AIRPORT_CODES = new Set(['DXB', 'DOH']);
export const EUROPE_AIRPORT_CODES = new Set(['LHR', 'CDG', 'FRA']);
export const NORTH_AMERICA_AIRPORT_CODES = new Set(['LAX', 'SFO', 'YVR', 'JFK']);

const HOURS_EPS = 1e-4;

export function createEmptyGlobalModifiers(): ActiveGlobalModifiers {
  return {
    meNotamDays: 0,
    meNotamMode: null,
    shamalDays: 0,
    shamalMode: null,
    fuelShockDays: 0,
    fuelShockTier: null,
    fareWarDays: 0,
    fareWarMode: null,
  };
}

export function isGulfOrEuropeCorridor(a: AirportSpec, b: AirportSpec): boolean {
  if (GULF_AIRPORT_CODES.has(a.code) || GULF_AIRPORT_CODES.has(b.code)) {
    return true;
  }
  const aEu = EUROPE_AIRPORT_CODES.has(a.code);
  const bEu = EUROPE_AIRPORT_CODES.has(b.code);
  if (aEu === bEu) return false;
  const other = aEu ? b : a;
  return !NORTH_AMERICA_AIRPORT_CODES.has(other.code);
}

export function getEffectiveRouteDistanceKm(
  route: Pick<Route, 'distanceKm' | 'effectiveDistanceKm'>
): number {
  return route.effectiveDistanceKm ?? route.distanceKm;
}

export function computeRouteAirspaceDistance(
  fromSpec: AirportSpec,
  toSpec: AirportSpec,
  policy: NorthernAirspacePolicy,
  globalModifiers?: ActiveGlobalModifiers
): {
  distanceKm: number;
  effectiveDistanceKm: number;
  crossesNorthernAirspace: boolean;
  detourPct: number;
  notamDetourPct: number;
  pausedByNotam: boolean;
  warRiskSurcharge: number;
} {
  const north = getNorthernDetourMetrics(
    fromSpec.lat,
    fromSpec.lon,
    toSpec.lat,
    toSpec.lon
  );
  const detourPct =
    north.crossesNorthernAirspace && policy === 'avoid' ? north.detourPct : 0;

  const isMeAffected =
    Boolean(globalModifiers && globalModifiers.meNotamDays > 0) &&
    isGulfOrEuropeCorridor(fromSpec, toSpec);
  const pausedByNotam =
    isMeAffected && globalModifiers?.meNotamMode === 'pause';
  const notamDetourPct =
    isMeAffected && globalModifiers?.meNotamMode === 'detour' ? 16 : 0;

  const totalPct = detourPct + notamDetourPct;
  const effectiveDistanceKm =
    totalPct > 0
      ? Math.round(north.directDistanceKm * (1 + totalPct / 100))
      : north.directDistanceKm;

  const warRiskSurcharge =
    north.crossesNorthernAirspace && policy === 'permit'
      ? NORTHERN_WAR_RISK_DAILY_PER_ROUTE
      : 0;

  return {
    distanceKm: north.directDistanceKm,
    effectiveDistanceKm,
    crossesNorthernAirspace: north.crossesNorthernAirspace,
    detourPct,
    notamDetourPct,
    pausedByNotam,
    warRiskSurcharge,
  };
}

export function hasLongHaulWidebody(fleet: OwnedAircraft[]): boolean {
  return fleet.some((ac) => LONG_HAUL_WIDEBODY_CODES.has(ac.specCode));
}

export function getGateSlotUpgradeCost(airport: AirportRuntime): number {
  const base = airport.isHub ? 1_100_000 : 850_000;
  return Math.round(base * Math.pow(1.28, airport.extraSlotsPurchased));
}

export function routeKey(a: string, b: string): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

/**
 * Total daily operating hours consumed by 1 daily return flight (2 legs + 2 turnarounds),
 * respecting the route's service-tier turnaround buffer.
 * Dedicated ultra-long-haul sectors (>4,500 km, e.g. SYD–SIN on A321XLR or AKL–HND on B787-9)
 * cap a single daily overnight rotation to the aircraft's full daily operating window (100% util).
 */
export function getRoundTripHours(
  spec: AircraftSpec,
  distanceKm: number,
  serviceTier: ServiceTier = 'low-cost'
): number {
  const tierCfg = SERVICE_TIER_CONFIG[serviceTier];
  const effectiveTurnaround = Math.max(
    0.35,
    spec.turnaroundHours + tierCfg.turnaroundBufferHrs
  );
  const roundTripBlockHours = (2 * distanceKm) / spec.cruiseSpeedKmh;
  const roundTripTurnaroundHours = 2 * effectiveTurnaround;
  const raw = Math.round((roundTripBlockHours + roundTripTurnaroundHours) * 100) / 100;
  const maxHours = getAircraftDailyHoursLimit(spec);
  if (distanceKm > 4500 && raw > maxHours && distanceKm <= spec.maxRangeKm) {
    return maxHours;
  }
  return raw;
}

export function getAircraftDailyRoundTrips(
  spec: AircraftSpec,
  distanceKm: number,
  serviceTier: ServiceTier = 'low-cost'
): number {
  const rtHours = getRoundTripHours(spec, distanceKm, serviceTier);
  const maxHours = getAircraftDailyHoursLimit(spec);
  return Math.max(1, Math.floor((maxHours + HOURS_EPS) / rtHours));
}

export interface AircraftUtilisation {
  usedHours: number;
  maxHours: number;
  remainingHours: number;
  pct: number;
}

export function getAircraftRouteFrequency(
  ac: OwnedAircraft,
  routeId: string
): number {
  return ac.assignments.find((a) => a.routeId === routeId)?.dailyRoundTrips ?? 0;
}

export function getAircraftUsedHours(
  ac: OwnedAircraft,
  routes: Route[],
  excludeRouteId?: string
): number {
  const spec = AIRCRAFT_BY_CODE[ac.specCode];
  if (!spec) return 0;
  const routeById = new Map(routes.map((r) => [r.id, r]));
  let total = 0;
  const tagCounts = new Map<string, number>();
  for (const assignment of ac.assignments) {
    if (excludeRouteId && assignment.routeId === excludeRouteId) continue;
    const route = routeById.get(assignment.routeId);
    if (!route) continue;
    total +=
      getRoundTripHours(spec, getEffectiveRouteDistanceKm(route), route.serviceTier) *
      assignment.dailyRoundTrips;
    if (route.tagServiceId && assignment.dailyRoundTrips === 1) {
      tagCounts.set(route.tagServiceId, (tagCounts.get(route.tagServiceId) ?? 0) + 1);
    }
  }
  const hasDedicatedTagRotation =
    !excludeRouteId &&
    ac.assignments.length === 2 &&
    Array.from(tagCounts.values()).some((cnt) => cnt === 2);
  if (hasDedicatedTagRotation) {
    const maxHours = getAircraftDailyHoursLimit(spec);
    return Math.min(maxHours, Math.round(total * 100) / 100);
  }
  return Math.round(total * 100) / 100;
}

export function getAircraftUtilisation(
  ac: OwnedAircraft,
  routes: Route[]
): AircraftUtilisation {
  const spec = AIRCRAFT_BY_CODE[ac.specCode];
  const maxHours = spec ? getAircraftDailyHoursLimit(spec) : 16;
  const usedHours = getAircraftUsedHours(ac, routes);
  const remainingHours = Math.max(
    0,
    Math.round((maxHours - usedHours) * 100) / 100
  );
  const pct =
    maxHours > 0 ? Math.min(100, Math.round((usedHours / maxHours) * 100)) : 0;
  return { usedHours, maxHours, remainingHours, pct };
}

export function getMaxAdditionalRoundTrips(
  ac: OwnedAircraft,
  route: Pick<Route, 'distanceKm' | 'effectiveDistanceKm' | 'serviceTier'>,
  routes: Route[]
): number {
  const spec = AIRCRAFT_BY_CODE[ac.specCode];
  if (!spec) return 0;
  const rtHours = getRoundTripHours(
    spec,
    getEffectiveRouteDistanceKm(route),
    route.serviceTier
  );
  if (rtHours <= 0) return 0;
  const { remainingHours } = getAircraftUtilisation(ac, routes);
  return Math.floor((remainingHours + HOURS_EPS) / rtHours);
}

export interface CompatibilityResult {
  compatible: boolean;
  reason?: string;
}

export function checkAircraftRouteCompatibility(
  spec: AircraftSpec,
  from: AirportSpec,
  to: AirportSpec,
  distanceKm?: number
): CompatibilityResult {
  const dist =
    distanceKm ?? greatCircleDistanceKm(from.lat, from.lon, to.lat, to.lon);

  if (dist > spec.maxRangeKm) {
    return {
      compatible: false,
      reason: `Range ${spec.maxRangeKm.toLocaleString()} km < ${dist.toLocaleString()} km`,
    };
  }
  if (from.runwayLengthM < spec.minRunwayM) {
    return {
      compatible: false,
      reason:
        spec.minRunwayM >= 3200
          ? `Requires major hub runway (3,200m+) · ${from.code} is ${from.runwayLengthM.toLocaleString()}m`
          : `${from.code} runway ${from.runwayLengthM.toLocaleString()}m < ${spec.minRunwayM.toLocaleString()}m`,
    };
  }
  if (to.runwayLengthM < spec.minRunwayM) {
    return {
      compatible: false,
      reason:
        spec.minRunwayM >= 3200
          ? `Requires major hub runway (3,200m+) · ${to.code} is ${to.runwayLengthM.toLocaleString()}m`
          : `${to.code} runway ${to.runwayLengthM.toLocaleString()}m < ${spec.minRunwayM.toLocaleString()}m`,
    };
  }
  return { compatible: true };
}

/**
 * Returns the set of airport IATA codes served by an aircraft's active route assignments.
 */
export function getAircraftServedAirports(
  ac: OwnedAircraft,
  routes: Route[],
  excludeRouteId?: string
): Set<string> {
  const routeById = new Map(routes.map((r) => [r.id, r]));
  const airports = new Set<string>();
  for (const assignment of ac.assignments) {
    if (assignment.dailyRoundTrips <= 0) continue;
    if (excludeRouteId && assignment.routeId === excludeRouteId) continue;
    const route = routeById.get(assignment.routeId);
    if (!route) continue;
    airports.add(route.from);
    airports.add(route.to);
  }
  return airports;
}

/**
 * Formats a concise list of an aircraft's currently flown routes (e.g. "BNE–SYD").
 */
export function formatAircraftScheduleLabel(
  ac: OwnedAircraft,
  routes: Route[],
  excludeRouteId?: string
): string {
  const routeById = new Map(routes.map((r) => [r.id, r]));
  const labels: string[] = [];
  for (const assignment of ac.assignments) {
    if (assignment.dailyRoundTrips <= 0) continue;
    if (excludeRouteId && assignment.routeId === excludeRouteId) continue;
    const route = routeById.get(assignment.routeId);
    if (!route) continue;
    labels.push(`${route.from}–${route.to}`);
  }
  if (labels.length <= 2) return labels.join(', ');
  return `${labels.slice(0, 2).join(', ')} +${labels.length - 2}`;
}

function getScheduleComponents(
  assignments: OwnedAircraft['assignments'],
  routes: Route[]
): { assignment: OwnedAircraft['assignments'][number]; route: Route }[][] {
  const routeById = new Map(routes.map((r) => [r.id, r]));
  const items = assignments
    .filter((a) => a.dailyRoundTrips > 0)
    .map((assignment) => ({ assignment, route: routeById.get(assignment.routeId) }))
    .filter(
      (
        item
      ): item is {
        assignment: OwnedAircraft['assignments'][number];
        route: Route;
      } => Boolean(item.route)
    );

  if (items.length <= 1) return items.length === 1 ? [items] : [];

  const visited = new Set<number>();
  const components: {
    assignment: OwnedAircraft['assignments'][number];
    route: Route;
  }[][] = [];

  for (let i = 0; i < items.length; i++) {
    if (visited.has(i)) continue;
    const comp: typeof items = [];
    const queue = [i];
    visited.add(i);

    while (queue.length > 0) {
      const curIdx = queue.shift()!;
      const cur = items[curIdx];
      comp.push(cur);

      for (let j = 0; j < items.length; j++) {
        if (visited.has(j)) continue;
        const other = items[j];
        if (
          other.route.from === cur.route.from ||
          other.route.from === cur.route.to ||
          other.route.to === cur.route.from ||
          other.route.to === cur.route.to
        ) {
          visited.add(j);
          queue.push(j);
        }
      }
    }
    components.push(comp);
  }

  return components;
}

/**
 * Verifies that an aircraft's assigned routes form a single geographically connected schedule.
 */
export function isRouteScheduleConnected(
  assignments: OwnedAircraft['assignments'],
  routes: Route[]
): boolean {
  return getScheduleComponents(assignments, routes).length <= 1;
}

/**
 * Validates whether an aircraft can be assigned to a route without teleporting
 * across disconnected sectors.
 * - Idle aircraft (0 assigned routes) can be assigned to any route within range.
 * - Aircraft with 1+ assigned routes must share at least one airport (`from` or `to`)
 *   with the airports they already serve.
 */
export function checkAircraftRouteConnectivity(
  ac: OwnedAircraft,
  route: Pick<Route, 'id' | 'from' | 'to'>,
  routes: Route[]
): CompatibilityResult {
  if (getAircraftRouteFrequency(ac, route.id) > 0) {
    return { compatible: true };
  }

  const servedAirports = getAircraftServedAirports(ac, routes, route.id);
  if (servedAirports.size === 0) {
    return { compatible: true };
  }

  if (servedAirports.has(route.from) || servedAirports.has(route.to)) {
    return { compatible: true };
  }

  const fliesSummary = formatAircraftScheduleLabel(ac, routes, route.id);
  return {
    compatible: false,
    reason: `No shared airport (flies ${fliesSummary})`,
  };
}

/**
 * Checks whether unassigning `routeId` from `ac` would split its remaining schedule
 * into two or more disconnected islands.
 */
export function checkAircraftRouteRemoval(
  ac: OwnedAircraft,
  routeId: string,
  routes: Route[]
): { canRemove: boolean; reason?: string } {
  const remaining = ac.assignments.filter((a) => a.routeId !== routeId);
  const components = getScheduleComponents(remaining, routes);
  if (components.length <= 1) {
    return { canRemove: true };
  }
  const route = routes.find((r) => r.id === routeId);
  const islandLabels = components
    .map((comp) => comp.map((c) => `${c.route.from}–${c.route.to}`).join('/'))
    .join(' and ');
  const bridgeLabel = route ? `${route.from}⇄${route.to}` : routeId;
  return {
    canRemove: false,
    reason: `Bridge route: ${bridgeLabel} links ${islandLabels}. Unassign an outer route first.`,
  };
}

function pruneDisconnectedAssignments(
  ac: OwnedAircraft,
  routes: Route[]
): {
  assignments: OwnedAircraft['assignments'];
  droppedRoutes: Route[];
} {
  const components = getScheduleComponents(ac.assignments, routes);
  if (components.length <= 1) {
    return { assignments: ac.assignments, droppedRoutes: [] };
  }

  const sorted = [...components].sort((a, b) => {
    if (b.length !== a.length) return b.length - a.length;
    const tripsA = a.reduce((sum, item) => sum + item.assignment.dailyRoundTrips, 0);
    const tripsB = b.reduce((sum, item) => sum + item.assignment.dailyRoundTrips, 0);
    return tripsB - tripsA;
  });

  const keepSet = new Set(sorted[0].map((item) => item.assignment.routeId));
  const droppedRoutes = sorted
    .slice(1)
    .flatMap((comp) => comp.map((item) => item.route));

  return {
    assignments: ac.assignments.filter((a) => keepSet.has(a.routeId)),
    droppedRoutes,
  };
}

export interface ItineraryFlightSegment {
  kind: 'flight';
  routeId: string;
  from: string;
  to: string;
  distanceKm: number;
  durationHours: number;
  startHour: number;
  endHour: number;
  visualDurationHours: number;
  visualStartHour: number;
  visualEndHour: number;
}

export interface ItineraryTurnaroundSegment {
  kind: 'turnaround';
  airportCode: string;
  routeId: string;
  nextFrom: string;
  nextTo: string;
  durationHours: number;
  startHour: number;
  endHour: number;
  visualDurationHours: number;
  visualStartHour: number;
  visualEndHour: number;
}

export type ItinerarySegment =
  | ItineraryFlightSegment
  | ItineraryTurnaroundSegment;

export interface AircraftDailyItinerary {
  aircraftId: string;
  pivotAirport: string;
  segments: ItinerarySegment[];
  flightLegs: ItineraryFlightSegment[];
  totalDurationHours: number;
  totalVisualHours: number;
}

export interface SampledItineraryState {
  phase: 'flight' | 'turnaround';
  segment: ItinerarySegment;
  progress: number; // 0..1 within active segment
}

export interface RenderedAircraftSnapshot {
  aircraftId: string;
  specCode: string;
  category: AircraftCategory;
  silhouetteScale: number;
  routeId: string;
  phase: 'flight' | 'turnaround';
  fromCode: string;
  toCode: string;
  airportCode?: string;
  progress: number;
}

const VISUAL_HOURS_PER_SIM_SEC = 0.25;
const TURNAROUND_VISUAL_SCALE = 0.35;

/**
 * Deterministically converts an aircraft's assigned routes (and daily frequencies)
 * into a single continuous circular sequence of directional flight legs + turnarounds.
 * Every leg departs from the exact airport where the previous leg arrived.
 */
export function buildAircraftDailyItinerary(
  aircraft: OwnedAircraft,
  routes: Route[],
  airports?: Record<string, AirportRuntime>,
  tagServices?: TagService[]
): AircraftDailyItinerary {
  const spec = AIRCRAFT_BY_CODE[aircraft.specCode];
  if (!spec) {
    return {
      aircraftId: aircraft.id,
      pivotAirport: '',
      segments: [],
      flightLegs: [],
      totalDurationHours: 0,
      totalVisualHours: 0,
    };
  }

  const routeById = new Map(routes.map((r) => [r.id, r]));
  const activeEntries = aircraft.assignments
    .filter((a) => a.dailyRoundTrips > 0)
    .map((assignment) => ({
      assignment,
      route: routeById.get(assignment.routeId),
    }))
    .filter(
      (
        entry
      ): entry is {
        assignment: OwnedAircraft['assignments'][number];
        route: Route;
      } => Boolean(entry.route)
    )
    .sort((a, b) => a.route.id.localeCompare(b.route.id));

  if (activeEntries.length === 0) {
    return {
      aircraftId: aircraft.id,
      pivotAirport: '',
      segments: [],
      flightLegs: [],
      totalDurationHours: 0,
      totalVisualHours: 0,
    };
  }

  let pivotAirport = '';
  const rawLegs: { route: Route; from: string; to: string }[] = [];

  // Dedicated fifth-freedom tag service: walk exact origin -> stopover -> gateway -> stopover -> origin
  const activeTag = tagServices?.find((ts) => ts.aircraftId === aircraft.id);
  const tagLeg1 = activeTag ? routeById.get(activeTag.leg1RouteId) : undefined;
  const tagLeg2 = activeTag ? routeById.get(activeTag.leg2RouteId) : undefined;

  if (activeTag && tagLeg1 && tagLeg2) {
    pivotAirport = activeTag.originCode;
    rawLegs.push(
      { route: tagLeg1, from: activeTag.originCode, to: activeTag.stopoverCode },
      { route: tagLeg2, from: activeTag.stopoverCode, to: activeTag.gatewayCode },
      { route: tagLeg2, from: activeTag.gatewayCode, to: activeTag.stopoverCode },
      { route: tagLeg1, from: activeTag.stopoverCode, to: activeTag.originCode }
    );
  } else {
    // Choose primary pivot airport:
    // - Single route: route.from
    // - Multi-route: airport shared by the most assigned routes (tie-break: total frequency, hub status, code)
    if (activeEntries.length === 1) {
      pivotAirport = activeEntries[0].route.from;
    } else {
      const routeDegree = new Map<string, number>();
      const freqSum = new Map<string, number>();
      for (const { route, assignment } of activeEntries) {
        routeDegree.set(route.from, (routeDegree.get(route.from) ?? 0) + 1);
        routeDegree.set(route.to, (routeDegree.get(route.to) ?? 0) + 1);
        freqSum.set(
          route.from,
          (freqSum.get(route.from) ?? 0) + assignment.dailyRoundTrips
        );
        freqSum.set(
          route.to,
          (freqSum.get(route.to) ?? 0) + assignment.dailyRoundTrips
        );
      }

      const candidates = Array.from(routeDegree.keys()).sort((a, b) => {
        const degDiff = (routeDegree.get(b) ?? 0) - (routeDegree.get(a) ?? 0);
        if (degDiff !== 0) return degDiff;
        const freqDiff = (freqSum.get(b) ?? 0) - (freqSum.get(a) ?? 0);
        if (freqDiff !== 0) return freqDiff;
        const aPrimary = airports?.[a]?.isPrimaryHub ? 1 : 0;
        const bPrimary = airports?.[b]?.isPrimaryHub ? 1 : 0;
        if (aPrimary !== bPrimary) return bPrimary - aPrimary;
        const aHub = airports?.[a]?.isHub ? 1 : 0;
        const bHub = airports?.[b]?.isHub ? 1 : 0;
        if (aHub !== bHub) return bHub - aHub;
        return a.localeCompare(b);
      });
      pivotAirport = candidates[0];
    }

    // Build adjacency list & remaining round-trip counts for DFS Eulerian round-trip walk
    const remainingRoundTrips = new Map<string, number>();
    const incidentByAirport = new Map<string, Route[]>();

    for (const { route, assignment } of activeEntries) {
      remainingRoundTrips.set(route.id, assignment.dailyRoundTrips);
      if (!incidentByAirport.has(route.from)) incidentByAirport.set(route.from, []);
      if (!incidentByAirport.has(route.to)) incidentByAirport.set(route.to, []);
      incidentByAirport.get(route.from)!.push(route);
      incidentByAirport.get(route.to)!.push(route);
    }

    // Deterministic ordering at every airport
    for (const list of incidentByAirport.values()) {
      list.sort((a, b) => a.id.localeCompare(b.id));
    }

    const traverse = (airportCode: string) => {
      const incident = incidentByAirport.get(airportCode) ?? [];
      for (const route of incident) {
        while ((remainingRoundTrips.get(route.id) ?? 0) > 0) {
          remainingRoundTrips.set(
            route.id,
            (remainingRoundTrips.get(route.id) ?? 0) - 1
          );
          const nextAirport =
            route.from === airportCode ? route.to : route.from;
          rawLegs.push({ route, from: airportCode, to: nextAirport });
          traverse(nextAirport);
          rawLegs.push({ route, from: nextAirport, to: airportCode });
        }
      }
    };

    traverse(pivotAirport);
  }

  const segments: ItinerarySegment[] = [];
  const flightLegs: ItineraryFlightSegment[] = [];
  let cursorHours = 0;
  let cursorVisualHours = 0;

  for (let i = 0; i < rawLegs.length; i++) {
    const leg = rawLegs[i];
    const nextLeg = rawLegs[(i + 1) % rawLegs.length];
    const tierCfg = SERVICE_TIER_CONFIG[leg.route.serviceTier];

    const legDistanceKm = getEffectiveRouteDistanceKm(leg.route);
    const flightHours = Math.max(
      0.15,
      Math.round((legDistanceKm / spec.cruiseSpeedKmh) * 100) / 100
    );
    const turnaroundHours = Math.max(
      0.35,
      Math.round((spec.turnaroundHours + tierCfg.turnaroundBufferHrs) * 100) /
        100
    );
    const turnaroundVisualHours = Math.max(
      0.12,
      Math.min(0.45, Math.round(turnaroundHours * TURNAROUND_VISUAL_SCALE * 100) / 100)
    );

    const flightSeg: ItineraryFlightSegment = {
      kind: 'flight',
      routeId: leg.route.id,
      from: leg.from,
      to: leg.to,
      distanceKm: legDistanceKm,
      durationHours: flightHours,
      startHour: cursorHours,
      endHour: cursorHours + flightHours,
      visualDurationHours: flightHours,
      visualStartHour: cursorVisualHours,
      visualEndHour: cursorVisualHours + flightHours,
    };
    segments.push(flightSeg);
    flightLegs.push(flightSeg);
    cursorHours += flightHours;
    cursorVisualHours += flightHours;

    const turnaroundSeg: ItineraryTurnaroundSegment = {
      kind: 'turnaround',
      airportCode: leg.to,
      routeId: nextLeg.route.id,
      nextFrom: nextLeg.from,
      nextTo: nextLeg.to,
      durationHours: turnaroundHours,
      startHour: cursorHours,
      endHour: cursorHours + turnaroundHours,
      visualDurationHours: turnaroundVisualHours,
      visualStartHour: cursorVisualHours,
      visualEndHour: cursorVisualHours + turnaroundVisualHours,
    };
    segments.push(turnaroundSeg);
    cursorHours += turnaroundHours;
    cursorVisualHours += turnaroundVisualHours;
  }

  return {
    aircraftId: aircraft.id,
    pivotAirport,
    segments,
    flightLegs,
    totalDurationHours: Math.round(cursorHours * 100) / 100,
    totalVisualHours: Math.round(cursorVisualHours * 100) / 100,
  };
}

function getDeterministicAircraftPhase(ac: OwnedAircraft): number {
  let hash = 0;
  for (let i = 0; i < ac.id.length; i++) {
    hash = (hash * 31 + ac.id.charCodeAt(i)) % 10000;
  }
  const idJitter = (hash % 997) / 997;
  return (((ac.phaseOffset ?? 0) * 0.65 + idJitter * 0.35) % 1 + 1) % 1;
}

/**
 * Samples the active flight leg or turnaround pause for an aircraft's daily itinerary
 * at the given continuous simulation clock (in seconds).
 */
export function sampleAircraftItineraryState(
  itinerary: AircraftDailyItinerary,
  simClockSec: number,
  phaseFraction = 0
): SampledItineraryState | null {
  if (itinerary.segments.length === 0 || itinerary.totalVisualHours <= 0) {
    return null;
  }

  const total = itinerary.totalVisualHours;
  const rawTime =
    simClockSec * VISUAL_HOURS_PER_SIM_SEC + phaseFraction * total;
  const t = ((rawTime % total) + total) % total;

  for (const seg of itinerary.segments) {
    if (t >= seg.visualStartHour && t <= seg.visualEndHour) {
      const span = Math.max(1e-5, seg.visualDurationHours);
      const progress = Math.max(
        0,
        Math.min(1, (t - seg.visualStartHour) / span)
      );
      return { phase: seg.kind, segment: seg, progress };
    }
  }

  const fallback = itinerary.segments[0];
  return { phase: fallback.kind, segment: fallback, progress: 0 };
}

/**
 * Computes exactly one rendered aircraft snapshot per active physical aircraft in `state.fleet`,
 * skipping idle and AOG-grounded aircraft. Used directly by MapCanvas.
 */
export function computeRenderedAircraftSnapshots(
  state: GameState,
  simClockSec: number
): RenderedAircraftSnapshot[] {
  const snapshots: RenderedAircraftSnapshot[] = [];
  const operatingRoutes = state.routes.filter((r) => !r.pausedByNotam);

  for (const ac of state.fleet) {
    if (ac.aogDaysRemaining > 0) continue;
    if (ac.assignments.length === 0) continue;

    const spec = AIRCRAFT_BY_CODE[ac.specCode];
    if (!spec) continue;

    const itinerary = buildAircraftDailyItinerary(
      ac,
      operatingRoutes,
      state.airports,
      state.tagServices
    );
    const sampled = sampleAircraftItineraryState(
      itinerary,
      simClockSec,
      getDeterministicAircraftPhase(ac)
    );
    if (!sampled) continue;

    if (sampled.segment.kind === 'flight') {
      snapshots.push({
        aircraftId: ac.id,
        specCode: ac.specCode,
        category: spec.category,
        silhouetteScale: spec.silhouetteScale,
        routeId: sampled.segment.routeId,
        phase: 'flight',
        fromCode: sampled.segment.from,
        toCode: sampled.segment.to,
        progress: sampled.progress,
      });
    } else {
      snapshots.push({
        aircraftId: ac.id,
        specCode: ac.specCode,
        category: spec.category,
        silhouetteScale: spec.silhouetteScale,
        routeId: sampled.segment.routeId,
        phase: 'turnaround',
        fromCode: sampled.segment.nextFrom,
        toCode: sampled.segment.nextTo,
        airportCode: sampled.segment.airportCode,
        progress: sampled.progress,
      });
    }
  }

  return snapshots;
}

export interface RouteSeasonProfile {
  demandMultiplier: number;
  yieldMultiplier: number;
  label?: string;
}

const WINTER_SUN_CODES = new Set(['CNS', 'DRW', 'NAN', 'DPS']);
const JAN_BUSINESS_TRUNK_KEYS = new Set([
  routeKey('SYD', 'MEL'),
  routeKey('SYD', 'CBR'),
]);

export function getRouteSeasonProfile(
  a: AirportSpec,
  b: AirportSpec,
  month: number
): RouteSeasonProfile {
  const key = routeKey(a.code, b.code);

  // Southern Winter (Jun-Aug): Ski surge in ZQN, CHC & Andean SCL; warm escapes to CNS/DRW/OOL/NAN/DPS
  if (month >= 6 && month <= 8) {
    if (a.code === 'ZQN' || b.code === 'ZQN') {
      return {
        demandMultiplier: 1.42,
        yieldMultiplier: 1.16,
        label: 'Winter ski peak +42%',
      };
    }
    if (a.code === 'SCL' || b.code === 'SCL') {
      return {
        demandMultiplier: 1.38,
        yieldMultiplier: 1.13,
        label: 'Andean ski peak +38%',
      };
    }
    if (a.code === 'CHC' || b.code === 'CHC') {
      return {
        demandMultiplier: 1.36,
        yieldMultiplier: 1.1,
        label: 'Winter ski surge +36%',
      };
    }
    if (WINTER_SUN_CODES.has(a.code) || WINTER_SUN_CODES.has(b.code)) {
      return {
        demandMultiplier: 1.38,
        yieldMultiplier: 1.12,
        label: 'Winter sun escape +38%',
      };
    }
    if (a.code === 'OOL' || b.code === 'OOL') {
      return {
        demandMultiplier: 1.24,
        yieldMultiplier: 1.08,
        label: 'Winter coastal escape +24%',
      };
    }
  }

  // September tropical dry-season shoulder
  if (month === 9) {
    if (WINTER_SUN_CODES.has(a.code) || WINTER_SUN_CODES.has(b.code)) {
      return {
        demandMultiplier: 1.24,
        yieldMultiplier: 1.06,
        label: 'Dry-season peak +24%',
      };
    }
  }

  // Southern Summer (Dec-Feb): coastal/Tasman/APAC/South America holiday & Northern Winter escape peak + mild Jan lull on pure business trunks
  if (month === 12 || month === 1 || month === 2) {
    if (month === 1 && JAN_BUSINESS_TRUNK_KEYS.has(key)) {
      return {
        demandMultiplier: 0.9,
        yieldMultiplier: 0.94,
        label: 'Jan business lull -10%',
      };
    }
    if (SOUTH_AMERICA_CODES.has(a.code) || SOUTH_AMERICA_CODES.has(b.code)) {
      const isPeakMonth = month === 12 || month === 1;
      return {
        demandMultiplier: isPeakMonth ? 1.36 : 1.24,
        yieldMultiplier: isPeakMonth ? 1.13 : 1.07,
        label: isPeakMonth
          ? 'Southern summer peak +36%'
          : 'Southern summer lift +24%',
      };
    }
    if (a.country !== b.country) {
      const isPeakMonth = month === 12 || month === 1;
      return {
        demandMultiplier: isPeakMonth ? 1.35 : 1.22,
        yieldMultiplier: isPeakMonth ? 1.12 : 1.06,
        label: isPeakMonth
          ? 'Summer holiday peak +35%'
          : 'Summer holiday lift +22%',
      };
    }
    if (a.leisureIndex >= 8 || b.leisureIndex >= 8) {
      const isPeakMonth = month === 12 || month === 1;
      return {
        demandMultiplier: isPeakMonth ? 1.26 : 1.16,
        yieldMultiplier: isPeakMonth ? 1.08 : 1.04,
        label: isPeakMonth
          ? 'Summer coastal peak +26%'
          : 'Summer coastal lift +16%',
      };
    }
    return {
      demandMultiplier: 1.1,
      yieldMultiplier: 1.04,
      label: 'Summer travel lift +10%',
    };
  }

  return {
    demandMultiplier: 1.0,
    yieldMultiplier: 1.0,
  };
}

export function getRouteSeasonMultiplier(
  a: AirportSpec,
  b: AirportSpec,
  month: number
): number {
  return getRouteSeasonProfile(a, b, month).demandMultiplier;
}

export function getAirportSeasonSummary(
  spec: AirportSpec,
  month: number
): { label: string; tone: 'amber' | 'teal' | 'neutral' } | null {
  if (month >= 6 && month <= 8) {
    if (spec.code === 'ZQN') {
      return { label: 'Winter ski peak +42%', tone: 'amber' };
    }
    if (spec.code === 'SCL') {
      return { label: 'Andean ski peak +38%', tone: 'amber' };
    }
    if (spec.code === 'CHC') {
      return { label: 'Winter ski surge +36%', tone: 'amber' };
    }
    if (WINTER_SUN_CODES.has(spec.code)) {
      return { label: 'Winter sun escape +38%', tone: 'amber' };
    }
    if (spec.code === 'OOL') {
      return { label: 'Winter coastal escape +24%', tone: 'amber' };
    }
  }
  if (month === 9 && WINTER_SUN_CODES.has(spec.code)) {
    return { label: 'Dry-season peak +24%', tone: 'amber' };
  }
  if (month === 12 || month === 1 || month === 2) {
    if (month === 1 && (spec.code === 'CBR' || spec.code === 'MEL')) {
      return { label: 'Jan business lull -10% (trunks)', tone: 'neutral' };
    }
    if (SOUTH_AMERICA_CODES.has(spec.code)) {
      return {
        label:
          month === 2
            ? 'Southern summer lift +24%'
            : 'Southern summer peak +36%',
        tone: 'amber',
      };
    }
    if (spec.isApacGateway) {
      return {
        label: month === 2 ? 'Summer APAC lift +22%' : 'Summer APAC peak +35%',
        tone: 'amber',
      };
    }
    if (spec.leisureIndex >= 8) {
      return {
        label:
          month === 2 ? 'Summer coastal lift +16%' : 'Summer coastal peak +26%',
        tone: 'amber',
      };
    }
    return { label: 'Summer travel lift +10%', tone: 'teal' };
  }
  return null;
}

/**
 * Lightweight gravity model for daily two-way O&D demand between ANZ & APAC cities.
 */
export function calculateDirectODDemand(
  a: AirportSpec,
  b: AirportSpec,
  popA: number,
  popB: number,
  month: number,
  reputation = 82
): {
  demand: number;
  distanceKm: number;
  seasonMultiplier: number;
  seasonYieldMultiplier: number;
  seasonLabel?: string;
  hasDrivingPenalty: boolean;
} {
  const distanceKm = greatCircleDistanceKm(a.lat, a.lon, b.lat, b.lon);

  const effPopA = popA + a.leisureIndex * a.leisureIndex * 8500;
  const effPopB = popB + b.leisureIndex * b.leisureIndex * 8500;

  const popFactor =
    Math.pow(effPopA / 1_000_000, 0.56) * Math.pow(effPopB / 1_000_000, 0.56);

  const distDecay =
    distanceKm > 6000
      ? Math.pow(6000 / 750, -0.34) * Math.pow(distanceKm / 6000, -0.18)
      : Math.pow(Math.max(distanceKm, 250) / 750, -0.34);

  const hasDrivingPenalty = distanceKm < 300;
  const drivingFactor = hasDrivingPenalty
    ? 0.16 + 0.84 * Math.pow(distanceKm / 300, 2.2)
    : 1.0;

  const bizSynergy = (a.businessIndex * b.businessIndex) / 10;
  const leiSynergy = (a.leisureIndex * b.leisureIndex) / 10;
  const affinity =
    0.62 +
    0.036 * (bizSynergy + leiSynergy) +
    0.024 * Math.max(a.leisureIndex, b.leisureIndex);

  const hasGlobal = Boolean(a.isGlobalGateway || b.isGlobalGateway);
  const hasApac = Boolean(a.isApacGateway || b.isApacGateway);
  const intlFactor = hasGlobal
    ? 1.38
    : hasApac
    ? 1.24
    : a.country !== b.country
    ? 1.12
    : 1.0;

  const season = getRouteSeasonProfile(a, b, month);
  const repFactor = 0.72 + 0.36 * (reputation / 100);

  const raw =
    78 *
    popFactor *
    distDecay *
    drivingFactor *
    affinity *
    intlFactor *
    season.demandMultiplier *
    repFactor;

  return {
    demand: Math.max(14, Math.round(raw)),
    distanceKm,
    seasonMultiplier: season.demandMultiplier,
    seasonYieldMultiplier: season.yieldMultiplier,
    seasonLabel: season.label,
    hasDrivingPenalty,
  };
}

function makeRegistration(country: CountryCode, seq: number, specCode: string): string {
  const prefix = country === 'NZ' ? 'ZK' : 'VH';
  const letter = specCode[0] ?? 'A';
  const suffix = String(seq).padStart(2, '0');
  return `${prefix}-${letter}${suffix}`;
}

export function createInitialAirports(hubCode?: string): Record<string, AirportRuntime> {
  const map: Record<string, AirportRuntime> = {};
  for (const spec of AIRPORTS) {
    const isPrimary = spec.code === hubCode;
    const gateSlots = isPrimary
      ? Math.max(spec.initialGateSlots, 8)
      : spec.initialGateSlots;
    map[spec.code] = {
      code: spec.code,
      population: spec.basePopulation,
      gateSlots,
      extraSlotsPurchased: 0,
      isHub: isPrimary,
      isPrimaryHub: isPrimary,
      usedSlots: 0,
      backlog: 0,
      backlogCapacity: gateSlots * 36,
      pressure: 0,
      overflowTimer: 0,
      isConnected: isPrimary,
      dailyUnserved: 0,
      dailyDelayPenalty: 0,
      dailyPassengersHandled: 0,
    };
  }
  return map;
}

const USED_NOTES = [
  'Ex-charter frame · fresh C-check',
  'Former regional lease return',
  'High-cycle trunk workhorse',
  'Stored in Alice Springs · ferry-ready',
];

export function generateUsedMarket(seedDay = 0): UsedAircraftListing[] {
  const narrowPool = ['ATR-72', 'E190-E2', 'A220-300', 'A320N', 'A321XLR'];
  const cycle = Math.floor(seedDay / 60);
  const narrowA = narrowPool[cycle % narrowPool.length];
  const narrowB = narrowPool[(cycle + 2) % narrowPool.length];
  // Regularly offer A330-300 workhorses and occasionally surface a rare A380-800 superjumbo
  const wideChoice =
    cycle % 3 === 1
      ? 'A380-800'
      : cycle % 3 === 2
      ? 'B787-9'
      : 'A330-300';
  const picked = [narrowA, wideChoice, narrowB];

  return picked.map((specCode, idx) => {
    const spec = AIRCRAFT_BY_CODE[specCode];
    const isSuperjumbo = specCode === 'A380-800';
    const isUsedOnly = Boolean(spec.usedMarketOnly);
    const discountPct = isSuperjumbo
      ? 38 + (cycle % 8)
      : isUsedOnly
      ? 35 + ((idx * 4 + (cycle % 7)) % 10)
      : 32 + ((idx * 5 + Math.floor(Math.random() * 6)) % 14);
    const ageYears = isSuperjumbo
      ? 11 + (cycle % 4)
      : 8 + idx * 3 + Math.floor(Math.random() * 4);
    const condition = Math.max(66, 88 - idx * 5 - Math.floor(Math.random() * 5));
    const fuelBurnMult = Number((1.12 + idx * 0.02 + Math.random() * 0.02).toFixed(2));
    const faultRiskMult = Number((1.25 + idx * 0.06 + Math.random() * 0.06).toFixed(2));
    const price = Math.round((spec.purchaseCost * (1 - discountPct / 100)) / 50_000) * 50_000;

    return {
      id: `used-${seedDay}-${specCode}-${idx}`,
      specCode,
      ageYears,
      condition,
      price,
      discountPct,
      fuelBurnMult,
      faultRiskMult,
      note: isSuperjumbo
        ? 'Ex-flagship superjumbo · 3,200m+ major hubs only'
        : specCode === 'A330-300'
        ? 'Former APAC trunk widebody · high belly cargo'
        : USED_NOTES[(cycle + idx) % USED_NOTES.length],
    };
  });
}

interface RivalCorridorCandidate {
  from: string;
  to: string;
  tier: ServiceTier;
  freq: number;
  strength: number;
  isApac?: boolean;
  isGlobal?: boolean;
  preferredRivalId?: string;
}

const RIVAL_CORRIDORS: RivalCorridorCandidate[] = [
  { from: 'MEL', to: 'SYD', tier: 'full-service', freq: 4, strength: 1.15 },
  { from: 'BNE', to: 'SYD', tier: 'low-cost', freq: 3, strength: 1.0 },
  { from: 'AKL', to: 'SYD', tier: 'full-service', freq: 2, strength: 1.05 },
  { from: 'BNE', to: 'MEL', tier: 'low-cost', freq: 3, strength: 0.95 },
  { from: 'AKL', to: 'WLG', tier: 'full-service', freq: 3, strength: 1.0 },
  { from: 'MEL', to: 'OOL', tier: 'extra-low-cost', freq: 2, strength: 0.88 },
  { from: 'PER', to: 'SYD', tier: 'full-service', freq: 2, strength: 1.05 },
  { from: 'ADL', to: 'MEL', tier: 'low-cost', freq: 2, strength: 0.9 },
  { from: 'AKL', to: 'ZQN', tier: 'low-cost', freq: 2, strength: 0.92 },
  { from: 'SYD', to: 'ZQN', tier: 'low-cost', freq: 2, strength: 0.94 },
  { from: 'BNE', to: 'CNS', tier: 'extra-low-cost', freq: 2, strength: 0.85 },
  { from: 'SYD', to: 'CNS', tier: 'low-cost', freq: 2, strength: 0.9 },
  // Regional Asia-Pacific corridors unlocked once APAC gateways open
  { from: 'SYD', to: 'SIN', tier: 'full-service', freq: 1, strength: 1.08, isApac: true },
  { from: 'MEL', to: 'DPS', tier: 'low-cost', freq: 2, strength: 0.95, isApac: true },
  { from: 'AKL', to: 'NAN', tier: 'low-cost', freq: 2, strength: 0.94, isApac: true },
  { from: 'SYD', to: 'HKG', tier: 'full-service', freq: 1, strength: 1.05, isApac: true },
  { from: 'BNE', to: 'DPS', tier: 'extra-low-cost', freq: 1, strength: 0.9, isApac: true },
  { from: 'SYD', to: 'HND', tier: 'full-service', freq: 1, strength: 1.1, isApac: true },
  { from: 'AKL', to: 'SIN', tier: 'full-service', freq: 1, strength: 1.02, isApac: true },
  // Global corridors (Eurasia Express northern overflight trunks + Mirage Air Gulf super-connector)
  { from: 'CDG', to: 'HND', tier: 'full-service', freq: 1, strength: 1.12, isGlobal: true, preferredRivalId: 'rival-ee' },
  { from: 'LHR', to: 'TPE', tier: 'full-service', freq: 1, strength: 1.08, isGlobal: true, preferredRivalId: 'rival-ee' },
  { from: 'FRA', to: 'HND', tier: 'full-service', freq: 1, strength: 1.1, isGlobal: true, preferredRivalId: 'rival-ee' },
  { from: 'LHR', to: 'HKG', tier: 'full-service', freq: 1, strength: 1.12, isGlobal: true, preferredRivalId: 'rival-ee' },
  { from: 'CDG', to: 'TPE', tier: 'full-service', freq: 1, strength: 1.05, isGlobal: true, preferredRivalId: 'rival-ee' },
  { from: 'AKL', to: 'DXB', tier: 'full-service', freq: 1, strength: 1.14, isGlobal: true, preferredRivalId: 'rival-ma' },
  { from: 'SYD', to: 'DOH', tier: 'full-service', freq: 1, strength: 1.12, isGlobal: true, preferredRivalId: 'rival-ma' },
  { from: 'DOH', to: 'LHR', tier: 'full-service', freq: 2, strength: 1.16, isGlobal: true, preferredRivalId: 'rival-ma' },
  { from: 'DXB', to: 'CDG', tier: 'full-service', freq: 2, strength: 1.12, isGlobal: true, preferredRivalId: 'rival-ma' },
  { from: 'DXB', to: 'FRA', tier: 'full-service', freq: 1, strength: 1.1, isGlobal: true, preferredRivalId: 'rival-ma' },
  { from: 'SYD', to: 'LAX', tier: 'full-service', freq: 1, strength: 1.08, isGlobal: true },
  { from: 'AKL', to: 'LAX', tier: 'full-service', freq: 1, strength: 1.05, isGlobal: true },
  { from: 'SIN', to: 'LHR', tier: 'full-service', freq: 1, strength: 1.12, isGlobal: true },
];

export function createInitialRivals(): RivalAirline[] {
  return [
    {
      id: 'rival-tl',
      name: 'Tasman Link',
      code: 'TL',
      color: '#7B5E7B',
      reputation: 78,
      routes: [
        {
          routeId: routeKey('AKL', 'SYD'),
          from: 'AKL',
          to: 'SYD',
          serviceTier: 'full-service',
          dailyFrequency: 2,
          strength: 1.0,
        },
      ],
    },
    {
      id: 'rival-ap',
      name: 'Apex Pacific',
      code: 'AP',
      color: '#6D7A58',
      reputation: 74,
      routes: [
        {
          routeId: routeKey('MEL', 'SYD'),
          from: 'MEL',
          to: 'SYD',
          serviceTier: 'low-cost',
          dailyFrequency: 3,
          strength: 0.95,
        },
      ],
    },
  ];
}

export function createGlobalRivals(): RivalAirline[] {
  return [
    {
      id: 'rival-ee',
      name: 'Eurasia Express',
      code: 'EE',
      color: '#6B4E3D',
      reputation: 79,
      canOverflyNorthernAirspace: true,
      isGlobalRival: true,
      routes: [
        {
          routeId: routeKey('LHR', 'HND'),
          from: 'LHR',
          to: 'HND',
          serviceTier: 'full-service',
          dailyFrequency: 1,
          strength: 1.12,
        },
        {
          routeId: routeKey('FRA', 'HKG'),
          from: 'FRA',
          to: 'HKG',
          serviceTier: 'full-service',
          dailyFrequency: 1,
          strength: 1.08,
        },
      ],
    },
    {
      id: 'rival-ma',
      name: 'Mirage Air',
      code: 'MA',
      color: '#9E6B38',
      reputation: 83,
      isGlobalRival: true,
      routes: [
        {
          routeId: routeKey('SYD', 'DXB'),
          from: 'SYD',
          to: 'DXB',
          serviceTier: 'full-service',
          dailyFrequency: 2,
          strength: 1.16,
        },
        {
          routeId: routeKey('DXB', 'LHR'),
          from: 'DXB',
          to: 'LHR',
          serviceTier: 'full-service',
          dailyFrequency: 2,
          strength: 1.18,
        },
        {
          routeId: routeKey('MEL', 'DOH'),
          from: 'MEL',
          to: 'DOH',
          serviceTier: 'full-service',
          dailyFrequency: 1,
          strength: 1.12,
        },
      ],
    },
  ];
}

export function ensureGlobalRivalsActivated(rivals: RivalAirline[]): RivalAirline[] {
  const existingIds = new Set(rivals.map((r) => r.id));
  const toAdd = createGlobalRivals().filter((r) => !existingIds.has(r.id));
  return toAdd.length > 0 ? [...rivals, ...toAdd] : rivals;
}

export function createPreStartState(gameMode: GameMode = 'executive'): GameState {
  const modeCfg = GAME_MODE_CONFIG[gameMode];
  const sandbox = gameMode === 'sandbox';
  return {
    started: false,
    gameMode,
    startingHubCode: 'SYD',
    airlineName: 'Southern Cross',
    apacUnlocked: sandbox,
    apacEligible: sandbox,
    globalUnlocked: sandbox,
    globalEligible: sandbox,
    northernAirspacePolicy: 'avoid',
    year: 2026,
    month: 1,
    day: 1,
    totalDays: 0,
    dayProgress: 0,
    speed: 1,
    resumeSpeed: 1,
    cash: modeCfg.startingCash,
    insolvencyDays: 0,
    dailyRevenue: 0,
    dailyCargoRevenue: 0,
    dailyCost: 0,
    dailyDelayPenalty: 0,
    dailyNetProfit: 0,
    monthlyLeaseTotal: 0,
    monthlyCodeshareTotal: 0,
    reputation: 82,
    dailyPassengers: 0,
    dailyConnectingPassengers: 0,
    totalPassengersCarried: 0,
    cumulativeCargoRevenue: 0,
    weatherEventsResolvedHighRep: 0,
    winterHighLoadDays: 0,
    airspaceDetourProfitableDays: 0,
    globalEventsResolvedCount: 0,
    maxActiveRoutes: 0,
    peakFleetSize: 0,
    maintenancePolicy: 'standard',
    fuelPriceTier: 'normal',
    fuelPriceMult: FUEL_PRICE_CONFIG.normal.mult,
    usedMarket: generateUsedMarket(0),
    rivals: sandbox
      ? ensureGlobalRivalsActivated(createInitialRivals())
      : createInitialRivals(),
    airports: createInitialAirports(),
    routes: [],
    tagServices: [],
    codeshares: [],
    fleet: [],
    nextAircraftSeq: 1,
    nextEventSeq: 1,
    daysSinceLastEvent: 0,
    daysSinceLastMinorEvent: 0,
    daysSinceLastGlobalEvent: 0,
    lastMajorEventRealMs: 0,
    activeEvent: null,
    activeGlobalEvent: null,
    globalModifiers: createEmptyGlobalModifiers(),
    gameOver: null,
    eventsResolvedCount: 0,
    notices: [],
  };
}

export function startGameWithHub(
  hubCode: string,
  airlineName = 'Southern Cross',
  gameMode: GameMode = 'executive'
): GameState {
  const hubSpec = AIRPORTS_BY_CODE[hubCode] ?? AIRPORTS_BY_CODE.SYD;
  const country = hubSpec.country;
  const cleanName = airlineName.trim() || 'Southern Cross';
  const modeCfg = GAME_MODE_CONFIG[gameMode];
  const sandbox = gameMode === 'sandbox';

  const e190Spec = AIRCRAFT_BY_CODE['E190-E2'];
  const secondStarterCode =
    e190Spec && hubSpec.runwayLengthM >= e190Spec.minRunwayM
      ? 'E190-E2'
      : 'ATR-72';

  const starterFleet: OwnedAircraft[] = [
    {
      id: 'ac-1',
      registration: makeRegistration(country, 1, 'ATR-72'),
      specCode: 'ATR-72',
      ownership: 'owned',
      assignments: [],
      phaseOffset: 0.12,
      direction: 1,
      aogDaysRemaining: 0,
      deliveredDay: 0,
      isUsed: false,
      ageYears: 1,
      condition: 99,
      fuelBurnMult: 1.0,
      faultRiskMult: 1.0,
    },
    {
      id: 'ac-2',
      registration: makeRegistration(country, 2, secondStarterCode),
      specCode: secondStarterCode,
      ownership: 'owned',
      assignments: [],
      phaseOffset: 0.58,
      direction: -1,
      aogDaysRemaining: 0,
      deliveredDay: 0,
      isUsed: false,
      ageYears: 1,
      condition: 99,
      fuelBurnMult: 1.0,
      faultRiskMult: 1.0,
    },
  ];

  const base: GameState = {
    started: true,
    gameMode,
    startingHubCode: hubSpec.code,
    airlineName: cleanName,
    apacUnlocked: sandbox,
    apacEligible: sandbox,
    globalUnlocked: sandbox,
    globalEligible: sandbox,
    northernAirspacePolicy: 'avoid',
    year: 2026,
    month: 1,
    day: 1,
    totalDays: 0,
    dayProgress: 0,
    speed: 1,
    resumeSpeed: 1,
    cash: sandbox ? SANDBOX_STARTING_CASH : modeCfg.startingCash,
    insolvencyDays: 0,
    dailyRevenue: 0,
    dailyCargoRevenue: 0,
    dailyCost: 0,
    dailyDelayPenalty: 0,
    dailyNetProfit: 0,
    monthlyLeaseTotal: 0,
    monthlyCodeshareTotal: 0,
    reputation: 82,
    dailyPassengers: 0,
    dailyConnectingPassengers: 0,
    totalPassengersCarried: 0,
    cumulativeCargoRevenue: 0,
    weatherEventsResolvedHighRep: 0,
    winterHighLoadDays: 0,
    airspaceDetourProfitableDays: 0,
    globalEventsResolvedCount: 0,
    maxActiveRoutes: 0,
    peakFleetSize: starterFleet.length,
    maintenancePolicy: 'standard',
    fuelPriceTier: 'normal',
    fuelPriceMult: FUEL_PRICE_CONFIG.normal.mult,
    usedMarket: generateUsedMarket(0),
    rivals: sandbox
      ? ensureGlobalRivalsActivated(createInitialRivals())
      : createInitialRivals(),
    airports: createInitialAirports(hubSpec.code),
    routes: [],
    tagServices: [],
    codeshares: [],
    fleet: starterFleet,
    nextAircraftSeq: 3,
    nextEventSeq: 1,
    daysSinceLastEvent: 0,
    daysSinceLastMinorEvent: 0,
    daysSinceLastGlobalEvent: 0,
    lastMajorEventRealMs: 0,
    activeEvent: null,
    activeGlobalEvent: null,
    globalModifiers: createEmptyGlobalModifiers(),
    gameOver: null,
    eventsResolvedCount: 0,
    notices: [
      {
        id: 1,
        message: sandbox
          ? `${cleanName} hub opened at ${hubSpec.name} (${hubSpec.code}) in Sandbox mode with APAC & Global gateways unlocked! Toggle APAC or GLOBAL on the map to fly intercontinental.`
          : `${cleanName} hub opened at ${hubSpec.name} (${hubSpec.code}) in ${modeCfg.label} mode. Drag from ${hubSpec.code} to any city to launch your first route.`,
        tone: 'info',
        createdAt: Date.now(),
      },
    ],
  };

  return recalculateNetworkMetrics(base);
}

/**
 * Recomputes all route demand (direct + 1-stop hub connections), service-tier economics,
 * BITRE risk indicators, gate-slot utilization, AOG halts, and daily net profit.
 */
export function recalculateNetworkMetrics(state: GameState): GameState {
  const airports: Record<string, AirportRuntime> = {};
  for (const code of Object.keys(state.airports)) {
    const ap = state.airports[code];
    airports[code] = {
      ...ap,
      usedSlots: 0,
      isConnected: ap.isHub,
      backlogCapacity: ap.gateSlots * 36,
      dailyUnserved: 0,
      dailyDelayPenalty: 0,
      dailyPassengersHandled: 0,
    };
  }

  const fleetById: Record<string, OwnedAircraft> = {};
  let monthlyLeaseTotal = 0;
  for (const ac of state.fleet) {
    fleetById[ac.id] = ac;
    if (ac.ownership === 'leased') {
      monthlyLeaseTotal += AIRCRAFT_BY_CODE[ac.specCode]?.monthlyLeaseCost ?? 0;
    }
  }

  // Active/warned international codeshare partners keyed by hub IATA code
  const activePartnerByHub = new Map<
    string,
    { id: string; name: string; code: string; feedBonusPct: number }
  >();
  let monthlyCodeshareTotal = 0;
  for (const ag of state.codeshares) {
    if (ag.status === 'suspended') continue;
    const partner = CODESHARE_PARTNERS_BY_ID[ag.partnerId];
    if (!partner) continue;
    monthlyCodeshareTotal += partner.monthlyFee;
    activePartnerByHub.set(partner.hubCode, {
      id: partner.id,
      name: partner.name,
      code: partner.code,
      feedBonusPct: partner.feedBonusPct,
    });
  }

  const activeRouteByPair = new Map<string, Route>();
  const adj = new Map<string, Set<string>>();

  const nextRoutes: Route[] = state.routes.map((r) => {
    const specA = AIRPORTS_BY_CODE[r.from];
    const specB = AIRPORTS_BY_CODE[r.to];
    const airspace = computeRouteAirspaceDistance(
      specA,
      specB,
      state.northernAirspacePolicy,
      state.globalModifiers
    );

    const assignedAircraftIds = state.fleet
      .filter((ac) => ac.assignments.some((a) => a.routeId === r.id && a.dailyRoundTrips > 0))
      .map((ac) => ac.id);

    const clone: Route = {
      ...r,
      distanceKm: airspace.distanceKm,
      effectiveDistanceKm: airspace.effectiveDistanceKm,
      crossesNorthernAirspace: airspace.crossesNorthernAirspace,
      detourPct: airspace.detourPct,
      notamDetourPct: airspace.notamDetourPct,
      pausedByNotam: airspace.pausedByNotam,
      warRiskSurcharge: airspace.warRiskSurcharge,
      aircraftIds: assignedAircraftIds,
      connectingDemand: 0,
      activeAircraftCount: 0,
      aogAircraftCount: 0,
      tagServiceId: undefined,
      codesharePartnerName: undefined,
      codesharePartnerCode: undefined,
      codeshareBonusPct: undefined,
    };
    const key = routeKey(clone.from, clone.to);

    airports[clone.from].isConnected = true;
    airports[clone.to].isConnected = true;

    let rtSum = 0;
    for (const acId of clone.aircraftIds) {
      const ac = fleetById[acId];
      if (!ac) continue;
      if (ac.aogDaysRemaining > 0) {
        clone.aogAircraftCount += 1;
        continue;
      }
      const rt = getAircraftRouteFrequency(ac, clone.id);
      if (rt <= 0) continue;
      clone.activeAircraftCount += 1;
      rtSum += rt;
    }

    clone.dailyRoundTrips = clone.pausedByNotam ? 0 : rtSum;
    airports[clone.from].usedSlots += clone.dailyRoundTrips;
    airports[clone.to].usedSlots += clone.dailyRoundTrips;

    if (clone.activeAircraftCount > 0 && !clone.pausedByNotam) {
      activeRouteByPair.set(key, clone);
      if (!adj.has(clone.from)) adj.set(clone.from, new Set());
      if (!adj.has(clone.to)) adj.set(clone.to, new Set());
      adj.get(clone.from)!.add(clone.to);
      adj.get(clone.to)!.add(clone.from);
    }

    return clone;
  });

  const routeById = new Map(nextRoutes.map((r) => [r.id, r]));

  // Retain valid fifth-freedom tag services and mark their component legs
  const validTagServices: TagService[] = [];
  const tagThroughPairs = new Set<string>();
  for (const ts of state.tagServices) {
    const leg1 = routeById.get(ts.leg1RouteId);
    const leg2 = routeById.get(ts.leg2RouteId);
    const ac = fleetById[ts.aircraftId];
    if (!leg1 || !leg2 || !ac) continue;
    if (
      getAircraftRouteFrequency(ac, leg1.id) <= 0 ||
      getAircraftRouteFrequency(ac, leg2.id) <= 0
    ) {
      continue;
    }
    leg1.tagServiceId = ts.id;
    leg2.tagServiceId = ts.id;
    tagThroughPairs.add(routeKey(ts.originCode, ts.gatewayCode));
    validTagServices.push({ ...ts });
  }

  // 1-stop connecting demand via player hubs
  const hubCodes = Object.values(airports)
    .filter((a) => a.isHub)
    .map((a) => a.code);

  const connectedCodes = Array.from(adj.keys());
  let totalConnectingPax = 0;

  for (let i = 0; i < connectedCodes.length; i++) {
    for (let j = i + 1; j < connectedCodes.length; j++) {
      const codeA = connectedCodes[i];
      const codeB = connectedCodes[j];
      const pairKey = routeKey(codeA, codeB);
      if (activeRouteByPair.has(pairKey)) continue;
      // Skip generic 1-stop hub connection when a dedicated fifth-freedom tag already serves this O&D
      if (tagThroughPairs.has(pairKey)) continue;

      const specA = AIRPORTS_BY_CODE[codeA];
      const specB = AIRPORTS_BY_CODE[codeB];
      const directDist = greatCircleDistanceKm(
        specA.lat,
        specA.lon,
        specB.lat,
        specB.lon
      );

      let bestHub: string | null = null;
      let bestDetour = Infinity;

      for (const hub of hubCodes) {
        if (hub === codeA || hub === codeB) continue;
        const leg1 = activeRouteByPair.get(routeKey(codeA, hub));
        const leg2 = activeRouteByPair.get(routeKey(hub, codeB));
        if (!leg1 || !leg2) continue;

        const detour = (leg1.distanceKm + leg2.distanceKm) / Math.max(1, directDist);
        if (detour <= 1.68 && detour < bestDetour) {
          bestDetour = detour;
          bestHub = hub;
        }
      }

      if (bestHub) {
        const od = calculateDirectODDemand(
          specA,
          specB,
          airports[codeA].population,
          airports[codeB].population,
          state.month,
          state.reputation
        );
        const connRetention = Math.max(0.28, 0.56 - 0.24 * (bestDetour - 1));
        const connDemand = Math.round(od.demand * connRetention);
        if (connDemand >= 4) {
          const leg1 = activeRouteByPair.get(routeKey(codeA, bestHub))!;
          const leg2 = activeRouteByPair.get(routeKey(bestHub, codeB))!;
          leg1.connectingDemand += connDemand;
          leg2.connectingDemand += connDemand;
          totalConnectingPax += connDemand;
        }
      }
    }
  }

  // Count active domestic/regional feeder spokes at each ANZ player hub
  const domesticFeedersByHub = new Map<string, number>();
  for (const r of nextRoutes) {
    if (r.activeAircraftCount <= 0 || r.pausedByNotam) continue;
    const sA = AIRPORTS_BY_CODE[r.from];
    const sB = AIRPORTS_BY_CODE[r.to];
    if (
      !sA ||
      !sB ||
      sA.isApacGateway ||
      sB.isApacGateway ||
      sA.isGlobalGateway ||
      sB.isGlobalGateway
    ) {
      continue;
    }
    if (sA.country !== sB.country) continue;
    if (airports[r.from]?.isHub) {
      domesticFeedersByHub.set(r.from, (domesticFeedersByHub.get(r.from) ?? 0) + 1);
    }
    if (airports[r.to]?.isHub) {
      domesticFeedersByHub.set(r.to, (domesticFeedersByHub.get(r.to) ?? 0) + 1);
    }
  }

  let dailyRevenue = 0;
  let dailyCargoRevenue = 0;
  let dailyCost = 0;
  let dailyPassengers = 0;

  const rushDemandMult =
    state.gameMode === 'rush'
      ? 1 + 0.4 * Math.min(2.5, state.totalDays / 180)
      : 1.0;
  const repYield = 0.85 + 0.2 * (state.reputation / 100);
  const routeUnitEconomics = new Map<
    string,
    { ticketPrice: number; ancillaryPerPax: number; serviceCostPerPax: number }
  >();

  for (const r of nextRoutes) {
    const specA = AIRPORTS_BY_CODE[r.from];
    const specB = AIRPORTS_BY_CODE[r.to];
    const apA = airports[r.from];
    const apB = airports[r.to];
    const effDistKm = getEffectiveRouteDistanceKm(r);

    const od = calculateDirectODDemand(
      specA,
      specB,
      apA.population,
      apB.population,
      state.month,
      state.reputation
    );

    const tierCfg = SERVICE_TIER_CONFIG[r.serviceTier];
    const avgBiz = (specA.businessIndex + specB.businessIndex) / 2;
    const avgLei = (specA.leisureIndex + specB.leisureIndex) / 2;

    const tierDemandMult = Math.max(
      0.55,
      tierCfg.demandMult +
        tierCfg.businessBonusPerIdx * avgBiz +
        tierCfg.leisureBonusPerIdx * avgLei
    );

    // Hub-and-spoke domestic feed bonus for international routes departing an ANZ hub
    let hubFeedSpokes = 0;
    let hubFeedBonusPct = 0;
    if (specA.country !== specB.country) {
      const spokesA =
        apA.isHub && !specA.isApacGateway && !specA.isGlobalGateway
          ? domesticFeedersByHub.get(r.from) ?? 0
          : 0;
      const spokesB =
        apB.isHub && !specB.isApacGateway && !specB.isGlobalGateway
          ? domesticFeedersByHub.get(r.to) ?? 0
          : 0;
      hubFeedSpokes = Math.max(spokesA, spokesB);
      if (hubFeedSpokes >= 4) {
        hubFeedBonusPct = 20;
      } else if (hubFeedSpokes === 3) {
        hubFeedBonusPct = 14;
      } else if (hubFeedSpokes === 2) {
        hubFeedBonusPct = 8;
      }
    }
    const hubFeedMult = 1 + hubFeedBonusPct / 100;

    // International codeshare feed & cargo boost on routes touching a signed partner hub
    const partner =
      activePartnerByHub.get(r.from) ?? activePartnerByHub.get(r.to);
    const codeshareBonusPct = partner ? partner.feedBonusPct : 0;
    const codeshareMult = 1 + codeshareBonusPct / 100;
    if (partner) {
      r.codesharePartnerName = partner.name;
      r.codesharePartnerCode = partner.code;
      r.codeshareBonusPct = partner.feedBonusPct;
    }

    const isGulfEuro = isGulfOrEuropeCorridor(specA, specB);
    const fareWarActive = state.globalModifiers.fareWarDays > 0 && isGulfEuro;

    // Rival airline competition on overlapping corridors (rivals surge +1 freq during seasonal peaks)
    const overlappingRivals: {
      rival: RivalAirline;
      freq: number;
      tier: ServiceTier;
      score: number;
    }[] = [];

    for (const rival of state.rivals) {
      const rr = rival.routes.find((item) => item.routeId === r.id);
      if (!rr) continue;
      const rTierBonus =
        rr.serviceTier === 'full-service'
          ? 1.08
          : rr.serviceTier === 'low-cost'
          ? 1.0
          : 0.94;
      const seasonalFreqBoost = od.seasonMultiplier >= 1.2 ? 1 : 0;
      const effFreq = rr.dailyFrequency + seasonalFreqBoost;
      // Eurasia Express enjoys a real direct-overflight edge when the player detours around Russian airspace
      const overflightAdvantage =
        rival.canOverflyNorthernAirspace &&
        r.crossesNorthernAirspace &&
        state.northernAirspacePolicy === 'avoid'
          ? 1.24
          : 1.0;
      // Mirage Air pushes hard during a Gulf fare war if player holds premium pricing
      const fareWarBoost =
        fareWarActive &&
        rival.id === 'rival-ma' &&
        state.globalModifiers.fareWarMode === 'premium'
          ? 1.38
          : 1.0;
      const rScore =
        (0.55 + effFreq * 0.35) *
        (rival.reputation / 80) *
        rTierBonus *
        rr.strength *
        overflightAdvantage *
        fareWarBoost;
      overlappingRivals.push({
        rival,
        freq: effFreq,
        tier: rr.serviceTier,
        score: rScore,
      });
    }

    let playerShare = 1.0;
    const rivalEntries: RivalShareEntry[] = [];

    if (overlappingRivals.length > 0) {
      const playerFreq = Math.max(1, r.dailyRoundTrips);
      const pTierBonus =
        r.serviceTier === 'full-service'
          ? 1.1
          : r.serviceTier === 'low-cost'
          ? 1.02
          : 0.96;
      const playerScore =
        (0.65 + playerFreq * 0.38) * (state.reputation / 80) * pTierBonus;
      const totalScore =
        playerScore + overlappingRivals.reduce((acc, o) => acc + o.score, 0);

      playerShare = Math.max(0.26, Math.min(0.88, playerScore / totalScore));
      const rivalPool = 1 - playerShare;
      const rivalSum = overlappingRivals.reduce((acc, o) => acc + o.score, 0);
      for (const o of overlappingRivals) {
        rivalEntries.push({
          rivalId: o.rival.id,
          name: o.rival.name,
          code: o.rival.code,
          color: o.rival.color,
          sharePct: Math.round((o.score / rivalSum) * rivalPool * 100),
          serviceTier: o.tier,
        });
      }
    } else if (fareWarActive && state.globalModifiers.fareWarMode === 'premium') {
      // Mirage Air siphons some ANZ-Europe connecting demand when holding premium pricing
      playerShare = 0.88;
    }

    r.playerSharePct = Math.round(playerShare * 100);
    r.rivalOverlap = rivalEntries;

    // Slight market expansion when competitors stimulate a trunk (+18% total pie)
    const competitionPieBoost = overlappingRivals.length > 0 ? 1.18 : 1.0;

    // Regional home-base loyalty & fee efficiency for smaller ANZ starting hubs (ZQN, WLG, HBA, DUD, CBR, etc.)
    const isRegionalHomeSector =
      isRegionalStarterHub(state.startingHubCode) &&
      !specA.isApacGateway &&
      !specB.isApacGateway &&
      !specA.isGlobalGateway &&
      !specB.isGlobalGateway &&
      (r.from === state.startingHubCode || r.to === state.startingHubCode);
    const regionalHomeDemandMult = isRegionalHomeSector ? 1.14 : 1.0;
    const regionalLandingFeeMult = isRegionalHomeSector ? 0.8 : 1.0;

    // Cap stacked route uplift bonuses (seasonal peak + hub feed + codeshare) at +45% (1.45x)
    const baseOdDemand = od.demand / Math.max(0.1, od.seasonMultiplier);
    const rawDemandUplift = od.seasonMultiplier * hubFeedMult * codeshareMult;
    const cappedDemandUplift = Math.min(MAX_ROUTE_UPLIFT_MULT, rawDemandUplift);
    r.upliftCapped = rawDemandUplift > MAX_ROUTE_UPLIFT_MULT + 0.001;

    r.directDemand = Math.round(
      baseOdDemand *
        cappedDemandUplift *
        regionalHomeDemandMult *
        tierDemandMult *
        competitionPieBoost *
        playerShare *
        rushDemandMult
    );
    r.connectingDemand = Math.round(
      r.connectingDemand * tierDemandMult * rushDemandMult
    );
    r.totalDemand = r.directDemand + r.connectingDemand;
    r.seasonMultiplier = od.seasonMultiplier;
    r.seasonYieldMultiplier = od.seasonYieldMultiplier;
    r.seasonLabel = od.seasonLabel;
    r.hubFeedSpokes = hubFeedSpokes;
    r.hubFeedBonusPct = hubFeedBonusPct;
    r.hasDrivingPenalty = od.hasDrivingPenalty;

    // BITRE corridor risk & service-tier turnaround knock-on indicator
    const bitre = getBitreBaseline(r.id);
    const effectiveCancelRate =
      bitre.cancelRate * (0.75 + 0.25 * tierCfg.knockOnRiskMult);
    r.cancelRiskPct = Number((effectiveCancelRate * 100).toFixed(1));
    const knockScore = bitre.delayRate * tierCfg.knockOnRiskMult;
    r.knockOnRiskLevel =
      knockScore >= 0.36 ? 'High' : knockScore >= 0.22 ? 'Moderate' : 'Low';

    // Gate-slot cap throttling + Gulf shamal sandstorm visibility slowdown
    const ratioA = apA.usedSlots > apA.gateSlots ? apA.gateSlots / apA.usedSlots : 1;
    const ratioB = apB.usedSlots > apB.gateSlots ? apB.gateSlots / apB.usedSlots : 1;
    const isShamalAffected =
      state.globalModifiers.shamalDays > 0 &&
      (GULF_AIRPORT_CODES.has(r.from) || GULF_AIRPORT_CODES.has(r.to));
    const shamalCapMult = isShamalAffected
      ? state.globalModifiers.shamalMode === 'delay'
        ? 0.75
        : 0.9
      : 1.0;
    r.throttleFactor = Math.min(ratioA, ratioB) * shamalCapMult;

    let rawSeats = 0;
    let routeFlightCost = 0;
    let routeCargoTonnesDaily = 0;

    if (!r.pausedByNotam) {
      for (const acId of r.aircraftIds) {
        const ac = fleetById[acId];
        if (!ac || ac.aogDaysRemaining > 0) continue;
        const acSpec = AIRCRAFT_BY_CODE[ac.specCode];
        if (!acSpec) continue;
        const rt = getAircraftRouteFrequency(ac, r.id);
        if (rt <= 0) continue;
        rawSeats += acSpec.seats * 2 * rt;
        const legs = 2 * rt;
        const fuelWeight = getAircraftFuelWeight(acSpec);
        const fuelAdjustedCostPerKm =
          acSpec.operatingCostPerKm *
          (1 - fuelWeight + fuelWeight * state.fuelPriceMult * ac.fuelBurnMult);
        routeFlightCost +=
          legs *
          (effDistKm * fuelAdjustedCostPerKm +
            acSpec.landingFee * regionalLandingFeeMult);
        routeCargoTonnesDaily += legs * getAircraftBellyCargoTonnes(acSpec);
      }

      if (r.activeAircraftCount > 0 && (r.warRiskSurcharge ?? 0) > 0) {
        routeFlightCost += r.warRiskSurcharge ?? 0;
      }
    }

    r.dailySeats = r.pausedByNotam ? 0 : Math.round(rawSeats * r.throttleFactor);
    r.passengersCarried = Math.min(r.totalDemand, r.dailySeats);
    r.unservedPassengers = r.pausedByNotam
      ? 0
      : Math.max(0, r.totalDemand - r.passengersCarried);
    r.loadFactor = r.dailySeats > 0 ? r.passengersCarried / r.dailySeats : 0;

    // Ticket yield (with seasonal yield cycle & Gulf fare-war match discount) + ancillary + passive belly cargo
    const fareWarYieldMult =
      fareWarActive && state.globalModifiers.fareWarMode === 'match' ? 0.84 : 1.0;
    const baseFare =
      42 + r.distanceKm * 0.098 * (r.distanceKm > 1600 ? 0.92 : 1.0);
    const ticketPrice =
      baseFare *
      tierCfg.baseFareMult *
      repYield *
      od.seasonYieldMultiplier *
      fareWarYieldMult;
    routeUnitEconomics.set(r.id, {
      ticketPrice,
      ancillaryPerPax: tierCfg.ancillaryPerPax,
      serviceCostPerPax: tierCfg.serviceCostPerPax,
    });

    const ticketRevenue = r.passengersCarried * ticketPrice;
    const ancillaryRevenue = r.passengersCarried * tierCfg.ancillaryPerPax;
    const cargoBizFactor = 0.72 + (avgBiz / 10) * 0.58;
    const maxCargoIdx = Math.max(specA.cargoIndex ?? 5, specB.cargoIndex ?? 5);
    const cargoGatewayMult =
      maxCargoIdx > 5 ? 1 + (maxCargoIdx - 5) * 0.08 : 1.0;
    const seasonalCargoMult =
      od.seasonMultiplier > 1 ? 1 + (od.seasonMultiplier - 1) * 0.35 : 1.0;
    const cappedCargoUplift = Math.min(
      MAX_ROUTE_UPLIFT_MULT,
      hubFeedMult * codeshareMult * seasonalCargoMult
    );
    const cargoYieldPerTonne =
      (165 + r.distanceKm * 0.21) *
      cargoBizFactor *
      cargoGatewayMult *
      cappedCargoUplift *
      r.throttleFactor;
    const cargoRevenue = routeCargoTonnesDaily * cargoYieldPerTonne;
    const paxServiceCost = r.passengersCarried * tierCfg.serviceCostPerPax;

    r.dailyAncillaryRevenue = Math.round(ancillaryRevenue);
    r.dailyCargoRevenue = Math.round(cargoRevenue);
    r.dailyRevenue = Math.round(ticketRevenue + ancillaryRevenue + cargoRevenue);
    r.dailyCost = Math.round(routeFlightCost + paxServiceCost);
    r.dailyProfit = r.dailyRevenue - r.dailyCost;

    dailyRevenue += r.dailyRevenue;
    dailyCargoRevenue += r.dailyCargoRevenue;
    dailyCost += r.dailyCost;
    dailyPassengers += r.passengersCarried;

    apA.dailyUnserved += r.unservedPassengers * 0.5;
    apB.dailyUnserved += r.unservedPassengers * 0.5;
    apA.dailyPassengersHandled += r.passengersCarried * 0.5;
    apB.dailyPassengersHandled += r.passengersCarried * 0.5;
  }

  // Fifth-freedom one-stop tag services: layer 3rd stream (through-traffic) onto the single operating aircraft
  const THROUGH_CONVENIENCE_MULT = 0.68;
  const THROUGH_DISCOUNT_PCT = Math.round((1 - THROUGH_CONVENIENCE_MULT) * 100);

  const computedTagServices: TagService[] = validTagServices.map((ts) => {
    const leg1 = routeById.get(ts.leg1RouteId)!;
    const leg2 = routeById.get(ts.leg2RouteId)!;
    const ac = fleetById[ts.aircraftId]!;
    const acSpec = AIRCRAFT_BY_CODE[ac.specCode];
    const originSpec = AIRPORTS_BY_CODE[ts.originCode];
    const gatewaySpec = AIRPORTS_BY_CODE[ts.gatewayCode];
    const apOrigin = airports[ts.originCode];
    const apGateway = airports[ts.gatewayCode];

    const throughOd = calculateDirectODDemand(
      originSpec,
      gatewaySpec,
      apOrigin.population,
      apGateway.population,
      state.month,
      state.reputation
    );
    const leg2TierCfg = SERVICE_TIER_CONFIG[leg2.serviceTier];
    const avgThruBiz = (originSpec.businessIndex + gatewaySpec.businessIndex) / 2;
    const avgThruLei = (originSpec.leisureIndex + gatewaySpec.leisureIndex) / 2;
    const thruTierMult = Math.max(
      0.55,
      leg2TierCfg.demandMult +
        leg2TierCfg.businessBonusPerIdx * avgThruBiz +
        leg2TierCfg.leisureBonusPerIdx * avgThruLei
    );
    const thruHubMult = 1 + Math.max(leg1.hubFeedBonusPct, leg2.hubFeedBonusPct) / 100;
    const thruCodeshareMult =
      1 + Math.max(leg1.codeshareBonusPct ?? 0, leg2.codeshareBonusPct ?? 0) / 100;
    const thruBaseOd =
      throughOd.demand / Math.max(0.1, throughOd.seasonMultiplier);
    const cappedThruUplift = Math.min(
      MAX_ROUTE_UPLIFT_MULT,
      throughOd.seasonMultiplier * thruHubMult * thruCodeshareMult
    );

    const isKangarooFareWar =
      state.globalModifiers.fareWarDays > 0 &&
      isGulfOrEuropeCorridor(originSpec, gatewaySpec);
    const thruDemandFareWarMult =
      isKangarooFareWar && state.globalModifiers.fareWarMode === 'premium'
        ? 0.85
        : 1.0;
    const thruYieldFareWarMult =
      isKangarooFareWar && state.globalModifiers.fareWarMode === 'match'
        ? 0.84
        : 1.0;

    const throughDemand = Math.max(
      12,
      Math.round(
        thruBaseOd *
          cappedThruUplift *
          THROUGH_CONVENIENCE_MULT *
          thruTierMult *
          thruDemandFareWarMult *
          rushDemandMult
      )
    );

    const leg1LocalDemand = leg1.totalDemand;
    const leg2LocalDemand = leg2.totalDemand;

    if (!acSpec || ac.aogDaysRemaining > 0 || leg1.pausedByNotam || leg2.pausedByNotam) {
      return {
        ...ts,
        leg1LocalDemand,
        leg2LocalDemand,
        throughDemand,
        throughDiscountPct: THROUGH_DISCOUNT_PCT,
        dailySeatsPerLeg: 0,
        leg1LocalPassengers: 0,
        leg2LocalPassengers: 0,
        throughPassengers: 0,
        throughDailyRevenue: 0,
        combinedDailyRevenue: leg1.dailyRevenue + leg2.dailyRevenue,
        combinedDailyCost: leg1.dailyCost + leg2.dailyCost,
        combinedDailyProfit: leg1.dailyProfit + leg2.dailyProfit,
      };
    }

    const dailySeatsPerLeg = Math.round(
      acSpec.seats * 2 * Math.min(leg1.throttleFactor, leg2.throttleFactor)
    );
    const econ1 = routeUnitEconomics.get(leg1.id)!;
    const econ2 = routeUnitEconomics.get(leg2.id)!;

    // Through-ticket yield (slight 1-stop fare discount vs non-stop, ~0.92x)
    const thruBaseFare =
      42 + throughOd.distanceKm * 0.098 * (throughOd.distanceKm > 1600 ? 0.92 : 1.0);
    const thruTicketPrice =
      thruBaseFare *
      0.92 *
      leg2TierCfg.baseFareMult *
      repYield *
      throughOd.seasonYieldMultiplier *
      thruYieldFareWarMult;
    const thruAncillaryPerPax = Math.round(leg2TierCfg.ancillaryPerPax * 1.15);
    const thruServiceCostPerPax = Math.round(leg2TierCfg.serviceCostPerPax * 1.35);
    const thruUnitNet = thruTicketPrice + thruAncillaryPerPax - thruServiceCostPerPax;

    const leg1UnitNet =
      econ1.ticketPrice + econ1.ancillaryPerPax - econ1.serviceCostPerPax;
    const leg2UnitNet =
      econ2.ticketPrice + econ2.ancillaryPerPax - econ2.serviceCostPerPax;

    // Allocate through-passengers first into spare seats, and allow yield-positive displacement up to 65% of tag plane seats
    const spare1 = Math.max(0, leg1.dailySeats - leg1.passengersCarried);
    const spare2 = Math.max(0, leg2.dailySeats - leg2.passengersCarried);
    const spareBoth = Math.min(spare1, spare2, dailySeatsPerLeg);
    const maxYieldThrough = Math.min(
      throughDemand,
      dailySeatsPerLeg,
      Math.max(spareBoth, Math.round(dailySeatsPerLeg * 0.65))
    );

    const evaluateNetGain = (candThru: number) => {
      const rem1 = Math.max(0, leg1.dailySeats - candThru);
      const rem2 = Math.max(0, leg2.dailySeats - candThru);
      const newLocal1 = Math.min(leg1LocalDemand, rem1);
      const newLocal2 = Math.min(leg2LocalDemand, rem2);
      const disp1 = Math.max(0, leg1.passengersCarried - newLocal1);
      const disp2 = Math.max(0, leg2.passengersCarried - newLocal2);
      const netGain =
        candThru * thruUnitNet - disp1 * leg1UnitNet - disp2 * leg2UnitNet;
      return { newLocal1, newLocal2, disp1, disp2, netGain };
    };

    const candA = Math.min(throughDemand, spareBoth);
    const evalA = evaluateNetGain(candA);
    const evalB = evaluateNetGain(maxYieldThrough);

    const throughPassengers =
      evalB.netGain >= evalA.netGain ? maxYieldThrough : candA;
    const chosen = evalB.netGain >= evalA.netGain ? evalB : evalA;

    const throughDailyRevenue = Math.round(
      throughPassengers * (thruTicketPrice + thruAncillaryPerPax)
    );
    const displacedRev1 = Math.round(
      chosen.disp1 * (econ1.ticketPrice + econ1.ancillaryPerPax)
    );
    const displacedRev2 = Math.round(
      chosen.disp2 * (econ2.ticketPrice + econ2.ancillaryPerPax)
    );
    const thruCostDelta = Math.round(
      throughPassengers * thruServiceCostPerPax -
        chosen.disp1 * econ1.serviceCostPerPax -
        chosen.disp2 * econ2.serviceCostPerPax
    );

    const revHalf = Math.round(throughDailyRevenue * 0.5);
    const costHalf = Math.round(thruCostDelta * 0.5);

    const leg1RevDelta = revHalf - displacedRev1;
    const leg2RevDelta = throughDailyRevenue - revHalf - displacedRev2;
    const leg1CostDelta = costHalf;
    const leg2CostDelta = thruCostDelta - costHalf;

    // Update both component legs with combined demand, carried passengers, load factor, and incremental revenue
    leg1.connectingDemand += throughDemand;
    leg1.totalDemand = leg1.directDemand + leg1.connectingDemand;
    const prevCarried1 = leg1.passengersCarried;
    leg1.passengersCarried = Math.min(
      leg1.dailySeats,
      chosen.newLocal1 + throughPassengers
    );
    leg1.unservedPassengers = Math.max(0, leg1.totalDemand - leg1.passengersCarried);
    leg1.loadFactor = leg1.dailySeats > 0 ? leg1.passengersCarried / leg1.dailySeats : 0;
    leg1.dailyRevenue += leg1RevDelta;
    leg1.dailyCost += leg1CostDelta;
    leg1.dailyProfit = leg1.dailyRevenue - leg1.dailyCost;

    leg2.connectingDemand += throughDemand;
    leg2.totalDemand = leg2.directDemand + leg2.connectingDemand;
    const prevCarried2 = leg2.passengersCarried;
    leg2.passengersCarried = Math.min(
      leg2.dailySeats,
      chosen.newLocal2 + throughPassengers
    );
    leg2.unservedPassengers = Math.max(0, leg2.totalDemand - leg2.passengersCarried);
    leg2.loadFactor = leg2.dailySeats > 0 ? leg2.passengersCarried / leg2.dailySeats : 0;
    leg2.dailyRevenue += leg2RevDelta;
    leg2.dailyCost += leg2CostDelta;
    leg2.dailyProfit = leg2.dailyRevenue - leg2.dailyCost;

    dailyRevenue += leg1RevDelta + leg2RevDelta;
    dailyCost += leg1CostDelta + leg2CostDelta;
    dailyPassengers +=
      leg1.passengersCarried - prevCarried1 + (leg2.passengersCarried - prevCarried2);
    totalConnectingPax += throughPassengers;

    const leg1LocalOnTag = Math.min(
      chosen.newLocal1,
      Math.max(0, dailySeatsPerLeg - throughPassengers)
    );
    const leg2LocalOnTag = Math.min(
      chosen.newLocal2,
      Math.max(0, dailySeatsPerLeg - throughPassengers)
    );

    return {
      ...ts,
      leg1LocalDemand,
      leg2LocalDemand,
      throughDemand,
      throughDiscountPct: THROUGH_DISCOUNT_PCT,
      dailySeatsPerLeg,
      leg1LocalPassengers: leg1LocalOnTag,
      leg2LocalPassengers: leg2LocalOnTag,
      throughPassengers,
      throughDailyRevenue,
      combinedDailyRevenue: leg1.dailyRevenue + leg2.dailyRevenue,
      combinedDailyCost: leg1.dailyCost + leg2.dailyCost,
      combinedDailyProfit: leg1.dailyProfit + leg2.dailyProfit,
    };
  });

  // Daily fleet maintenance overhead based on selected maintenance policy & airframe complexity
  const maintCfg = MAINTENANCE_POLICY_CONFIG[state.maintenancePolicy];
  const dailyMaintCost = Math.round(
    state.fleet.reduce((sum, ac) => {
      const mult = AIRCRAFT_BY_CODE[ac.specCode]?.dailyMaintMult ?? 1;
      return sum + maintCfg.dailyBasePerPlane * maintCfg.costMult * mult;
    }, 0)
  );
  dailyCost += dailyMaintCost;

  let dailyDelayPenalty = 0;
  for (const ap of Object.values(airports)) {
    if (!ap.isConnected) continue;
    const slotOverflow = Math.max(0, ap.usedSlots - ap.gateSlots);
    const backlogOverflow = Math.max(0, ap.backlog - ap.backlogCapacity * 0.65);
    const penalty = Math.round(slotOverflow * 2600 + backlogOverflow * 24);
    ap.dailyDelayPenalty = penalty;
    dailyDelayPenalty += penalty;
  }

  const dailyLeaseEquivalent = Math.round(monthlyLeaseTotal / 30);
  const dailyCodeshareEquivalent = Math.round(monthlyCodeshareTotal / 30);
  const dailyNetProfit =
    dailyRevenue -
    dailyCost -
    dailyDelayPenalty -
    dailyLeaseEquivalent -
    dailyCodeshareEquivalent;

  const activeRouteCount = nextRoutes.filter((r) => r.activeAircraftCount > 0).length;
  const activeAnzRouteCount = nextRoutes.filter((r) => {
    if (r.activeAircraftCount <= 0) return false;
    return (
      !APAC_GATEWAY_CODES.has(r.from) &&
      !APAC_GATEWAY_CODES.has(r.to) &&
      !GLOBAL_GATEWAY_CODES.has(r.from) &&
      !GLOBAL_GATEWAY_CODES.has(r.to)
    );
  }).length;
  const hasLongRangePlane = state.fleet.some(
    (ac) => (AIRCRAFT_BY_CODE[ac.specCode]?.maxRangeKm ?? 0) >= 7000
  );
  const ownsLongHaulWidebody = hasLongHaulWidebody(state.fleet);
  const globalEligible =
    state.globalUnlocked || state.gameMode === 'sandbox' || ownsLongHaulWidebody;
  const globalUnlocked =
    state.globalUnlocked || state.gameMode === 'sandbox' || ownsLongHaulWidebody;
  const apacUnlocked = state.apacUnlocked || globalUnlocked;
  const apacEligible =
    apacUnlocked ||
    state.gameMode === 'sandbox' ||
    activeAnzRouteCount >= 4 ||
    hasLongRangePlane;
  const nextRivals = globalUnlocked
    ? ensureGlobalRivalsActivated(state.rivals)
    : state.rivals;

  return {
    ...state,
    apacUnlocked,
    apacEligible,
    globalUnlocked,
    globalEligible,
    rivals: nextRivals,
    airports,
    routes: nextRoutes,
    tagServices: computedTagServices,
    dailyRevenue,
    dailyCargoRevenue,
    dailyCost,
    dailyDelayPenalty,
    dailyNetProfit,
    monthlyLeaseTotal,
    monthlyCodeshareTotal,
    dailyPassengers,
    dailyConnectingPassengers: totalConnectingPax,
    maxActiveRoutes: Math.max(state.maxActiveRoutes, activeRouteCount),
    peakFleetSize: Math.max(state.peakFleetSize, state.fleet.length),
  };
}

function pushNotice(
  notices: ToastNotice[],
  message: string,
  tone: ToastNotice['tone']
): ToastNotice[] {
  const nextId = (notices[notices.length - 1]?.id ?? 0) + 1;
  return [...notices.slice(-4), { id: nextId, message, tone, createdAt: Date.now() }];
}

function randBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

const MAJOR_EVENT_REAL_COOLDOWN_MS = 35_000;
const MAJOR_EVENT_GAME_COOLDOWN_DAYS = 52;
const NEW_AIRCRAFT_GRACE_DAYS = 30;

/**
 * Minor weather slowdowns & routine knock-on delays: handled automatically
 * in the background with a brief non-blocking notice (never pauses or opens a modal).
 */
function maybeApplyMinorOpsDelay(state: GameState): {
  cashDelta: number;
  repDelta: number;
  notice?: string;
} | null {
  if (state.daysSinceLastMinorEvent < 16) return null;

  const activeRoutes = state.routes.filter((r) => r.activeAircraftCount > 0);
  if (activeRoutes.length === 0) return null;

  const minorHazards = HAZARDS_CATALOG.hazards.filter(
    (h) => h.type === 'weather' || h.type === 'knockon'
  );
  if (minorHazards.length === 0) return null;

  interface Candidate {
    route: Route;
    airportCode: string;
    hazard: HazardSpec;
    weight: number;
  }

  const candidates: Candidate[] = [];
  let totalWeight = 0;

  for (const route of activeRoutes) {
    const bitre = getBitreBaseline(route.id);
    const tierCfg = SERVICE_TIER_CONFIG[route.serviceTier];
    const corridorMult = bitre.delayRate / HAZARDS_CATALOG.bitreBaselines.defaultDelayRate;

    for (const hazard of minorHazards) {
      const matchesFrom =
        hazard.airports.includes('*') || hazard.airports.includes(route.from);
      const matchesTo =
        hazard.airports.includes('*') || hazard.airports.includes(route.to);
      if (!matchesFrom && !matchesTo) continue;

      const airportCode = matchesFrom && matchesTo
        ? Math.random() < 0.5
          ? route.from
          : route.to
        : matchesFrom
        ? route.from
        : route.to;

      const inPeak = hazard.peakMonths.includes(state.month);
      const seasonWeight = inPeak ? 1.0 : hazard.offPeakMultiplier;
      const tierWeight =
        hazard.type === 'knockon' ? tierCfg.knockOnRiskMult * corridorMult : 1.0;

      const weight = hazard.baseWeight * seasonWeight * tierWeight;
      if (weight > 0.08) {
        candidates.push({ route, airportCode, hazard, weight });
        totalWeight += weight;
      }
    }
  }

  if (candidates.length === 0) return null;
  if (Math.random() > 0.14) return null;

  let roll = Math.random() * totalWeight;
  let picked = candidates[candidates.length - 1];
  for (const c of candidates) {
    roll -= c.weight;
    if (roll <= 0) {
      picked = c;
      break;
    }
  }

  const { route, airportCode, hazard } = picked;
  const minorCost = Math.round(randBetween(7, 17)) * 1000;
  const repHit =
    hazard.type === 'weather' && route.serviceTier === 'extra-low-cost' ? 0 : -1;

  return {
    cashDelta: -minorCost,
    repDelta: repHit,
    notice: `Minor ${hazard.name.toLowerCase()} at ${airportCode} (${route.from}⇄${route.to}): ${formatMoneyCompact(
      -minorCost,
      true
    )} delay handling.`,
  };
}

/**
 * Major operational crises (lightning AOG, severe diversion, mechanical AOG, or
 * major curfew cascade): gated by BOTH in-game cooldown (45-60 days) and
 * real-world cooldown (35s) so 4x fast-forward never spams modals.
 */
function maybeGenerateOpsEvent(
  state: GameState,
  nowMs: number
): ActiveOpsEvent | null {
  if (state.activeEvent) return null;

  const activeRoutes = state.routes.filter((r) => r.activeAircraftCount > 0);
  if (activeRoutes.length === 0) return null;

  // Dual cooldown: in-game days + real-world wall-clock seconds
  const minGameDays =
    state.eventsResolvedCount === 0 ? 15 : MAJOR_EVENT_GAME_COOLDOWN_DAYS;
  if (state.daysSinceLastEvent < minGameDays) return null;

  if (
    state.lastMajorEventRealMs > 0 &&
    nowMs - state.lastMajorEventRealMs < MAJOR_EVENT_REAL_COOLDOWN_MS
  ) {
    return null;
  }

  interface Candidate {
    route: Route;
    airportCode: string;
    hazard: HazardSpec;
    weight: number;
  }

  const candidates: Candidate[] = [];
  let totalRiskWeight = 0;

  for (const route of activeRoutes) {
    const bitre = getBitreBaseline(route.id);
    const tierCfg = SERVICE_TIER_CONFIG[route.serviceTier];
    const corridorRiskMult =
      bitre.cancelRate / HAZARDS_CATALOG.bitreBaselines.defaultCancelRate;

    const routePlanes = state.fleet.filter(
      (ac) => getAircraftRouteFrequency(ac, route.id) > 0 && ac.aogDaysRemaining === 0
    );
    const hasSeasonedPlane = routePlanes.some(
      (ac) => state.totalDays - ac.deliveredDay >= NEW_AIRCRAFT_GRACE_DAYS
    );
    const avgPlaneFaultMult =
      routePlanes.length > 0
        ? routePlanes.reduce((s, a) => s + a.faultRiskMult, 0) / routePlanes.length
        : 1.0;
    const maintFaultMult =
      MAINTENANCE_POLICY_CONFIG[state.maintenancePolicy].faultRiskMult;

    for (const hazard of HAZARDS_CATALOG.hazards) {
      // Minor weather stays background-only; major crises are lightning, diversion,
      // mechanical AOG, or severe trunk knock-on cascades
      if (hazard.type === 'weather') continue;
      if (hazard.type === 'mechanical' && !hasSeasonedPlane) continue;

      const matchesFrom =
        hazard.airports.includes('*') || hazard.airports.includes(route.from);
      const matchesTo =
        hazard.airports.includes('*') || hazard.airports.includes(route.to);
      if (!matchesFrom && !matchesTo) continue;

      const airportCode = matchesFrom && matchesTo
        ? Math.random() < 0.5
          ? route.from
          : route.to
        : matchesFrom
        ? route.from
        : route.to;

      const inPeak = hazard.peakMonths.includes(state.month);
      const seasonWeight = inPeak ? 1.0 : hazard.offPeakMultiplier;

      const tierWeight =
        hazard.type === 'knockon'
          ? tierCfg.knockOnRiskMult * corridorRiskMult * 0.55
          : hazard.type === 'mechanical'
          ? (0.75 + 0.15 * tierCfg.knockOnRiskMult) *
            maintFaultMult *
            avgPlaneFaultMult
          : 0.9 + 0.25 * corridorRiskMult;

      const weight = hazard.baseWeight * seasonWeight * tierWeight;
      if (weight > 0.05) {
        candidates.push({ route, airportCode, hazard, weight });
        totalRiskWeight += weight;
      }
    }
  }

  if (candidates.length === 0) return null;

  // Calmer cadence (~2-4 major crises per 360-day year)
  const overdueDays = state.daysSinceLastEvent - minGameDays;
  const triggerProb =
    state.eventsResolvedCount === 0
      ? Math.min(0.45, 0.18 + overdueDays * 0.08)
      : Math.min(0.16, 0.025 + totalRiskWeight * 0.004 + overdueDays * 0.004);

  if (Math.random() > triggerProb) return null;

  let roll = Math.random() * totalRiskWeight;
  let picked = candidates[candidates.length - 1];
  for (const c of candidates) {
    roll -= c.weight;
    if (roll <= 0) {
      picked = c;
      break;
    }
  }

  const { route, airportCode, hazard } = picked;
  const routePlanes = state.fleet.filter((ac) => {
    if (getAircraftRouteFrequency(ac, route.id) <= 0 || ac.aogDaysRemaining > 0) return false;
    if (
      hazard.type === 'mechanical' &&
      state.totalDays - ac.deliveredDay < NEW_AIRCRAFT_GRACE_DAYS
    ) {
      return false;
    }
    return true;
  });
  if (routePlanes.length === 0) return null;

  const affectedPlane =
    routePlanes[Math.floor(Math.random() * routePlanes.length)];
  const planeSpec = AIRCRAFT_BY_CODE[affectedPlane.specCode];

  const fromSpec = AIRPORTS_BY_CODE[route.from];
  const toSpec = AIRPORTS_BY_CODE[route.to];
  const spareCandidates = state.fleet
    .filter((ac) => {
      if (ac.id === affectedPlane.id || ac.aogDaysRemaining > 0) return false;
      const sp = AIRCRAFT_BY_CODE[ac.specCode];
      if (!checkAircraftRouteCompatibility(sp, fromSpec, toSpec, route.distanceKm).compatible) {
        return false;
      }
      if (!checkAircraftRouteConnectivity(ac, route, state.routes).compatible) {
        return false;
      }
      return getMaxAdditionalRoundTrips(ac, route, state.routes) >= 1;
    })
    .sort((a, b) => {
      const aIdle = a.assignments.length === 0 ? 0 : 1;
      const bIdle = b.assignments.length === 0 ? 0 : 1;
      if (aIdle !== bIdle) return aIdle - bIdle;
      return (
        getAircraftUtilisation(b, state.routes).remainingHours -
        getAircraftUtilisation(a, state.routes).remainingHours
      );
    });
  const sparePlane = spareCandidates[0];

  const operationalCost =
    Math.round(
      randBetween(
        hazard.operationalCostRange[0],
        hazard.operationalCostRange[1]
      ) / 1000
    ) * 1000;

  const aogReduction =
    MAINTENANCE_POLICY_CONFIG[state.maintenancePolicy].aogDaysReduction;
  const rawAogDays =
    hazard.causesAOG && hazard.aogDaysRange
      ? Math.floor(randBetween(hazard.aogDaysRange[0], hazard.aogDaysRange[1] + 0.99))
      : 0;
  const aogDays = rawAogDays > 0 ? Math.max(1, rawAogDays - aogReduction) : 0;

  const alternateAirportCode =
    hazard.alternateAirports && hazard.alternateAirports.length > 0
      ? hazard.alternateAirports.find((c) => c !== route.from && c !== route.to) ??
        hazard.alternateAirports[0]
      : undefined;

  const affectedPassengers = Math.max(
    42,
    Math.min(
      Math.max(planeSpec.seats * 2, route.passengersCarried),
      Math.round(planeSpec.seats * (0.72 + Math.random() * 0.55))
    )
  );

  return {
    id: state.nextEventSeq,
    hazardId: hazard.id,
    type: hazard.type,
    title: hazard.name,
    summary: hazard.summary,
    controllable: hazard.controllable,
    routeId: route.id,
    routeLabel: `${route.from} ⇄ ${route.to}`,
    airportCode,
    alternateAirportCode,
    aircraftId: affectedPlane.id,
    aircraftCode: affectedPlane.specCode,
    aircraftReg: affectedPlane.registration,
    serviceTier: route.serviceTier,
    affectedPassengers,
    operationalCost,
    aogDays,
    spareAircraftId: sparePlane?.id,
    spareAircraftLabel: sparePlane
      ? `${sparePlane.specCode} (${sparePlane.registration})`
      : undefined,
  };
}

export interface OpsResolutionPreview {
  cashDelta: number;
  repDelta: number;
  aclPenalty: number;
  compensationCost: number;
  note: string;
}

/**
 * Pure deterministic preview & execution math for every Operations Dispatch decision.
 */
export function previewOpsResolution(
  event: ActiveOpsEvent,
  choice: OpsResolutionChoice
): OpsResolutionPreview {
  const tierCfg = SERVICE_TIER_CONFIG[event.serviceTier];
  const repSens = event.controllable
    ? tierCfg.disruptionRepMult
    : tierCfg.weatherRepMult;
  const pax = event.affectedPassengers;

  if (choice.kind === 'minimum') {
    const comp = event.controllable ? pax * 15 : 0;
    const aclPenalty = event.controllable ? Math.round(45000 + pax * 165) : 0;
    const repDelta = Math.round(-(event.controllable ? 8.2 : 4.8) * repSens);
    return {
      cashDelta: -(event.operationalCost + comp + aclPenalty),
      repDelta,
      aclPenalty,
      compensationCost: comp,
      note: event.controllable
        ? `Triggers ACL regulator penalty (${formatMoneyCompact(aclPenalty)}) & steep trust loss.`
        : event.serviceTier === 'extra-low-cost'
        ? 'Uncontrollable weather — muted ULCC brand penalty.'
        : 'Uncontrollable weather — passengers frustrated by zero care.',
    };
  }

  if (choice.kind === 'vouchers') {
    const comp = pax * 55;
    const repDelta = Math.round(-(event.controllable ? 2.6 : 1.4) * repSens);
    return {
      cashDelta: -(event.operationalCost + comp),
      repDelta,
      aclPenalty: 0,
      compensationCost: comp,
      note: 'Covers meals & fee-free rebooking; avoids regulator penalty.',
    };
  }

  if (choice.kind === 'full-care') {
    const comp = pax * 185;
    const repDelta =
      event.serviceTier === 'full-service'
        ? 4
        : event.controllable
        ? 2
        : 3;
    return {
      cashDelta: -(event.operationalCost + comp),
      repDelta,
      aclPenalty: 0,
      compensationCost: comp,
      note:
        event.serviceTier === 'full-service'
          ? 'Hotels + generous credit earns strong Full-Service loyalty (+4% rep).'
          : 'Hotels + travel credit protects brand goodwill.',
    };
  }

  if (choice.kind === 'dispatch-spare') {
    const standbyFee = 22000 + pax * 25;
    const repDelta = event.controllable ? -1 : 1;
    return {
      cashDelta: -(event.operationalCost + standbyFee),
      repDelta,
      aclPenalty: 0,
      compensationCost: standbyFee,
      note: 'Covers route immediately using an aircraft with spare daily hours.',
    };
  }

  // Custom per-passenger compensation ($0 .. $300/pax)
  const amt = Math.max(0, Math.min(300, Math.round(choice.perPaxAmount)));
  const comp = pax * amt;
  const aclPenalty =
    event.controllable && amt < 40
      ? Math.round((45000 + pax * 165) * ((40 - amt) / 40))
      : 0;

  let repDelta: number;
  if (amt < 55) {
    const t = amt / 55;
    const minRep = -(event.controllable ? 8.2 : 4.8) * repSens;
    const midRep = -(event.controllable ? 2.6 : 1.4) * repSens;
    repDelta = Math.round(minRep + (midRep - minRep) * t);
  } else if (amt < 185) {
    const t = (amt - 55) / 130;
    const midRep = -(event.controllable ? 2.6 : 1.4) * repSens;
    const maxRep = event.serviceTier === 'full-service' ? 4 : event.controllable ? 2 : 3;
    repDelta = Math.round(midRep + (maxRep - midRep) * t);
  } else {
    const bonus = amt >= 240 ? 1 : 0;
    repDelta =
      (event.serviceTier === 'full-service' ? 4 : event.controllable ? 2 : 3) + bonus;
  }

  return {
    cashDelta: -(event.operationalCost + comp + aclPenalty),
    repDelta,
    aclPenalty,
    compensationCost: comp,
    note:
      aclPenalty > 0
        ? `Under $40/pax on controllable fault incurs ${formatMoneyCompact(aclPenalty)} ACL fine.`
        : `$${amt}/pax tailored care across ${pax} passengers.`,
  };
}

/**
 * Resolves the active Operations Dispatch event, applies cash/reputation/AOG/spare-swap,
 * and resumes simulation speed cleanly.
 */
export function resolveOpsEventAction(
  state: GameState,
  choice: OpsResolutionChoice
): GameState {
  const event = state.activeEvent;
  if (!event) return state;

  const preview = previewOpsResolution(event, choice);
  const affectedPlaneBefore = state.fleet.find((ac) => ac.id === event.aircraftId);
  const affectedRouteCount = affectedPlaneBefore?.assignments.length ?? 0;

  let nextFleet = state.fleet.map((ac) => {
    if (ac.id === event.aircraftId && event.aogDays > 0) {
      return {
        ...ac,
        aogDaysRemaining: event.aogDays,
        aogReason: event.type === 'lightning' ? 'Lightning NDT' : 'Tech AOG',
      };
    }
    return ac;
  });

  // If player chose Dispatch Spare, immediately assign spare hours onto the affected route
  if (choice.kind === 'dispatch-spare' && event.spareAircraftId) {
    const spareId = event.spareAircraftId;
    const targetRoute = state.routes.find((r) => r.id === event.routeId);
    const affectedFreq = affectedPlaneBefore
      ? Math.max(1, getAircraftRouteFrequency(affectedPlaneBefore, event.routeId))
      : 1;

    if (targetRoute) {
      nextFleet = nextFleet.map((ac) => {
        if (ac.id !== spareId) return ac;
        if (!checkAircraftRouteConnectivity(ac, targetRoute, state.routes).compatible) {
          return ac;
        }
        const maxAdd = getMaxAdditionalRoundTrips(ac, targetRoute, state.routes);
        if (maxAdd < 1) return ac;
        const addFreq = Math.min(affectedFreq, maxAdd);
        const existing = ac.assignments.find((a) => a.routeId === event.routeId);
        const nextAssignments = existing
          ? ac.assignments.map((a) =>
              a.routeId === event.routeId
                ? { ...a, dailyRoundTrips: a.dailyRoundTrips + addFreq }
                : a
            )
          : [...ac.assignments, { routeId: event.routeId, dailyRoundTrips: addFreq }];
        return { ...ac, assignments: nextAssignments, phaseOffset: Math.random() };
      });
    }
  }

  const repFloor = state.gameMode === 'sandbox' ? 20 : 0;
  const nextReputation = Math.max(
    repFloor,
    Math.min(100, state.reputation + preview.repDelta)
  );
  let nextCash = state.cash + preview.cashDelta;
  if (state.gameMode === 'sandbox' && nextCash < SANDBOX_REPLENISH_FLOOR) {
    nextCash = SANDBOX_STARTING_CASH;
  }

  const multiRouteAogNote =
    affectedRouteCount > 1 ? ` (${affectedRouteCount} routes affected)` : '';
  const aogSuffix =
    event.aogDays > 0
      ? ` ${event.aircraftReg} in AOG maintenance (${event.aogDays * 24}h)${multiRouteAogNote}.`
      : '';
  const summaryMsg = `Dispatch resolved (${event.routeLabel}): ${formatMoneyCompact(
    preview.cashDelta,
    true
  )}, Rep ${preview.repDelta >= 0 ? `+${preview.repDelta}%` : `${preview.repDelta}%`}.${aogSuffix}`;

  let gameOver: GameOverInfo | null = state.gameOver;
  if (state.gameMode === 'executive' && nextReputation <= 0) {
    gameOver = {
      kind: 'ouster',
      title: 'Board ouster',
      detail:
        'Airline reputation fell to 0% following sustained disruption. The board voted to replace executive leadership.',
      daysOperated: state.totalDays,
      totalPassengers: state.totalPassengersCarried,
      peakFleetSize: Math.max(state.peakFleetSize, nextFleet.length),
      finalReputation: 0,
      finalCash: nextCash,
    };
  }

  const isWeatherRelated =
    event.type === 'weather' ||
    event.type === 'diversion' ||
    event.type === 'lightning';
  const nextWeatherHighRep =
    isWeatherRelated && nextReputation >= 70
      ? state.weatherEventsResolvedHighRep + 1
      : state.weatherEventsResolvedHighRep;

  return recalculateNetworkMetrics({
    ...state,
    cash: nextCash,
    reputation: nextReputation,
    weatherEventsResolvedHighRep: nextWeatherHighRep,
    fleet: nextFleet,
    activeEvent: null,
    gameOver,
    daysSinceLastEvent: 0,
    lastMajorEventRealMs: Date.now(),
    eventsResolvedCount: state.eventsResolvedCount + 1,
    speed: gameOver ? 0 : state.resumeSpeed > 0 ? state.resumeSpeed : 1,
    notices: pushNotice(
      state.notices,
      summaryMsg,
      preview.repDelta >= 0 ? 'good' : 'warn'
    ),
  });
}

const GLOBAL_EVENT_COOLDOWN_DAYS = 32;

/**
 * Builds one of the 4 authentic Middle East & Global NOTAM random events.
 */
export function buildGlobalEvent(
  kind: GlobalEventKind,
  state: GameState
): ActiveGlobalEvent {
  if (kind === 'me-notam') {
    const affectedCount = state.routes.filter((r) => {
      const a = AIRPORTS_BY_CODE[r.from];
      const b = AIRPORTS_BY_CODE[r.to];
      return a && b && isGulfOrEuropeCorridor(a, b);
    }).length;
    return {
      id: state.nextEventSeq,
      kind,
      notamCode: 'NOTAM A0418/26 · OMAE/OTDF FIR',
      regionLabel: 'MIDDLE EAST CORRIDOR',
      title: 'Middle East airspace NOTAM',
      summary:
        'Regional aviation authorities issued a 7-day temporary airspace corridor restriction affecting Gulf hubs (DXB/DOH) and Europe–Asia/ANZ transit tracks.',
      durationDays: 7,
      affectedLabel:
        affectedCount > 0
          ? `${affectedCount} active Gulf/Europe ${affectedCount === 1 ? 'sector' : 'sectors'}`
          : 'DXB / DOH & Europe transit tracks',
      choices: [
        {
          id: 'detour',
          label: 'Reroute around restricted corridor',
          tag: '+16% FUEL & BLOCK TIME · 7D',
          cashDelta: 0,
          repDelta: 0,
          effectSummary:
            'Maintain daily schedules via southern Arabian Sea / Red Sea airways (+16% distance & fuel burn for 7 days).',
          recommended: true,
        },
        {
          id: 'pause',
          label: 'Temporarily pause affected sectors',
          tag: 'SUSPEND 7 DAYS · REBOOK',
          cashDelta: -85_000,
          repDelta: -2,
          effectSummary:
            'Suspend DXB/DOH & Europe transit flying for 7 days to avoid detour burn (-$85K rebooking handling, -2% rep).',
        },
      ],
    };
  }

  if (kind === 'gulf-shamal') {
    return {
      id: state.nextEventSeq,
      kind,
      notamCode: 'METAR SIGMET · DXB / DOH',
      regionLabel: 'PERSIAN GULF HUBS',
      title: 'Gulf shamal sandstorm',
      summary:
        'A severe northwesterly shamal wind system has dropped visibility below 400m across Dubai (DXB) and Doha (DOH) for 4 days, slowing ground turnarounds.',
      durationDays: 4,
      affectedLabel: 'DXB & DOH ramp turnarounds',
      choices: [
        {
          id: 'delay',
          label: 'Absorb turnaround delays',
          tag: 'ZERO CASH · -25% CAP · 4D',
          cashDelta: 0,
          repDelta: -4,
          effectSummary:
            'Hold aircraft in sequence with no extra hotel spend (-4% reputation, -25% seat capacity at DXB/DOH for 4 days).',
        },
        {
          id: 'recover',
          label: 'Fund passenger hotel & rebooking recovery',
          tag: '-$220K RECOVERY · +1% REP',
          cashDelta: -220_000,
          repDelta: 1,
          effectSummary:
            'Proactively lodge and rebook connecting passengers (-$220K cash, +1% reputation, milder -10% capacity impact for 4 days).',
          recommended: true,
        },
      ],
    };
  }

  if (kind === 'fuel-shock') {
    return {
      id: state.nextEventSeq,
      kind,
      notamCode: 'ENERGY BULLETIN · MARITIME CHOKEPOINT',
      regionLabel: 'GLOBAL JET-A1 MARKET',
      title: 'Regional maritime fuel shock',
      summary:
        'Tanker transit disruptions in the Middle East have triggered a 15-day global Jet-A1 spike (148% baseline), testing long-haul widebody and A380 margins.',
      durationDays: 15,
      affectedLabel: 'All active routes · 15-day Spike cycle',
      choices: [
        {
          id: 'absorb',
          label: 'Absorb spot jet-fuel spike',
          tag: 'SPIKE 148% · 15 DAYS',
          cashDelta: 0,
          repDelta: 0,
          effectSummary:
            'Pay prevailing spot Jet-A1 rates (Spike 148% fuel multiplier) across your network for 15 days.',
        },
        {
          id: 'hedge',
          label: 'Execute emergency fuel hedge',
          tag: '-$380K · CAP AT ELEVATED 122%',
          cashDelta: -380_000,
          repDelta: 0,
          effectSummary:
            'Lock short-term swap contracts (-$380K upfront) to cap fleet fuel costs at Elevated (122%) for 15 days.',
          recommended: true,
        },
      ],
    };
  }

  // gulf-fare-war
  return {
    id: state.nextEventSeq,
    kind: 'gulf-fare-war',
    notamCode: 'COMMERCIAL ALERT · MIRAGE AIR (MA)',
    regionLabel: 'ANZ–EUROPE & GULF TRUNKS',
    title: 'Gulf super-connector fare war',
    summary:
      'Mirage Air has launched an aggressive 12-day promotional sale across ANZ–Europe one-stop and Gulf connections to capture sixth-freedom traffic.',
    durationDays: 12,
    affectedLabel: 'Gulf & ANZ–Europe sectors (incl. tags)',
    choices: [
      {
        id: 'match',
        label: 'Match promotional fares',
        tag: '-16% YIELD · HOLD LOAD FACTOR',
        cashDelta: 0,
        repDelta: 0,
        effectSummary:
          'Protect market share and cabin load factors across Gulf/Europe routes, accepting -16% ticket yield for 12 days.',
      },
      {
        id: 'premium',
        label: 'Hold premium pricing',
        tag: 'PROTECT MARGIN · CEDE SHARE',
        cashDelta: 0,
        repDelta: 1,
        effectSummary:
          'Defend full fare yields and brand positioning (+1% rep), while Mirage Air gains +38% share pressure for 12 days.',
        recommended: true,
      },
    ],
  };
}

function maybeGenerateGlobalEvent(
  state: GameState,
  nowMs: number
): ActiveGlobalEvent | null {
  if (state.activeEvent || state.activeGlobalEvent) return null;
  if (!state.apacUnlocked && !state.globalUnlocked) return null;

  const activeRoutes = state.routes.filter((r) => r.activeAircraftCount > 0);
  if (activeRoutes.length === 0) return null;

  const minDays =
    state.globalEventsResolvedCount === 0 ? 18 : GLOBAL_EVENT_COOLDOWN_DAYS;
  if (state.daysSinceLastGlobalEvent < minDays) return null;

  if (
    state.lastMajorEventRealMs > 0 &&
    nowMs - state.lastMajorEventRealMs < MAJOR_EVENT_REAL_COOLDOWN_MS
  ) {
    return null;
  }

  const overdue = state.daysSinceLastGlobalEvent - minDays;
  const triggerProb = Math.min(0.24, 0.055 + overdue * 0.008);
  if (Math.random() > triggerProb) return null;

  const hasGulfRoute = activeRoutes.some(
    (r) => GULF_AIRPORT_CODES.has(r.from) || GULF_AIRPORT_CODES.has(r.to)
  );
  const hasGulfOrEuro = activeRoutes.some((r) => {
    const a = AIRPORTS_BY_CODE[r.from];
    const b = AIRPORTS_BY_CODE[r.to];
    return a && b && isGulfOrEuropeCorridor(a, b);
  });

  const candidates: { kind: GlobalEventKind; weight: number }[] = [
    {
      kind: 'fuel-shock',
      weight: state.globalModifiers.fuelShockDays > 0 ? 0 : 1.2,
    },
    {
      kind: 'me-notam',
      weight:
        state.globalModifiers.meNotamDays > 0
          ? 0
          : hasGulfOrEuro
          ? 2.2
          : state.globalUnlocked
          ? 1.1
          : 0.7,
    },
    {
      kind: 'gulf-shamal',
      weight:
        state.globalModifiers.shamalDays > 0
          ? 0
          : hasGulfRoute
          ? 2.4
          : state.globalUnlocked
          ? 0.9
          : 0,
    },
    {
      kind: 'gulf-fare-war',
      weight:
        state.globalModifiers.fareWarDays > 0
          ? 0
          : hasGulfOrEuro
          ? 2.1
          : state.globalUnlocked
          ? 1.1
          : 0,
    },
  ];
  const pool = candidates.filter((item) => item.weight > 0);

  if (pool.length === 0) return null;

  const total = pool.reduce((s, item) => s + item.weight, 0);
  let roll = Math.random() * total;
  let picked = pool[pool.length - 1].kind;
  for (const item of pool) {
    roll -= item.weight;
    if (roll <= 0) {
      picked = item.kind;
      break;
    }
  }

  return buildGlobalEvent(picked, state);
}

/**
 * Resolves the active Middle East / Global NOTAM event, applies immediate cash/reputation
 * effects and timed network modifiers, and resumes simulation speed cleanly.
 */
export function resolveGlobalEventAction(
  state: GameState,
  choiceId: string
): GameState {
  const event = state.activeGlobalEvent;
  if (!event) return state;

  const choice =
    event.choices.find((c) => c.id === choiceId) ?? event.choices[0];
  if (!choice) return state;

  const repFloor = state.gameMode === 'sandbox' ? 20 : 0;
  const nextReputation = Math.max(
    repFloor,
    Math.min(100, state.reputation + choice.repDelta)
  );
  let nextCash = state.cash + choice.cashDelta;
  if (state.gameMode === 'sandbox' && nextCash < SANDBOX_REPLENISH_FLOOR) {
    nextCash = SANDBOX_STARTING_CASH;
  }

  const nextModifiers: ActiveGlobalModifiers = { ...state.globalModifiers };
  let nextFuelTier = state.fuelPriceTier;
  let nextFuelMult = state.fuelPriceMult;

  if (event.kind === 'me-notam') {
    nextModifiers.meNotamDays = event.durationDays;
    nextModifiers.meNotamMode = choice.id === 'pause' ? 'pause' : 'detour';
  } else if (event.kind === 'gulf-shamal') {
    nextModifiers.shamalDays = event.durationDays;
    nextModifiers.shamalMode = choice.id === 'recover' ? 'recover' : 'delay';
  } else if (event.kind === 'fuel-shock') {
    nextModifiers.fuelShockDays = event.durationDays;
    nextModifiers.fuelShockTier = choice.id === 'hedge' ? 'elevated' : 'spike';
    nextFuelTier = nextModifiers.fuelShockTier;
    nextFuelMult = FUEL_PRICE_CONFIG[nextFuelTier].mult;
  } else if (event.kind === 'gulf-fare-war') {
    nextModifiers.fareWarDays = event.durationDays;
    nextModifiers.fareWarMode = choice.id === 'match' ? 'match' : 'premium';
  }

  const summaryMsg = `NOTAM resolved (${event.title}): ${choice.label}${
    choice.cashDelta !== 0 ? ` (${formatMoneyCompact(choice.cashDelta, true)})` : ''
  }${choice.repDelta !== 0 ? ` · Rep ${choice.repDelta > 0 ? `+${choice.repDelta}%` : `${choice.repDelta}%`}` : ''}.`;

  return recalculateNetworkMetrics({
    ...state,
    cash: nextCash,
    reputation: nextReputation,
    fuelPriceTier: nextFuelTier,
    fuelPriceMult: nextFuelMult,
    globalModifiers: nextModifiers,
    activeGlobalEvent: null,
    daysSinceLastGlobalEvent: 0,
    lastMajorEventRealMs: Date.now(),
    globalEventsResolvedCount: state.globalEventsResolvedCount + 1,
    speed: state.resumeSpeed > 0 ? state.resumeSpeed : 1,
    notices: pushNotice(
      state.notices,
      summaryMsg,
      choice.repDelta < 0 ? 'warn' : 'info'
    ),
  });
}

/**
 * Advances simulation by 1 full in-game day (decrementing AOG timers, checking mode-specific
 * backlog/overflow/insolvency rules, hazards, and monthly population compounding & leases).
 */
export function stepOneDay(prevState: GameState): GameState {
  if (prevState.activeEvent || prevState.activeGlobalEvent || prevState.gameOver) {
    return prevState;
  }

  const state = recalculateNetworkMetrics(prevState);

  let notices = state.notices;

  // Tick AOG maintenance countdowns (1 day = 24 in-game hours)
  const nextFleet = state.fleet.map((ac) => {
    if (ac.aogDaysRemaining > 0) {
      const rem = ac.aogDaysRemaining - 1;
      if (rem === 0) {
        notices = pushNotice(
          notices,
          `${ac.specCode} (${ac.registration}) cleared AOG maintenance and returned to service.`,
          'good'
        );
      }
      return {
        ...ac,
        aogDaysRemaining: rem,
        aogReason: rem > 0 ? ac.aogReason : undefined,
      };
    }
    return ac;
  });

  // Tick down active Middle East & Global NOTAM timers
  const nextModifiers: ActiveGlobalModifiers = { ...state.globalModifiers };
  let fuelShockJustEnded = false;
  if (nextModifiers.meNotamDays > 0) {
    nextModifiers.meNotamDays -= 1;
    if (nextModifiers.meNotamDays === 0) {
      nextModifiers.meNotamMode = null;
      notices = pushNotice(
        notices,
        'Middle East airspace NOTAM expired — Gulf & Europe corridors returned to normal tracks.',
        'good'
      );
    }
  }
  if (nextModifiers.shamalDays > 0) {
    nextModifiers.shamalDays -= 1;
    if (nextModifiers.shamalDays === 0) {
      nextModifiers.shamalMode = null;
      notices = pushNotice(
        notices,
        'Gulf shamal sandstorm cleared — DXB & DOH ramp visibility restored.',
        'good'
      );
    }
  }
  if (nextModifiers.fuelShockDays > 0) {
    nextModifiers.fuelShockDays -= 1;
    if (nextModifiers.fuelShockDays === 0) {
      nextModifiers.fuelShockTier = null;
      fuelShockJustEnded = true;
      notices = pushNotice(
        notices,
        'Maritime fuel shock eased — Jet-A1 market settled back toward normal levels.',
        'good'
      );
    }
  }
  if (nextModifiers.fareWarDays > 0) {
    nextModifiers.fareWarDays -= 1;
    if (nextModifiers.fareWarDays === 0) {
      nextModifiers.fareWarMode = null;
      notices = pushNotice(
        notices,
        'Mirage Air promotional fare war ended across Gulf & ANZ–Europe routes.',
        'info'
      );
    }
  }

  const spareSeatsByAirport: Record<string, number> = {};
  for (const r of state.routes) {
    const spare = Math.max(0, r.dailySeats - r.passengersCarried);
    spareSeatsByAirport[r.from] = (spareSeatsByAirport[r.from] ?? 0) + spare * 0.5;
    spareSeatsByAirport[r.to] = (spareSeatsByAirport[r.to] ?? 0) + spare * 0.5;
  }

  let repDelta = 0;
  let amberCount = 0;
  let redCount = 0;
  const congestedCodes: string[] = [];
  let rushGridlockAirport: string | null = null;
  const nextAirports: Record<string, AirportRuntime> = {};

  for (const code of Object.keys(state.airports)) {
    const ap = state.airports[code];
    if (!ap.isConnected) {
      nextAirports[code] = { ...ap, backlog: 0, pressure: 0, overflowTimer: 0 };
      continue;
    }

    const spare = spareSeatsByAirport[code] ?? 0;
    const slotOverflow = Math.max(0, ap.usedSlots - ap.gateSlots);

    const inflow = ap.dailyUnserved * 0.4 + slotOverflow * 18;
    const drain = spare * 0.35 + ap.backlog * 0.14;
    const backlog = Math.max(
      0,
      Math.min(ap.backlogCapacity * 1.45, ap.backlog + inflow - drain)
    );
    const pressure = ap.backlogCapacity > 0 ? backlog / ap.backlogCapacity : 0;

    if (pressure >= 0.8 || slotOverflow > 0) {
      redCount += 1;
      congestedCodes.push(code);
      repDelta -= state.gameMode === 'executive' ? 0.55 : 0.35;
    } else if (pressure >= 0.48) {
      amberCount += 1;
      repDelta -= state.gameMode === 'executive' ? 0.18 : 0.12;
    }

    // Rush mode tracks a 20-day radial overflow countdown whenever backlog exceeds capacity
    let overflowTimer = 0;
    if (state.gameMode === 'rush') {
      const isOverflowing = backlog > ap.backlogCapacity || slotOverflow > 0;
      if (isOverflowing) {
        overflowTimer = Math.min(
          100,
          Number((ap.overflowTimer + 100 / RUSH_OVERFLOW_DAYS_TO_FAIL).toFixed(2))
        );
        if (overflowTimer >= 100 && !rushGridlockAirport) {
          rushGridlockAirport = code;
        }
      } else {
        overflowTimer = Math.max(0, Number((ap.overflowTimer - 7.5).toFixed(2)));
      }
    }

    nextAirports[code] = {
      ...ap,
      backlog,
      pressure,
      overflowTimer,
    };
  }

  // Northern Airspace overflight policy daily reputation drag in Western/Japanese markets
  const activeNorthernRoutes = state.routes.filter(
    (r) => r.activeAircraftCount > 0 && !r.pausedByNotam && r.crossesNorthernAirspace
  );
  if (state.northernAirspacePolicy === 'permit' && activeNorthernRoutes.length > 0) {
    repDelta -= NORTHERN_PERMIT_DAILY_REP_DRAG;
  }

  if (
    redCount === 0 &&
    amberCount === 0 &&
    state.routes.some((r) => r.activeAircraftCount > 0)
  ) {
    repDelta += 0.2;
  }

  const repFloor = state.gameMode === 'sandbox' ? 20 : 0;
  const nextReputation = Math.max(
    repFloor,
    Math.min(100, state.reputation + repDelta)
  );

  let nextCash =
    state.cash + state.dailyRevenue - state.dailyCost - state.dailyDelayPenalty;

  let nextDay = state.day + 1;
  let nextMonth = state.month;
  let nextYear = state.year;

  if (nextDay > 30) {
    nextDay = 1;
    nextMonth += 1;
    if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }

    const growthMult = state.gameMode === 'rush' ? 1.4 : 1.0;
    for (const spec of AIRPORTS) {
      const ap = nextAirports[spec.code];
      const monthlyFactor = Math.pow(1 + spec.annualGrowthRate * growthMult, 1 / 12);
      nextAirports[spec.code] = {
        ...ap,
        population: Math.round(ap.population * monthlyFactor),
      };
    }

    if (state.monthlyLeaseTotal > 0) {
      nextCash -= state.monthlyLeaseTotal;
    }
    if (state.monthlyCodeshareTotal > 0) {
      nextCash -= state.monthlyCodeshareTotal;
    }

    // Executive mode: sustained severe overcrowding risks losing a purchased gate slot on monthly audit
    if (state.gameMode === 'executive') {
      for (const code of congestedCodes) {
        const ap = nextAirports[code];
        if (ap.pressure >= 1.15 && ap.extraSlotsPurchased > 0 && ap.gateSlots > 2) {
          nextAirports[code] = {
            ...ap,
            gateSlots: ap.gateSlots - 1,
            extraSlotsPurchased: ap.extraSlotsPurchased - 1,
          };
          notices = pushNotice(
            notices,
            `${code} slot coordinator revoked 1 gate slot due to persistent terminal gridlock.`,
            'warn'
          );
          break;
        }
      }
    }

    if (nextMonth === 6) {
      notices = pushNotice(
        notices,
        'Southern Winter (Jun–Aug): ZQN/CHC ski surge (+36–42%) & warm escapes to CNS/DRW/OOL/NAN/DPS (+24–38%).',
        'info'
      );
    } else if (nextMonth === 12) {
      notices = pushNotice(
        notices,
        'Southern Summer (Dec–Feb): Peak coastal, Tasman & APAC holiday demand (+26–35%).',
        'info'
      );
    } else if (nextMonth === 1 && nextYear > 2026) {
      notices = pushNotice(
        notices,
        `Happy ${nextYear}! Populations compounded another year — watch the mild Jan business lull on SYD–MEL & SYD–CBR.`,
        'good'
      );
    }
  }

  // Sandbox auto-replenishes capital so network experimentation is unrestricted
  if (state.gameMode === 'sandbox' && nextCash < SANDBOX_REPLENISH_FLOOR) {
    nextCash = SANDBOX_STARTING_CASH;
    notices = pushNotice(
      notices,
      'Sandbox treasury auto-replenished to $250M.',
      'info'
    );
  }

  const nextTotalDays = state.totalDays + 1;
  const nextTotalPassengers = state.totalPassengersCarried + state.dailyPassengers;
  const nextPeakFleet = Math.max(state.peakFleetSize, nextFleet.length);

  // Track winter high-load-factor days (Jun–Aug with ≥85% network load factor)
  const totalDailySeats = state.routes.reduce((sum, r) => sum + r.dailySeats, 0);
  const networkLoadFactor =
    totalDailySeats > 0 ? state.dailyPassengers / totalDailySeats : 0;
  const nextWinterHighLoadDays =
    state.month >= 6 &&
    state.month <= 8 &&
    totalDailySeats > 0 &&
    networkLoadFactor >= 0.85
      ? state.winterHighLoadDays + 1
      : state.winterHighLoadDays;

  // Track profitable days flying detoured northern airspace routes under 'avoid' policy
  const hasProfitableDetour =
    state.northernAirspacePolicy === 'avoid' &&
    activeNorthernRoutes.some((r) => r.dailyProfit > 0);
  const nextAirspaceDetourDays = hasProfitableDetour
    ? state.airspaceDetourProfitableDays + 1
    : state.airspaceDetourProfitableDays;

  // Executive mode tracks consecutive days below -$250K for insolvency
  let nextInsolvencyDays = 0;
  if (state.gameMode === 'executive' && nextCash < EXECUTIVE_INSOLVENCY_THRESHOLD) {
    nextInsolvencyDays = state.insolvencyDays + 1;
    if (nextInsolvencyDays === 10 || nextInsolvencyDays === 20) {
      notices = pushNotice(
        notices,
        `Insolvency warning: cash below -$250K for ${nextInsolvencyDays}/${EXECUTIVE_INSOLVENCY_DAYS_LIMIT} consecutive days.`,
        'warn'
      );
    }
  }

  // Fuel price cycle (fuelShockDays overrides quarterly drift while active)
  let nextFuelTier: FuelPriceTier = state.fuelPriceTier;
  let nextFuelMult = state.fuelPriceMult;
  if (nextModifiers.fuelShockDays > 0 && nextModifiers.fuelShockTier) {
    nextFuelTier = nextModifiers.fuelShockTier;
    nextFuelMult = FUEL_PRICE_CONFIG[nextFuelTier].mult;
  } else if (fuelShockJustEnded) {
    nextFuelTier = 'normal';
    nextFuelMult = FUEL_PRICE_CONFIG.normal.mult;
  } else if (nextTotalDays > 0 && nextTotalDays % 90 === 0) {
    const tiers: FuelPriceTier[] = ['low', 'normal', 'elevated', 'spike'];
    const curIdx = tiers.indexOf(state.fuelPriceTier);
    const step = Math.random() < 0.55 ? 1 : -1;
    const nextIdx = Math.max(0, Math.min(tiers.length - 1, curIdx + step));
    nextFuelTier = tiers[nextIdx];
    nextFuelMult = FUEL_PRICE_CONFIG[nextFuelTier].mult;
    if (nextFuelTier !== state.fuelPriceTier) {
      notices = pushNotice(
        notices,
        `Jet fuel market shifted to ${FUEL_PRICE_CONFIG[nextFuelTier].label} (${Math.round(
          nextFuelMult * 100
        )}% baseline).`,
        nextFuelTier === 'spike' || nextFuelTier === 'elevated' ? 'warn' : 'good'
      );
    }
  }

  // Rotate used aircraft market every 60 days
  const nextUsedMarket =
    nextTotalDays > 0 && nextTotalDays % 60 === 0
      ? generateUsedMarket(nextTotalDays)
      : state.usedMarket;

  // Rival AI expansion: reacts to seasonal peaks, high-yield trunks, unmanaged congestion, APAC & Global gateways
  let nextRivals = state.rivals;
  const rivalInterval =
    state.gameMode === 'executive' && congestedCodes.length > 0 ? 25 : 45;
  const maxRivalRoutes = state.globalUnlocked ? 10 : state.apacUnlocked ? 8 : 5;
  if (nextTotalDays > 0 && nextTotalDays % rivalInterval === 0) {
    const rivalIdx = Math.floor((nextTotalDays / rivalInterval) % state.rivals.length);
    const targetRival = state.rivals[rivalIdx];
    if (targetRival && targetRival.routes.length < maxRivalRoutes) {
      const taken = new Set(targetRival.routes.map((r) => r.routeId));
      const congestedSet = new Set(congestedCodes);
      const profitablePlayerIds = new Set(
        state.routes
          .filter((r) => r.dailyProfit > 15_000)
          .map((r) => r.id)
      );

      const eligibleCorridors = RIVAL_CORRIDORS.filter((c) => {
        if (taken.has(routeKey(c.from, c.to))) return false;
        if (c.isApac && !state.apacUnlocked) return false;
        if (c.isGlobal && !state.globalUnlocked) return false;
        if (targetRival.isGlobalRival && !c.isGlobal && !c.isApac) return false;
        if (c.preferredRivalId && c.preferredRivalId !== targetRival.id) return false;
        return true;
      });

      let bestCandidate: RivalCorridorCandidate | undefined;
      let bestScore = -Infinity;
      for (const c of eligibleCorridors) {
        const specA = AIRPORTS_BY_CODE[c.from];
        const specB = AIRPORTS_BY_CODE[c.to];
        if (!specA || !specB) continue;
        const rid = routeKey(c.from, c.to);
        const season = getRouteSeasonProfile(specA, specB, nextMonth);
        const avgBiz = (specA.businessIndex + specB.businessIndex) / 2;

        let score = c.strength * 10;
        if (season.demandMultiplier >= 1.2) score += 14 * (season.demandMultiplier - 1);
        if (avgBiz >= 8.5) score += 4.5;
        if (profitablePlayerIds.has(rid)) score += 6.0;
        if (
          state.gameMode === 'executive' &&
          (congestedSet.has(c.from) || congestedSet.has(c.to))
        ) {
          score += 9.5;
        }
        if (c.isApac && state.apacUnlocked) score += 5.5;
        if (c.isGlobal && state.globalUnlocked) score += 6.5;
        if (c.preferredRivalId === targetRival.id) score += 8.0;

        if (score > bestScore) {
          bestScore = score;
          bestCandidate = c;
        }
      }

      if (bestCandidate) {
        const rid = routeKey(bestCandidate.from, bestCandidate.to);
        nextRivals = state.rivals.map((rv, i) =>
          i === rivalIdx
            ? {
                ...rv,
                routes: [
                  ...rv.routes,
                  {
                    routeId: rid,
                    from: bestCandidate!.from,
                    to: bestCandidate!.to,
                    serviceTier: bestCandidate!.tier,
                    dailyFrequency: bestCandidate!.freq,
                    strength: bestCandidate!.strength,
                  },
                ],
              }
            : rv
        );
        notices = pushNotice(
          notices,
          `${targetRival.name} (${targetRival.code}) launched ${
            bestCandidate.isGlobal
              ? 'intercontinental '
              : bestCandidate.isApac
              ? 'Asia-Pacific '
              : ''
          }flights on ${bestCandidate.from} ⇄ ${bestCandidate.to}.`,
          'info'
        );
      }
    }
  }

  // Evaluate mode-specific end-of-run conditions
  let gameOver: GameOverInfo | null = null;
  if (state.gameMode === 'rush' && rushGridlockAirport) {
    const apName = AIRPORTS_BY_CODE[rushGridlockAirport]?.name ?? rushGridlockAirport;
    gameOver = {
      kind: 'gridlock',
      title: `${rushGridlockAirport} terminal gridlock`,
      detail: `${apName} (${rushGridlockAirport}) stayed overcrowded past the 20-day Rush countdown.`,
      airportCode: rushGridlockAirport,
      daysOperated: nextTotalDays,
      totalPassengers: nextTotalPassengers,
      peakFleetSize: nextPeakFleet,
      finalReputation: Math.round(nextReputation),
      finalCash: nextCash,
    };
  } else if (state.gameMode === 'executive') {
    if (nextReputation <= 0) {
      gameOver = {
        kind: 'ouster',
        title: 'Board ouster',
        detail:
          'Airline reputation dropped to 0% from persistent congestion and delays. The board voted to replace executive leadership.',
        daysOperated: nextTotalDays,
        totalPassengers: nextTotalPassengers,
        peakFleetSize: nextPeakFleet,
        finalReputation: 0,
        finalCash: nextCash,
      };
    } else if (nextInsolvencyDays >= EXECUTIVE_INSOLVENCY_DAYS_LIMIT) {
      gameOver = {
        kind: 'insolvency',
        title: 'Insolvency',
        detail:
          'Cash remained below -$250K for 30 consecutive operating days. Administrators suspended flight operations.',
        daysOperated: nextTotalDays,
        totalPassengers: nextTotalPassengers,
        peakFleetSize: nextPeakFleet,
        finalReputation: Math.round(nextReputation),
        finalCash: nextCash,
      };
    }
  }

  // International codeshare standing check: warn below 50% reputation, suspend if unresolved
  const nextCodeshares: CodeshareAgreement[] = state.codeshares.map((ag) => {
    if (ag.status === 'suspended') return ag;
    const partner = CODESHARE_PARTNERS_BY_ID[ag.partnerId];
    if (!partner) return ag;

    if (nextReputation < partner.suspendReputation) {
      const lowRepDays = ag.lowRepDays + 1;
      if (lowRepDays >= 5 || nextReputation < 40) {
        notices = pushNotice(
          notices,
          `${partner.name} (${partner.hubCode}) suspended your codeshare agreement after reputation fell below ${partner.suspendReputation}%.`,
          'warn'
        );
        return {
          ...ag,
          status: 'suspended',
          lowRepDays,
          suspendedReason: 'reputation',
        };
      }
      if (ag.status === 'active') {
        notices = pushNotice(
          notices,
          `Codeshare warning from ${partner.name} (${partner.hubCode}): reputation below ${partner.suspendReputation}% — recover standing or risk suspension.`,
          'warn'
        );
      }
      return { ...ag, status: 'warned', lowRepDays };
    }

    if (ag.status === 'warned' && nextReputation >= partner.suspendReputation + 5) {
      notices = pushNotice(
        notices,
        `${partner.name} (${partner.hubCode}) lifted the codeshare warning — alliance restored to full standing.`,
        'good'
      );
      return { ...ag, status: 'active', lowRepDays: 0 };
    }

    return { ...ag, lowRepDays: Math.max(0, ag.lowRepDays - 1) };
  });

  const hasFlyingRoutes = state.routes.some((r) => r.activeAircraftCount > 0);
  const nextDaysSinceEvent = hasFlyingRoutes ? state.daysSinceLastEvent + 1 : 0;
  const nextDaysSinceMinor = hasFlyingRoutes ? state.daysSinceLastMinorEvent + 1 : 0;
  const nextDaysSinceGlobal =
    hasFlyingRoutes && (state.apacUnlocked || state.globalUnlocked)
      ? state.daysSinceLastGlobalEvent + 1
      : 0;

  let updated = recalculateNetworkMetrics({
    ...state,
    year: nextYear,
    month: nextMonth,
    day: nextDay,
    totalDays: nextTotalDays,
    cash: nextCash,
    insolvencyDays: nextInsolvencyDays,
    reputation: nextReputation,
    totalPassengersCarried: nextTotalPassengers,
    cumulativeCargoRevenue: state.cumulativeCargoRevenue + state.dailyCargoRevenue,
    winterHighLoadDays: nextWinterHighLoadDays,
    airspaceDetourProfitableDays: nextAirspaceDetourDays,
    peakFleetSize: nextPeakFleet,
    fuelPriceTier: nextFuelTier,
    fuelPriceMult: nextFuelMult,
    usedMarket: nextUsedMarket,
    rivals: nextRivals,
    airports: nextAirports,
    codeshares: nextCodeshares,
    fleet: nextFleet,
    globalModifiers: nextModifiers,
    daysSinceLastEvent: nextDaysSinceEvent,
    daysSinceLastMinorEvent: nextDaysSinceMinor,
    daysSinceLastGlobalEvent: nextDaysSinceGlobal,
    gameOver,
    speed: gameOver ? 0 : state.speed,
    notices,
  });

  if (updated.gameOver) {
    return updated;
  }

  const nowMs = Date.now();

  // Roll major ops crisis first (dual cooldown: in-game days + 35s real-world)
  const triggered = maybeGenerateOpsEvent(updated, nowMs);
  if (triggered) {
    updated = {
      ...updated,
      activeEvent: triggered,
      nextEventSeq: updated.nextEventSeq + 1,
      lastMajorEventRealMs: nowMs,
      resumeSpeed: updated.speed > 0 ? updated.speed : updated.resumeSpeed,
      speed: 0, // pause cleanly while player handles Operations Dispatch
    };
  } else {
    // Roll Middle East & Global NOTAM random events once APAC or GLOBAL is unlocked
    const globalTriggered = maybeGenerateGlobalEvent(updated, nowMs);
    if (globalTriggered) {
      updated = {
        ...updated,
        activeGlobalEvent: globalTriggered,
        nextEventSeq: updated.nextEventSeq + 1,
        lastMajorEventRealMs: nowMs,
        resumeSpeed: updated.speed > 0 ? updated.speed : updated.resumeSpeed,
        speed: 0,
      };
    } else {
      // Minor weather slowdowns / routine delays: auto-handled with non-blocking toast
      const minor = maybeApplyMinorOpsDelay(updated);
      if (minor) {
        const minorRep = Math.max(
          repFloor,
          Math.min(100, updated.reputation + minor.repDelta)
        );
        let minorCash = updated.cash + minor.cashDelta;
        if (updated.gameMode === 'sandbox' && minorCash < SANDBOX_REPLENISH_FLOOR) {
          minorCash = SANDBOX_STARTING_CASH;
        }
        updated = {
          ...updated,
          cash: minorCash,
          reputation: minorRep,
          daysSinceLastMinorEvent: 0,
          notices: minor.notice
            ? pushNotice(updated.notices, minor.notice, 'warn')
            : updated.notices,
        };
      }
    }
  }

  return updated;
}

export function unlockApacGatewaysAction(state: GameState): GameState {
  if (state.apacUnlocked) return state;
  if (!state.apacEligible && state.gameMode !== 'sandbox') {
    return {
      ...state,
      notices: pushNotice(
        state.notices,
        'Acquire an A321XLR / B787-9 or reach 4 active ANZ routes to unlock Asia-Pacific gateways.',
        'warn'
      ),
    };
  }
  return recalculateNetworkMetrics({
    ...state,
    apacUnlocked: true,
    apacEligible: true,
    notices: pushNotice(
      state.notices,
      'Asia-Pacific gateways unlocked! NAN, DPS, SIN, TPE, HKG & HND are now open — switch to APAC map view to launch long-haul flights.',
      'good'
    ),
  });
}

export function unlockGlobalGatewaysAction(state: GameState): GameState {
  if (state.globalUnlocked) return state;
  if (!state.globalEligible && state.gameMode !== 'sandbox') {
    return {
      ...state,
      notices: pushNotice(
        state.notices,
        'Acquire a long-haul widebody (A330-900neo, B787-9, A350-900, or A380-800) to unlock Global gateways.',
        'warn'
      ),
    };
  }
  return recalculateNetworkMetrics({
    ...state,
    apacUnlocked: true,
    apacEligible: true,
    globalUnlocked: true,
    globalEligible: true,
    rivals: ensureGlobalRivalsActivated(state.rivals),
    notices: pushNotice(
      state.notices,
      'Global gateways unlocked! DXB, DOH, LHR, CDG, FRA, LAX, SFO, YVR & JFK are now open — Eurasia Express & Mirage Air have entered the skies.',
      'good'
    ),
  });
}

/**
 * Sets airline-level Northern Airspace (Russia) routing policy:
 * - 'avoid' (default): routes crossing Russian airspace detour south (+14-18% distance/fuel/time), checking range against detoured distance.
 * - 'permit': shorter direct track, but adds $18K/day war-risk surcharge per route, daily reputation drag, and suspends/blocks Western & Japanese codeshares (Nihon Sky & Albion Air).
 */
export function setNorthernAirspacePolicyAction(
  state: GameState,
  policy: NorthernAirspacePolicy
): GameState {
  if (state.northernAirspacePolicy === policy) return state;

  let notices = state.notices;
  let nextCodeshares = state.codeshares;
  let nextFleet = state.fleet;
  let nextTagServices = state.tagServices;

  if (policy === 'permit') {
    const suspendedNames: string[] = [];
    nextCodeshares = state.codeshares.map((ag) => {
      if (ag.status === 'suspended') return ag;
      const partner = CODESHARE_PARTNERS_BY_ID[ag.partnerId];
      if (!partner?.blockedByNorthernOverflight) return ag;
      suspendedNames.push(`${partner.name} (${partner.hubCode})`);
      return {
        ...ag,
        status: 'suspended',
        suspendedReason: 'airspace',
      };
    });

    notices = pushNotice(
      notices,
      suspendedNames.length > 0
        ? `Northern overflight permitted: direct great-circle tracks enabled (+$18K/day war-risk per crossing sector). Suspended codeshares: ${suspendedNames.join(', ')}.`
        : 'Northern overflight permitted: direct great-circle tracks enabled (+$18K/day war-risk, Western/Japanese reputation drag, blocks Nihon Sky & Albion Air codeshares).',
      'warn'
    );
  } else {
    // Switching back to 'avoid': check if any aircraft now exceeds maxRangeKm at the detoured distance
    const affectedRoutes = new Map<string, { route: Route; detouredKm: number }>();
    for (const r of state.routes) {
      const a = AIRPORTS_BY_CODE[r.from];
      const b = AIRPORTS_BY_CODE[r.to];
      if (!a || !b) continue;
      const airspace = computeRouteAirspaceDistance(a, b, 'avoid', state.globalModifiers);
      if (airspace.crossesNorthernAirspace) {
        affectedRoutes.set(r.id, { route: r, detouredKm: airspace.effectiveDistanceKm });
      }
    }

    const unassignedNotes: string[] = [];
    nextFleet = state.fleet.map((ac) => {
      const spec = AIRCRAFT_BY_CODE[ac.specCode];
      if (!spec) return ac;
      const outOfRangeIds = new Set<string>();
      for (const assign of ac.assignments) {
        const info = affectedRoutes.get(assign.routeId);
        if (info && info.detouredKm > spec.maxRangeKm) {
          outOfRangeIds.add(assign.routeId);
          unassignedNotes.push(
            `${ac.registration} off ${info.route.from}⇄${info.route.to} (${info.detouredKm.toLocaleString()} km detour > ${spec.maxRangeKm.toLocaleString()} km range)`
          );
        }
      }
      if (outOfRangeIds.size === 0) return ac;
      const stripped: OwnedAircraft = {
        ...ac,
        assignments: ac.assignments.filter((a) => !outOfRangeIds.has(a.routeId)),
      };
      const pruned = pruneDisconnectedAssignments(stripped, state.routes);
      return {
        ...stripped,
        assignments: pruned.assignments,
      };
    });

    // Drop any tag service whose aircraft was unassigned due to range limit
    const activeAssignmentsByAc = new Map(
      nextFleet.map((ac) => [ac.id, new Set(ac.assignments.map((a) => a.routeId))])
    );
    nextTagServices = state.tagServices.filter((ts) => {
      const assigned = activeAssignmentsByAc.get(ts.aircraftId);
      return Boolean(assigned && assigned.has(ts.leg1RouteId) && assigned.has(ts.leg2RouteId));
    });

    // Restore codeshares suspended solely due to northern overflight if reputation still meets standing
    const restoredNames: string[] = [];
    nextCodeshares = state.codeshares.map((ag) => {
      if (ag.status !== 'suspended' || ag.suspendedReason !== 'airspace') return ag;
      const partner = CODESHARE_PARTNERS_BY_ID[ag.partnerId];
      if (!partner) return ag;
      if (state.reputation >= partner.suspendReputation) {
        restoredNames.push(partner.name);
        return {
          ...ag,
          status: 'active',
          lowRepDays: 0,
          suspendedReason: undefined,
        };
      }
      return { ...ag, suspendedReason: undefined };
    });

    const restoreSuffix =
      restoredNames.length > 0 ? ` Restored ${restoredNames.join(', ')} codeshare.` : '';
    const unassignSuffix =
      unassignedNotes.length > 0 ? ` Auto-unassigned: ${unassignedNotes.join('; ')}.` : '';
    notices = pushNotice(
      notices,
      `Northern Airspace avoidance active: Europe–Asia corridors rerouted south (+14–18% distance/fuel).${restoreSuffix}${unassignSuffix}`,
      unassignedNotes.length > 0 ? 'warn' : 'good'
    );
  }

  return recalculateNetworkMetrics({
    ...state,
    northernAirspacePolicy: policy,
    codeshares: nextCodeshares,
    fleet: nextFleet,
    tagServices: nextTagServices,
    notices,
  });
}

export function openRouteAction(
  state: GameState,
  fromCode: string,
  toCode: string,
  preferredAircraftId?: string
): { state: GameState; routeId: string | null; created?: boolean; error?: string } {
  if (fromCode === toCode) return { state, routeId: null };

  const id = routeKey(fromCode, toCode);
  const existing = state.routes.find((r) => r.id === id);
  if (existing) {
    return { state, routeId: existing.id, created: false };
  }

  const specA = AIRPORTS_BY_CODE[fromCode];
  const specB = AIRPORTS_BY_CODE[toCode];
  if (!specA || !specB) return { state, routeId: null, error: 'Unknown airport' };

  if (
    (specA.isGlobalGateway || specB.isGlobalGateway) &&
    !state.globalUnlocked
  ) {
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          'Global gateways locked — acquire a long-haul widebody (A330-900neo, B787-9, A350-900, or A380-800) to unlock Europe, Middle East, North America & South America.',
          'warn'
        ),
      },
      routeId: null,
      error: 'Global gateways locked',
    };
  }

  if (
    (specA.isApacGateway || specB.isApacGateway) &&
    !state.apacUnlocked
  ) {
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          state.apacEligible
            ? 'Tap "Unlock APAC Gateways" to open international flights to NAN, DPS, SIN, TPE, HKG & HND.'
            : 'Asia-Pacific gateways locked — own an A321XLR/B787-9 or reach 4 active ANZ routes to unlock.',
          'warn'
        ),
      },
      routeId: null,
      error: 'Asia-Pacific gateways locked',
    };
  }

  const airspace = computeRouteAirspaceDistance(
    specA,
    specB,
    state.northernAirspacePolicy,
    state.globalModifiers
  );
  const distanceKm = airspace.distanceKm;
  const effectiveDistanceKm = airspace.effectiveDistanceKm;

  // Default to Full-Service on strong business trunks, Low-Cost on mixed/leisure routes
  const avgBiz = (specA.businessIndex + specB.businessIndex) / 2;
  const defaultTier: ServiceTier = avgBiz >= 8 ? 'full-service' : 'low-cost';
  const draftRoute = {
    id,
    from: fromCode,
    to: toCode,
    distanceKm,
    effectiveDistanceKm,
    serviceTier: defaultTier,
  };

  const eligibleFleet = state.fleet.filter((ac) => {
    if (ac.aogDaysRemaining > 0) return false;
    const spec = AIRCRAFT_BY_CODE[ac.specCode];
    if (!spec) return false;
    if (!checkAircraftRouteCompatibility(spec, specA, specB, effectiveDistanceKm).compatible) {
      return false;
    }
    if (!checkAircraftRouteConnectivity(ac, draftRoute, state.routes).compatible) {
      return false;
    }
    return getMaxAdditionalRoundTrips(ac, draftRoute, state.routes) >= 1;
  });

  let chosen: OwnedAircraft | undefined;

  if (preferredAircraftId) {
    chosen = eligibleFleet.find((ac) => ac.id === preferredAircraftId);
  }

  if (!chosen && eligibleFleet.length > 0) {
    const idleEligible = eligibleFleet
      .filter((ac) => ac.assignments.length === 0)
      .sort(
        (a, b) =>
          AIRCRAFT_BY_CODE[a.specCode].maxRangeKm -
          AIRCRAFT_BY_CODE[b.specCode].maxRangeKm
      );
    if (idleEligible.length > 0) {
      chosen = idleEligible[0];
    } else {
      const spareEligible = [...eligibleFleet].sort(
        (a, b) =>
          getAircraftUtilisation(b, state.routes).remainingHours -
          getAircraftUtilisation(a, state.routes).remainingHours
      );
      chosen = spareEligible[0];
    }
  }

  let initialFreq = 1;
  if (chosen) {
    const spec = AIRCRAFT_BY_CODE[chosen.specCode];
    const rtHours = getRoundTripHours(spec, effectiveDistanceKm, defaultTier);
    const maxHours = getAircraftDailyHoursLimit(spec);
    const maxAdd = getMaxAdditionalRoundTrips(chosen, draftRoute, state.routes);
    const estOd = calculateDirectODDemand(
      specA,
      specB,
      state.airports[fromCode].population,
      state.airports[toCode].population,
      state.month,
      state.reputation
    );
    if (
      chosen.assignments.length === 0 &&
      maxAdd >= 2 &&
      2 * rtHours <= maxHours * 0.55 &&
      estOd.demand >= spec.seats * 2 * 0.85
    ) {
      initialFreq = 2;
    }
  }

  const newRoute: Route = {
    id,
    from: fromCode,
    to: toCode,
    distanceKm,
    effectiveDistanceKm,
    crossesNorthernAirspace: airspace.crossesNorthernAirspace,
    detourPct: airspace.detourPct,
    notamDetourPct: airspace.notamDetourPct,
    pausedByNotam: airspace.pausedByNotam,
    warRiskSurcharge: airspace.warRiskSurcharge,
    serviceTier: defaultTier,
    aircraftIds: chosen ? [chosen.id] : [],
    directDemand: 0,
    connectingDemand: 0,
    totalDemand: 0,
    dailySeats: 0,
    dailyRoundTrips: 0,
    passengersCarried: 0,
    unservedPassengers: 0,
    loadFactor: 0,
    dailyRevenue: 0,
    dailyAncillaryRevenue: 0,
    dailyCargoRevenue: 0,
    dailyCost: 0,
    dailyProfit: 0,
    throttleFactor: 1,
    seasonMultiplier: 1,
    seasonYieldMultiplier: 1,
    hubFeedSpokes: 0,
    hubFeedBonusPct: 0,
    hasDrivingPenalty: distanceKm < 300,
    cancelRiskPct: 1.9,
    knockOnRiskLevel: 'Moderate',
    activeAircraftCount: chosen ? 1 : 0,
    aogAircraftCount: 0,
    playerSharePct: 100,
    rivalOverlap: [],
  };

  const nextFleet = chosen
    ? state.fleet.map((ac) =>
        ac.id === chosen!.id
          ? {
              ...ac,
              assignments: [
                ...ac.assignments,
                { routeId: id, dailyRoundTrips: initialFreq },
              ],
            }
          : ac
      )
    : state.fleet;

  const detourNote =
    airspace.detourPct > 0
      ? ` (${effectiveDistanceKm.toLocaleString()} km w/ +${airspace.detourPct}% airspace detour)`
      : '';
  const noticeMsg = chosen
    ? `Opened ${fromCode} ⇄ ${toCode} (${distanceKm.toLocaleString()} km${detourNote}) with ${chosen.specCode} (${chosen.registration}, ${initialFreq}×/day).`
    : `Opened ${fromCode} ⇄ ${toCode} (${distanceKm.toLocaleString()} km${detourNote}). Assign an idle or connected aircraft with spare daily hours to begin flights.`;

  const nextState = recalculateNetworkMetrics({
    ...state,
    routes: [...state.routes, newRoute],
    fleet: nextFleet,
    notices: pushNotice(state.notices, noticeMsg, chosen ? 'good' : 'warn'),
  });

  return { state: nextState, routeId: id, created: true };
}

export function closeRouteAction(state: GameState, routeId: string): GameState {
  const target = state.routes.find((r) => r.id === routeId);
  if (!target) return state;

  const nextRoutes = state.routes.filter((r) => r.id !== routeId);
  const removedTags = state.tagServices.filter(
    (ts) => ts.leg1RouteId === routeId || ts.leg2RouteId === routeId
  );
  const nextTagServices = state.tagServices.filter(
    (ts) => ts.leg1RouteId !== routeId && ts.leg2RouteId !== routeId
  );

  let notices = pushNotice(
    state.notices,
    removedTags.length > 0
      ? `Closed route ${target.from} ⇄ ${target.to} and unlinked fifth-freedom tag service.`
      : `Closed route ${target.from} ⇄ ${target.to}. Scheduled aircraft hours freed.`,
    'info'
  );

  const nextFleet = state.fleet.map((ac) => {
    const hadRoute = ac.assignments.some((a) => a.routeId === routeId);
    if (!hadRoute) return ac;
    const stripped: OwnedAircraft = {
      ...ac,
      assignments: ac.assignments.filter((a) => a.routeId !== routeId),
    };
    const pruned = pruneDisconnectedAssignments(stripped, nextRoutes);
    if (pruned.droppedRoutes.length > 0) {
      const droppedLabel = pruned.droppedRoutes
        .map((r) => `${r.from}–${r.to}`)
        .join(', ');
      notices = pushNotice(
        notices,
        `Auto-unassigned ${ac.registration} from disconnected sector ${droppedLabel} after closing ${target.from} ⇄ ${target.to}.`,
        'warn'
      );
    }
    return {
      ...stripped,
      assignments: pruned.assignments,
    };
  });

  return recalculateNetworkMetrics({
    ...state,
    routes: nextRoutes,
    tagServices: nextTagServices,
    fleet: nextFleet,
    notices,
  });
}

export function setRouteServiceTierAction(
  state: GameState,
  routeId: string,
  serviceTier: ServiceTier
): GameState {
  const targetRoute = state.routes.find((r) => r.id === routeId);
  if (!targetRoute || targetRoute.serviceTier === serviceTier) return state;

  const nextRoutes = state.routes.map((r) =>
    r.id === routeId ? { ...r, serviceTier } : r
  );
  const updatedRoute = nextRoutes.find((r) => r.id === routeId)!;

  let notices = state.notices;
  const nextFleet = state.fleet.map((ac) => {
    const existing = ac.assignments.find((a) => a.routeId === routeId);
    if (!existing) return ac;

    // Dedicated tag aircraft cap their 1-stop long-haul rotation cleanly at maxHours across all tiers
    if (state.tagServices.some((ts) => ts.aircraftId === ac.id)) {
      return ac;
    }

    const spec = AIRCRAFT_BY_CODE[ac.specCode];
    if (!spec) return ac;
    const maxHours = getAircraftDailyHoursLimit(spec);
    const otherHours = getAircraftUsedHours(ac, nextRoutes, routeId);
    const newRtHours = getRoundTripHours(
      spec,
      getEffectiveRouteDistanceKm(updatedRoute),
      serviceTier
    );
    const totalNeeded = otherHours + existing.dailyRoundTrips * newRtHours;

    if (totalNeeded <= maxHours + HOURS_EPS) {
      return ac;
    }

    const maxFit = Math.floor((maxHours - otherHours + HOURS_EPS) / newRtHours);
    if (maxFit >= 1) {
      notices = pushNotice(
        notices,
        `Adjusted ${ac.registration} on ${updatedRoute.from} ⇄ ${updatedRoute.to} to ${maxFit}×/day to fit ${SERVICE_TIER_CONFIG[serviceTier].label} turnaround buffers.`,
        'info'
      );
      return {
        ...ac,
        assignments: ac.assignments.map((a) =>
          a.routeId === routeId ? { ...a, dailyRoundTrips: maxFit } : a
        ),
      };
    }

    const stripped: OwnedAircraft = {
      ...ac,
      assignments: ac.assignments.filter((a) => a.routeId !== routeId),
    };
    const pruned = pruneDisconnectedAssignments(stripped, nextRoutes);
    const extraDropped =
      pruned.droppedRoutes.length > 0
        ? ` Also unassigned disconnected sector ${pruned.droppedRoutes
            .map((r) => `${r.from}–${r.to}`)
            .join(', ')}.`
        : '';

    notices = pushNotice(
      notices,
      `Unassigned ${ac.registration} from ${updatedRoute.from} ⇄ ${updatedRoute.to} (exceeds ${maxHours}h/day under ${SERVICE_TIER_CONFIG[serviceTier].label}).${extraDropped}`,
      'warn'
    );
    return {
      ...stripped,
      assignments: pruned.assignments,
    };
  });

  return recalculateNetworkMetrics({
    ...state,
    routes: nextRoutes,
    fleet: nextFleet,
    notices,
  });
}

export function assignAircraftToRouteAction(
  state: GameState,
  aircraftId: string,
  routeId: string,
  dailyRoundTrips = 1
): { state: GameState; error?: string } {
  const ac = state.fleet.find((f) => f.id === aircraftId);
  const route = state.routes.find((r) => r.id === routeId);
  if (!ac || !route) return { state, error: 'Invalid selection' };

  const activeTag = state.tagServices.find((ts) => ts.aircraftId === ac.id);
  if (activeTag) {
    const tagLabel = `${activeTag.originCode}–${activeTag.stopoverCode}–${activeTag.gatewayCode}`;
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          `${ac.registration} is operating fifth-freedom tag ${tagLabel}. Unlink the tag first to reschedule.`,
          'warn'
        ),
      },
      error: `Operating tag ${tagLabel}`,
    };
  }

  if (ac.aogDaysRemaining > 0) {
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          `${ac.registration} is in AOG Maintenance (${ac.aogDaysRemaining * 24}h left) and cannot be assigned.`,
          'warn'
        ),
      },
      error: 'Aircraft in AOG maintenance',
    };
  }

  const spec = AIRCRAFT_BY_CODE[ac.specCode];
  const from = AIRPORTS_BY_CODE[route.from];
  const to = AIRPORTS_BY_CODE[route.to];
  const effDistKm = getEffectiveRouteDistanceKm(route);
  const compat = checkAircraftRouteCompatibility(spec, from, to, effDistKm);
  if (!compat.compatible) {
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          `Cannot assign ${ac.specCode}: ${compat.reason}`,
          'warn'
        ),
      },
      error: compat.reason,
    };
  }

  const connectivity = checkAircraftRouteConnectivity(ac, route, state.routes);
  if (!connectivity.compatible) {
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          `Cannot assign ${ac.registration} to ${route.from} ⇄ ${route.to}: ${connectivity.reason}.`,
          'warn'
        ),
      },
      error: connectivity.reason,
    };
  }

  const existingFreq = getAircraftRouteFrequency(ac, routeId);
  const targetFreq = existingFreq > 0 ? existingFreq + dailyRoundTrips : dailyRoundTrips;
  const rtHours = getRoundTripHours(spec, effDistKm, route.serviceTier);
  const maxHours = getAircraftDailyHoursLimit(spec);
  const otherHours = getAircraftUsedHours(ac, state.routes, routeId);
  const neededHours = otherHours + targetFreq * rtHours;

  if (neededHours > maxHours + HOURS_EPS) {
    const avail = Math.max(0, Math.round((maxHours - otherHours) * 10) / 10);
    const req = Math.round(targetFreq * rtHours * 10) / 10;
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          `${ac.registration} needs ${req.toFixed(1)}h/day for ${targetFreq}× ${route.from}⇄${route.to} (${avail.toFixed(1)}h available of ${maxHours}h).`,
          'warn'
        ),
      },
      error: 'Insufficient daily operating hours',
    };
  }

  const nextFleet = state.fleet.map((f) => {
    if (f.id !== aircraftId) return f;
    const nextAssignments =
      existingFreq > 0
        ? f.assignments.map((a) =>
            a.routeId === routeId ? { ...a, dailyRoundTrips: targetFreq } : a
          )
        : [...f.assignments, { routeId, dailyRoundTrips: targetFreq }];
    return {
      ...f,
      assignments: nextAssignments,
      phaseOffset: f.assignments.length === 0 ? Math.random() : f.phaseOffset,
      direction:
        f.assignments.length === 0
          ? Math.random() > 0.5
            ? (1 as const)
            : (-1 as const)
          : f.direction,
    };
  });

  return {
    state: recalculateNetworkMetrics({
      ...state,
      fleet: nextFleet,
    }),
  };
}

export function setAircraftRouteFrequencyAction(
  state: GameState,
  aircraftId: string,
  routeId: string,
  dailyRoundTrips: number
): { state: GameState; error?: string } {
  if (dailyRoundTrips <= 0) {
    const acCheck = state.fleet.find((f) => f.id === aircraftId);
    const removalCheck = acCheck
      ? checkAircraftRouteRemoval(acCheck, routeId, state.routes)
      : { canRemove: true };
    const nextState = unassignAircraftAction(state, aircraftId, routeId);
    return removalCheck.canRemove
      ? { state: nextState }
      : { state: nextState, error: removalCheck.reason };
  }

  const ac = state.fleet.find((f) => f.id === aircraftId);
  const route = state.routes.find((r) => r.id === routeId);
  if (!ac || !route) return { state, error: 'Invalid selection' };

  const activeTag = state.tagServices.find((ts) => ts.aircraftId === ac.id);
  if (activeTag) {
    const tagLabel = `${activeTag.originCode}–${activeTag.stopoverCode}–${activeTag.gatewayCode}`;
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          `${ac.registration} is locked to 1× daily fifth-freedom tag ${tagLabel}. Unlink tag to adjust frequency.`,
          'warn'
        ),
      },
      error: `Operating tag ${tagLabel}`,
    };
  }

  if (ac.aogDaysRemaining > 0) {
    return { state, error: 'Aircraft in AOG maintenance' };
  }

  const spec = AIRCRAFT_BY_CODE[ac.specCode];
  const from = AIRPORTS_BY_CODE[route.from];
  const to = AIRPORTS_BY_CODE[route.to];
  const effDistKm = getEffectiveRouteDistanceKm(route);
  const compat = checkAircraftRouteCompatibility(spec, from, to, effDistKm);
  if (!compat.compatible) {
    return { state, error: compat.reason };
  }

  const connectivity = checkAircraftRouteConnectivity(ac, route, state.routes);
  if (!connectivity.compatible) {
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          `Cannot assign ${ac.registration} to ${route.from} ⇄ ${route.to}: ${connectivity.reason}.`,
          'warn'
        ),
      },
      error: connectivity.reason,
    };
  }

  const rtHours = getRoundTripHours(spec, effDistKm, route.serviceTier);
  const maxHours = getAircraftDailyHoursLimit(spec);
  const otherHours = getAircraftUsedHours(ac, state.routes, routeId);

  if (otherHours + dailyRoundTrips * rtHours > maxHours + HOURS_EPS) {
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          `${ac.registration} cannot exceed ${maxHours.toFixed(0)}h/day operating limit.`,
          'warn'
        ),
      },
      error: 'Insufficient daily operating hours',
    };
  }

  const hasAssignment = ac.assignments.some((a) => a.routeId === routeId);
  const nextFleet = state.fleet.map((f) => {
    if (f.id !== aircraftId) return f;
    const nextAssignments = hasAssignment
      ? f.assignments.map((a) =>
          a.routeId === routeId ? { ...a, dailyRoundTrips } : a
        )
      : [...f.assignments, { routeId, dailyRoundTrips }];
    return { ...f, assignments: nextAssignments };
  });

  return {
    state: recalculateNetworkMetrics({
      ...state,
      fleet: nextFleet,
    }),
  };
}

export function unassignAircraftAction(
  state: GameState,
  aircraftId: string,
  routeId?: string
): GameState {
  const affectedTag = state.tagServices.find(
    (ts) =>
      ts.aircraftId === aircraftId &&
      (!routeId || ts.leg1RouteId === routeId || ts.leg2RouteId === routeId)
  );
  if (routeId && !affectedTag) {
    const targetAc = state.fleet.find((f) => f.id === aircraftId);
    if (targetAc) {
      const removal = checkAircraftRouteRemoval(targetAc, routeId, state.routes);
      if (!removal.canRemove) {
        return {
          ...state,
          notices: pushNotice(
            state.notices,
            `Cannot unassign ${targetAc.registration}: ${removal.reason}`,
            'warn'
          ),
        };
      }
    }
  }

  const nextFleet = state.fleet.map((f) => {
    if (f.id !== aircraftId) return f;
    return {
      ...f,
      assignments: routeId
        ? f.assignments.filter((a) => a.routeId !== routeId)
        : [],
    };
  });
  const nextTagServices = affectedTag
    ? state.tagServices.filter((ts) => ts.id !== affectedTag.id)
    : state.tagServices;
  const nextNotices = affectedTag
    ? pushNotice(
        state.notices,
        `Unlinked fifth-freedom tag ${affectedTag.originCode}–${affectedTag.stopoverCode}–${affectedTag.gatewayCode}.`,
        'info'
      )
    : state.notices;
  return recalculateNetworkMetrics({
    ...state,
    tagServices: nextTagServices,
    fleet: nextFleet,
    notices: nextNotices,
  });
}

function spendCash(state: GameState, cost: number): number {
  const next = state.cash - cost;
  if (state.gameMode === 'sandbox' && next < SANDBOX_REPLENISH_FLOOR) {
    return SANDBOX_STARTING_CASH;
  }
  return next;
}

export function acquireAircraftAction(
  state: GameState,
  specCode: string,
  mode: 'buy' | 'lease'
): { state: GameState; aircraftId: string | null; error?: string } {
  const spec = AIRCRAFT_BY_CODE[specCode];
  if (!spec) return { state, aircraftId: null, error: 'Unknown aircraft' };

  if (spec.usedMarketOnly && state.gameMode !== 'sandbox') {
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          `${spec.code} is only available via the Used Market (or in Sandbox mode).`,
          'warn'
        ),
      },
      aircraftId: null,
      error: 'Used Market only outside Sandbox',
    };
  }

  const upfrontCost = mode === 'buy' ? spec.purchaseCost : spec.monthlyLeaseCost;
  if (state.gameMode !== 'sandbox' && state.cash < upfrontCost) {
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          `Insufficient funds for ${spec.code} (${mode}).`,
          'warn'
        ),
      },
      aircraftId: null,
      error: 'Insufficient cash',
    };
  }

  const primaryHub = Object.values(state.airports).find((a) => a.isPrimaryHub);
  const country = primaryHub
    ? AIRPORTS_BY_CODE[primaryHub.code].country
    : 'AU';

  const id = `ac-${state.nextAircraftSeq}`;
  const registration = makeRegistration(country, state.nextAircraftSeq, spec.code);
  const newPlane: OwnedAircraft = {
    id,
    registration,
    specCode: spec.code,
    ownership: mode === 'buy' ? 'owned' : 'leased',
    assignments: [],
    phaseOffset: Math.random(),
    direction: 1,
    aogDaysRemaining: 0,
    deliveredDay: state.totalDays,
    isUsed: false,
    ageYears: 0,
    condition: 100,
    fuelBurnMult: 1.0,
    faultRiskMult: 1.0,
  };

  const unlocksGlobalNow =
    !state.globalUnlocked && LONG_HAUL_WIDEBODY_CODES.has(spec.code);
  let nextNotices = pushNotice(
    state.notices,
    `${mode === 'buy' ? 'Purchased' : 'Leased'} ${spec.code} (${registration}) — ready for assignment.`,
    'good'
  );
  if (unlocksGlobalNow) {
    nextNotices = pushNotice(
      nextNotices,
      'Long-haul widebody delivered! GLOBAL gateways (DXB, DOH, LHR, CDG, FRA, LAX, SFO, YVR & JFK) unlocked — Eurasia Express & Mirage Air have entered the market.',
      'good'
    );
  }

  const nextState = recalculateNetworkMetrics({
    ...state,
    cash: spendCash(state, upfrontCost),
    fleet: [...state.fleet, newPlane],
    nextAircraftSeq: state.nextAircraftSeq + 1,
    notices: nextNotices,
  });

  return { state: nextState, aircraftId: id };
}

export function buyUsedAircraftAction(
  state: GameState,
  listingId: string
): { state: GameState; aircraftId: string | null; error?: string } {
  const listing = state.usedMarket.find((u) => u.id === listingId);
  if (!listing) return { state, aircraftId: null, error: 'Listing unavailable' };

  if (state.gameMode !== 'sandbox' && state.cash < listing.price) {
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          `Insufficient funds for used ${listing.specCode}.`,
          'warn'
        ),
      },
      aircraftId: null,
      error: 'Insufficient cash',
    };
  }

  const primaryHub = Object.values(state.airports).find((a) => a.isPrimaryHub);
  const country = primaryHub
    ? AIRPORTS_BY_CODE[primaryHub.code].country
    : 'AU';

  const id = `ac-${state.nextAircraftSeq}`;
  const registration = makeRegistration(
    country,
    state.nextAircraftSeq,
    listing.specCode
  );
  const newPlane: OwnedAircraft = {
    id,
    registration,
    specCode: listing.specCode,
    ownership: 'owned',
    assignments: [],
    phaseOffset: Math.random(),
    direction: 1,
    aogDaysRemaining: 0,
    deliveredDay: state.totalDays,
    isUsed: true,
    ageYears: listing.ageYears,
    condition: listing.condition,
    fuelBurnMult: listing.fuelBurnMult,
    faultRiskMult: listing.faultRiskMult,
  };

  const unlocksGlobalNow =
    !state.globalUnlocked && LONG_HAUL_WIDEBODY_CODES.has(listing.specCode);
  let nextNotices = pushNotice(
    state.notices,
    `Acquired used ${listing.specCode} (${registration}, ${listing.ageYears}y) at ${listing.discountPct}% off.`,
    'good'
  );
  if (unlocksGlobalNow) {
    nextNotices = pushNotice(
      nextNotices,
      'Long-haul widebody delivered! GLOBAL gateways (DXB, DOH, LHR, CDG, FRA, LAX, SFO, YVR & JFK) unlocked — Eurasia Express & Mirage Air have entered the market.',
      'good'
    );
  }

  const nextState = recalculateNetworkMetrics({
    ...state,
    cash: spendCash(state, listing.price),
    fleet: [...state.fleet, newPlane],
    usedMarket: state.usedMarket.filter((u) => u.id !== listingId),
    nextAircraftSeq: state.nextAircraftSeq + 1,
    notices: nextNotices,
  });

  return { state: nextState, aircraftId: id };
}

export function setMaintenancePolicyAction(
  state: GameState,
  policy: MaintenancePolicy
): GameState {
  const cfg = MAINTENANCE_POLICY_CONFIG[policy];
  return recalculateNetworkMetrics({
    ...state,
    maintenancePolicy: policy,
    notices: pushNotice(
      state.notices,
      `Maintenance policy set to ${cfg.label}: ${cfg.summary}.`,
      'info'
    ),
  });
}

export function disposeAircraftAction(
  state: GameState,
  aircraftId: string
): GameState {
  const ac = state.fleet.find((f) => f.id === aircraftId);
  if (!ac) return state;
  const spec = AIRCRAFT_BY_CODE[ac.specCode];
  const refund = ac.ownership === 'owned' ? Math.round(spec.purchaseCost * 0.72) : 0;
  const nextFleet = state.fleet.filter((f) => f.id !== aircraftId);
  const nextTagServices = state.tagServices.filter(
    (ts) => ts.aircraftId !== aircraftId
  );

  return recalculateNetworkMetrics({
    ...state,
    cash: state.cash + refund,
    tagServices: nextTagServices,
    fleet: nextFleet,
    notices: pushNotice(
      state.notices,
      ac.ownership === 'owned'
        ? `Sold ${ac.specCode} (${ac.registration}) for $${(refund / 1e6).toFixed(2)}M.`
        : `Returned leased ${ac.specCode} (${ac.registration}).`,
      'info'
    ),
  });
}

export interface EligibleTagLink {
  leg1RouteId: string;
  leg2RouteId: string;
  originCode: string;
  stopoverCode: string;
  gatewayCode: string;
  compatibleAircraft: OwnedAircraft[];
  bestAircraft: OwnedAircraft | null;
  estimatedThroughDemand: number;
}

function getAirportTagTier(code: string): number {
  const spec = AIRPORTS_BY_CODE[code];
  if (!spec) return 0;
  if (!spec.isApacGateway && !spec.isGlobalGateway) return 0; // ANZ
  if (spec.isApacGateway) return 1; // APAC
  if (spec.globalRegion === 'middle-east') return 2; // Middle East stopover
  if (spec.globalRegion === 'north-america') {
    return code === 'JFK' ? 3 : 2; // LAX/SFO/YVR stopover -> JFK gateway
  }
  if (spec.globalRegion === 'south-america') {
    return code === 'SCL' ? 2 : 3; // SCL Andean stopover -> EZE/GRU gateway
  }
  return 3; // Europe (LHR/CDG/FRA)
}

function classifyTagPair(
  rA: Route,
  rB: Route
): {
  leg1: Route;
  leg2: Route;
  originCode: string;
  stopoverCode: string;
  gatewayCode: string;
} | null {
  // Find the single shared stopover airport between rA and rB
  const aCodes = [rA.from, rA.to];
  const bCodes = [rB.from, rB.to];
  const shared = aCodes.filter((c) => bCodes.includes(c));
  if (shared.length !== 1) return null;

  const stopoverCode = shared[0];
  const endA = rA.from === stopoverCode ? rA.to : rA.from;
  const endB = rB.from === stopoverCode ? rB.to : rB.from;
  if (endA === endB) return null;

  const specA = AIRPORTS_BY_CODE[endA];
  const specStop = AIRPORTS_BY_CODE[stopoverCode];
  const specB = AIRPORTS_BY_CODE[endB];
  if (!specA || !specStop || !specB) return null;

  // At least one of the 3 airports must be an international APAC or Global gateway
  const hasIntlGateway =
    Boolean(specA.isApacGateway || specA.isGlobalGateway) ||
    Boolean(specStop.isApacGateway || specStop.isGlobalGateway) ||
    Boolean(specB.isApacGateway || specB.isGlobalGateway);
  if (!hasIntlGateway) return null;

  // Must form a geographically sensible 1-stop corridor (not an absurd backtrack)
  const directDist = greatCircleDistanceKm(specA.lat, specA.lon, specB.lat, specB.lon);
  const detourRatio = (rA.distanceKm + rB.distanceKm) / Math.max(1, directDist);
  if (detourRatio > 1.45) return null;

  // Orient naturally from home/lower tier -> stopover -> distant gateway
  // e.g. AKL -> SYD -> SIN, SYD -> SIN -> LHR, SYD -> DXB -> LHR, AKL -> LAX -> JFK
  const tierA = getAirportTagTier(endA);
  const tierB = getAirportTagTier(endB);
  const aIsOrigin = tierA < tierB ? true : tierB < tierA ? false : rA.distanceKm <= rB.distanceKm;

  const leg1 = aIsOrigin ? rA : rB;
  const leg2 = aIsOrigin ? rB : rA;
  const originCode = aIsOrigin ? endA : endB;
  const gatewayCode = aIsOrigin ? endB : endA;

  return { leg1, leg2, originCode, stopoverCode, gatewayCode };
}

function findCompatibleTagAircraft(
  state: GameState,
  leg1: Route,
  leg2: Route
): OwnedAircraft[] {
  const leg1From = AIRPORTS_BY_CODE[leg1.from];
  const leg1To = AIRPORTS_BY_CODE[leg1.to];
  const leg2From = AIRPORTS_BY_CODE[leg2.from];
  const leg2To = AIRPORTS_BY_CODE[leg2.to];
  if (!leg1From || !leg1To || !leg2From || !leg2To) return [];

  const busyTagAircraft = new Set(state.tagServices.map((ts) => ts.aircraftId));

  return state.fleet
    .filter((ac) => {
      if (ac.aogDaysRemaining > 0) return false;
      if (busyTagAircraft.has(ac.id)) return false;
      const spec = AIRCRAFT_BY_CODE[ac.specCode];
      if (!spec) return false;
      if (
        !checkAircraftRouteCompatibility(
          spec,
          leg1From,
          leg1To,
          getEffectiveRouteDistanceKm(leg1)
        ).compatible
      ) {
        return false;
      }
      if (
        !checkAircraftRouteCompatibility(
          spec,
          leg2From,
          leg2To,
          getEffectiveRouteDistanceKm(leg2)
        ).compatible
      ) {
        return false;
      }
      // Aircraft must not be tied up on unrelated third routes
      const hasUnrelatedRoute = ac.assignments.some(
        (a) => a.routeId !== leg1.id && a.routeId !== leg2.id
      );
      return !hasUnrelatedRoute;
    })
    .sort((a, b) => {
      const aOnLeg2 = getAircraftRouteFrequency(a, leg2.id) > 0 ? 0 : 1;
      const bOnLeg2 = getAircraftRouteFrequency(b, leg2.id) > 0 ? 0 : 1;
      if (aOnLeg2 !== bOnLeg2) return aOnLeg2 - bOnLeg2;
      const aIdle = a.assignments.length === 0 ? 0 : 1;
      const bIdle = b.assignments.length === 0 ? 0 : 1;
      if (aIdle !== bIdle) return aIdle - bIdle;
      return (
        (AIRCRAFT_BY_CODE[b.specCode]?.seats ?? 0) -
        (AIRCRAFT_BY_CODE[a.specCode]?.seats ?? 0)
      );
    });
}

/**
 * Returns eligible one-stop fifth-freedom tag pairings involving `routeId`.
 */
export function getEligibleTagLinksForRoute(
  state: GameState,
  routeId: string
): EligibleTagLink[] {
  const target = state.routes.find((r) => r.id === routeId);
  if (!target || target.tagServiceId) return [];

  const links: EligibleTagLink[] = [];
  for (const other of state.routes) {
    if (other.id === target.id || other.tagServiceId) continue;
    const pair = classifyTagPair(target, other);
    if (!pair) continue;

    const originSpec = AIRPORTS_BY_CODE[pair.originCode];
    const gatewaySpec = AIRPORTS_BY_CODE[pair.gatewayCode];
    const apOrigin = state.airports[pair.originCode];
    const apGateway = state.airports[pair.gatewayCode];
    const od = calculateDirectODDemand(
      originSpec,
      gatewaySpec,
      apOrigin.population,
      apGateway.population,
      state.month,
      state.reputation
    );
    const compatibleAircraft = findCompatibleTagAircraft(
      state,
      pair.leg1,
      pair.leg2
    );

    links.push({
      leg1RouteId: pair.leg1.id,
      leg2RouteId: pair.leg2.id,
      originCode: pair.originCode,
      stopoverCode: pair.stopoverCode,
      gatewayCode: pair.gatewayCode,
      compatibleAircraft,
      bestAircraft: compatibleAircraft[0] ?? null,
      estimatedThroughDemand: Math.max(12, Math.round(od.demand * 0.68)),
    });
  }

  return links.sort((a, b) => {
    const aReady = a.bestAircraft ? 0 : 1;
    const bReady = b.bestAircraft ? 0 : 1;
    if (aReady !== bReady) return aReady - bReady;
    return b.estimatedThroughDemand - a.estimatedThroughDemand;
  });
}

/**
 * Links two connected routes sharing a stopover city into a single one-stop fifth-freedom
 * tag service (e.g. AKL–SYD–SIN, SYD–SIN–LHR, SYD–DXB–LHR, AKL–LAX–JFK) operated by one aircraft.
 */
export function createTagServiceAction(
  state: GameState,
  routeAId: string,
  routeBId: string,
  preferredAircraftId?: string
): { state: GameState; tagServiceId: string | null; error?: string } {
  const rA = state.routes.find((r) => r.id === routeAId);
  const rB = state.routes.find((r) => r.id === routeBId);
  if (!rA || !rB) {
    return { state, tagServiceId: null, error: 'Route not found' };
  }
  if (rA.tagServiceId || rB.tagServiceId) {
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          'One of these sectors is already linked to a fifth-freedom tag service.',
          'warn'
        ),
      },
      tagServiceId: null,
      error: 'Already part of a tag service',
    };
  }

  const pair = classifyTagPair(rA, rB);
  if (!pair) {
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          'Tag services must link two connected routes sharing a stopover city along an international corridor.',
          'warn'
        ),
      },
      tagServiceId: null,
      error: 'Invalid route pairing for fifth-freedom tag',
    };
  }

  const compatible = findCompatibleTagAircraft(state, pair.leg1, pair.leg2);
  const chosen = preferredAircraftId
    ? compatible.find((ac) => ac.id === preferredAircraftId)
    : compatible[0];

  if (!chosen) {
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          `No compatible long-haul aircraft available for ${pair.originCode}–${pair.stopoverCode}–${pair.gatewayCode} (needs range & runway clearance at all 3 airports).`,
          'warn'
        ),
      },
      tagServiceId: null,
      error: 'No compatible long-haul aircraft available',
    };
  }

  const tagId = `tag-${pair.originCode}-${pair.stopoverCode}-${pair.gatewayCode}`;
  const newTag: TagService = {
    id: tagId,
    originCode: pair.originCode,
    stopoverCode: pair.stopoverCode,
    gatewayCode: pair.gatewayCode,
    leg1RouteId: pair.leg1.id,
    leg2RouteId: pair.leg2.id,
    aircraftId: chosen.id,
    leg1LocalDemand: 0,
    leg2LocalDemand: 0,
    throughDemand: 0,
    throughDiscountPct: 32,
    dailySeatsPerLeg: 0,
    leg1LocalPassengers: 0,
    leg2LocalPassengers: 0,
    throughPassengers: 0,
    throughDailyRevenue: 0,
    combinedDailyRevenue: 0,
    combinedDailyCost: 0,
    combinedDailyProfit: 0,
  };

  const nextFleet = state.fleet.map((ac) =>
    ac.id === chosen.id
      ? {
          ...ac,
          assignments: [
            { routeId: pair.leg1.id, dailyRoundTrips: 1 },
            { routeId: pair.leg2.id, dailyRoundTrips: 1 },
          ],
        }
      : ac
  );

  const nextState = recalculateNetworkMetrics({
    ...state,
    fleet: nextFleet,
    tagServices: [...state.tagServices, newTag],
    notices: pushNotice(
      state.notices,
      `Launched fifth-freedom tag ${pair.originCode} → ${pair.stopoverCode} → ${pair.gatewayCode} operated by ${chosen.specCode} (${chosen.registration}).`,
      'good'
    ),
  });

  return { state: nextState, tagServiceId: tagId };
}

/**
 * Unlinks a fifth-freedom tag service, leaving the operating aircraft on its gateway leg.
 */
export function removeTagServiceAction(
  state: GameState,
  tagServiceId: string
): GameState {
  const target = state.tagServices.find((ts) => ts.id === tagServiceId);
  if (!target) return state;

  const nextTagServices = state.tagServices.filter(
    (ts) => ts.id !== tagServiceId
  );
  // Keep the long-haul aircraft on leg2 (gateway) so its daily hours stay within limit
  const nextFleet = state.fleet.map((ac) =>
    ac.id === target.aircraftId
      ? {
          ...ac,
          assignments: ac.assignments.filter(
            (a) => a.routeId !== target.leg1RouteId
          ),
        }
      : ac
  );

  return recalculateNetworkMetrics({
    ...state,
    tagServices: nextTagServices,
    fleet: nextFleet,
    notices: pushNotice(
      state.notices,
      `Unlinked fifth-freedom tag ${target.originCode}–${target.stopoverCode}–${target.gatewayCode}. Aircraft kept on ${target.stopoverCode} ⇄ ${target.gatewayCode}.`,
      'info'
    ),
  });
}

/**
 * Signs an international codeshare agreement with a partner carrier once airline reputation
 * is ≥70%, an active route touches their hub, and Northern Airspace policy does not block them.
 */
export function signCodeshareAction(
  state: GameState,
  partnerId: string
): { state: GameState; error?: string } {
  const partner = CODESHARE_PARTNERS_BY_ID[partnerId];
  if (!partner) return { state, error: 'Unknown partner carrier' };

  if (
    partner.blockedByNorthernOverflight &&
    state.northernAirspacePolicy === 'permit'
  ) {
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          `${partner.name} (${partner.hubCode}) blocks codeshare agreements while Northern Airspace overflight is permitted. Switch routing policy to Avoid restricted airspace first.`,
          'warn'
        ),
      },
      error: 'Blocked by Northern Airspace overflight policy',
    };
  }

  const existing = state.codeshares.find((c) => c.partnerId === partnerId);
  if (existing && existing.status !== 'suspended') {
    return { state, error: 'Codeshare already active' };
  }

  const hasActiveGatewayRoute = state.routes.some(
    (r) =>
      r.activeAircraftCount > 0 &&
      (r.from === partner.hubCode || r.to === partner.hubCode)
  );
  if (!hasActiveGatewayRoute) {
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          `Fly an active route into ${partner.hubCode} before signing a codeshare with ${partner.name}.`,
          'warn'
        ),
      },
      error: `Requires active route into ${partner.hubCode}`,
    };
  }

  if (state.reputation < partner.minReputation) {
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          `${partner.name} requires ≥${partner.minReputation}% reputation (currently ${Math.round(state.reputation)}%).`,
          'warn'
        ),
      },
      error: `Requires ≥${partner.minReputation}% reputation`,
    };
  }

  if (state.gameMode !== 'sandbox' && state.cash < partner.monthlyFee) {
    return {
      state: {
        ...state,
        notices: pushNotice(
          state.notices,
          `Need ${formatMoneyCompact(partner.monthlyFee)} to sign ${partner.name} codeshare.`,
          'warn'
        ),
      },
      error: 'Insufficient cash for partnership fee',
    };
  }

  const newAgreement: CodeshareAgreement = {
    partnerId: partner.id,
    status: 'active',
    signedDay: state.totalDays,
    lowRepDays: 0,
    suspendedReason: undefined,
  };
  const nextCodeshares = existing
    ? state.codeshares.map((c) =>
        c.partnerId === partnerId ? newAgreement : c
      )
    : [...state.codeshares, newAgreement];

  const nextState = recalculateNetworkMetrics({
    ...state,
    cash: spendCash(state, partner.monthlyFee),
    codeshares: nextCodeshares,
    notices: pushNotice(
      state.notices,
      `Signed codeshare with ${partner.name} (${partner.code}) at ${partner.hubCode}: +${partner.feedBonusPct}% passenger & cargo feed (${formatMoneyCompact(partner.monthlyFee)}/mo).`,
      'good'
    ),
  });

  return { state: nextState };
}

/**
 * Cancels an active or warned international codeshare partnership.
 */
export function cancelCodeshareAction(
  state: GameState,
  partnerId: string
): GameState {
  const partner = CODESHARE_PARTNERS_BY_ID[partnerId];
  const existing = state.codeshares.find((c) => c.partnerId === partnerId);
  if (!existing) return state;

  return recalculateNetworkMetrics({
    ...state,
    codeshares: state.codeshares.filter((c) => c.partnerId !== partnerId),
    notices: pushNotice(
      state.notices,
      `Ended codeshare agreement with ${partner?.name ?? partnerId}.`,
      'info'
    ),
  });
}

export function getCodesharePartnerForRoute(route: Pick<Route, 'from' | 'to'>) {
  return CODESHARE_PARTNER_BY_HUB[route.from] ?? CODESHARE_PARTNER_BY_HUB[route.to] ?? null;
}

export function buyGateSlotsAction(
  state: GameState,
  airportCode: string
): GameState {
  const ap = state.airports[airportCode];
  if (!ap) return state;

  const cost = getGateSlotUpgradeCost(ap);
  if (state.gameMode !== 'sandbox' && state.cash < cost) {
    return {
      ...state,
      notices: pushNotice(
        state.notices,
        `Need $${(cost / 1e6).toFixed(2)}M to buy +${GATE_SLOT_BUNDLE_SIZE} slots at ${airportCode}.`,
        'warn'
      ),
    };
  }

  const nextAirports = {
    ...state.airports,
    [airportCode]: {
      ...ap,
      gateSlots: ap.gateSlots + GATE_SLOT_BUNDLE_SIZE,
      extraSlotsPurchased: ap.extraSlotsPurchased + 1,
    },
  };

  return recalculateNetworkMetrics({
    ...state,
    cash: spendCash(state, cost),
    airports: nextAirports,
    notices: pushNotice(
      state.notices,
      `Added +${GATE_SLOT_BUNDLE_SIZE} daily gate slots at ${airportCode} (now ${ap.gateSlots + GATE_SLOT_BUNDLE_SIZE}).`,
      'good'
    ),
  });
}

export function upgradeHubAction(
  state: GameState,
  airportCode: string
): GameState {
  const ap = state.airports[airportCode];
  if (!ap || ap.isHub) return state;

  if (state.gameMode !== 'sandbox' && state.cash < HUB_UPGRADE_COST) {
    return {
      ...state,
      notices: pushNotice(
        state.notices,
        `Need $${(HUB_UPGRADE_COST / 1e6).toFixed(1)}M to establish a secondary hub at ${airportCode}.`,
        'warn'
      ),
    };
  }

  const nextAirports = {
    ...state.airports,
    [airportCode]: {
      ...ap,
      isHub: true,
      isConnected: true,
      gateSlots: ap.gateSlots + HUB_EXTRA_SLOTS,
    },
  };

  return recalculateNetworkMetrics({
    ...state,
    cash: spendCash(state, HUB_UPGRADE_COST),
    airports: nextAirports,
    notices: pushNotice(
      state.notices,
      `Established secondary hub at ${AIRPORTS_BY_CODE[airportCode].name} (${airportCode}) with +${HUB_EXTRA_SLOTS} slots & 1-stop connections!`,
      'good'
    ),
  });
}

export function formatBoardDate(year: number, month: number, day: number): string {
  const mon = MONTH_NAMES[(month - 1) % 12];
  return `${String(day).padStart(2, '0')} ${mon} ${year}`;
}
