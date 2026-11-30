import {
  AIRCRAFT_BY_CODE,
  AIRPORTS_BY_CODE,
  CODESHARE_PARTNERS_BY_ID,
  FUEL_PRICE_CONFIG,
  MAINTENANCE_POLICY_CONFIG,
  SERVICE_TIER_CONFIG,
} from './catalog';
import {
  createEmptyGlobalModifiers,
  createInitialAirports,
  createInitialRivals,
  generateUsedMarket,
  recalculateNetworkMetrics,
} from './simulation';
import type {
  ActiveGlobalEvent,
  ActiveGlobalModifiers,
  ActiveOpsEvent,
  AirportRuntime,
  CodeshareAgreement,
  CodeshareStatus,
  FuelPriceTier,
  GameMode,
  GameState,
  MaintenancePolicy,
  NorthernAirspacePolicy,
  OwnedAircraft,
  RivalAirline,
  Route,
  ServiceTier,
  SimSpeed,
  TagService,
  UsedAircraftListing,
} from '../types/game';

export const ACTIVE_RUN_STORAGE_KEY = 'great_circle_active_run_v1';
export const ACTIVE_RUN_SCHEMA_VERSION = 1;

export interface SavedRunEnvelope {
  schemaVersion: number;
  savedAt: number;
  state: GameState;
}

export interface SavedRunSummary {
  savedAt: number;
  airlineName: string;
  gameMode: GameMode;
  startingHubCode: string;
  year: number;
  month: number;
  day: number;
  totalDays: number;
  fleetCount: number;
  routeCount: number;
  cash: number;
  reputation: number;
}

export interface LoadedActiveRun {
  state: GameState;
  summary: SavedRunSummary;
}

const VALID_GAME_MODES = new Set<GameMode>(['executive', 'rush', 'sandbox']);
const VALID_SPEEDS = new Set<SimSpeed>([0, 1, 2, 4]);
const VALID_CODESHARE_STATUS = new Set<CodeshareStatus>([
  'active',
  'warned',
  'suspended',
]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function asFiniteNumber(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function asNonNegativeInt(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v)
    ? Math.max(0, Math.floor(v))
    : fallback;
}

function asString(v: unknown, fallback: string): string {
  return typeof v === 'string' && v.trim().length > 0 ? v : fallback;
}

export function buildSavedRunSummary(
  state: GameState,
  savedAt: number
): SavedRunSummary {
  return {
    savedAt,
    airlineName: state.airlineName,
    gameMode: state.gameMode,
    startingHubCode: state.startingHubCode,
    year: state.year,
    month: state.month,
    day: state.day,
    totalDays: state.totalDays,
    fleetCount: state.fleet.length,
    routeCount: state.routes.length,
    cash: state.cash,
    reputation: Math.round(state.reputation),
  };
}

export function serializeActiveRun(
  state: GameState,
  nowMs = Date.now()
): SavedRunEnvelope {
  return {
    schemaVersion: ACTIVE_RUN_SCHEMA_VERSION,
    savedAt: nowMs,
    state: {
      ...state,
      dayProgress: 0,
      notices: [],
    },
  };
}

function sanitizeAirports(
  rawAirports: unknown,
  startingHubCode: string
): Record<string, AirportRuntime> {
  const base = createInitialAirports(startingHubCode);
  if (!isRecord(rawAirports)) return base;

  const result: Record<string, AirportRuntime> = {};
  for (const code of Object.keys(base)) {
    const def = base[code];
    const item = rawAirports[code];
    if (!isRecord(item)) {
      result[code] = def;
      continue;
    }
    const gateSlots = Math.max(2, asNonNegativeInt(item.gateSlots, def.gateSlots));
    result[code] = {
      ...def,
      population: Math.max(10_000, asNonNegativeInt(item.population, def.population)),
      gateSlots,
      extraSlotsPurchased: asNonNegativeInt(
        item.extraSlotsPurchased,
        def.extraSlotsPurchased
      ),
      isHub: typeof item.isHub === 'boolean' ? item.isHub : def.isHub,
      isPrimaryHub:
        typeof item.isPrimaryHub === 'boolean'
          ? item.isPrimaryHub
          : code === startingHubCode,
      backlog: Math.max(0, asFiniteNumber(item.backlog, 0)),
      backlogCapacity: gateSlots * 36,
      pressure: Math.max(0, asFiniteNumber(item.pressure, 0)),
      overflowTimer: Math.max(
        0,
        Math.min(100, asFiniteNumber(item.overflowTimer, 0))
      ),
      isConnected:
        typeof item.isConnected === 'boolean' ? item.isConnected : def.isConnected,
    };
  }
  return result;
}

function sanitizeRoutes(rawRoutes: unknown): Route[] | null {
  if (!Array.isArray(rawRoutes)) return null;
  const routes: Route[] = [];
  const seenIds = new Set<string>();

  for (const entry of rawRoutes) {
    if (!isRecord(entry)) continue;
    const id = asString(entry.id, '');
    const from = asString(entry.from, '');
    const to = asString(entry.to, '');
    if (
      !id ||
      seenIds.has(id) ||
      !AIRPORTS_BY_CODE[from] ||
      !AIRPORTS_BY_CODE[to] ||
      from === to
    ) {
      continue;
    }
    const rawTier = entry.serviceTier;
    const serviceTier: ServiceTier =
      typeof rawTier === 'string' && rawTier in SERVICE_TIER_CONFIG
        ? (rawTier as ServiceTier)
        : 'low-cost';
    const distanceKm = Math.max(50, asFiniteNumber(entry.distanceKm, 500));

    seenIds.add(id);
    routes.push({
      id,
      from,
      to,
      distanceKm,
      serviceTier,
      aircraftIds: Array.isArray(entry.aircraftIds)
        ? entry.aircraftIds.filter((x): x is string => typeof x === 'string')
        : [],
      directDemand: asNonNegativeInt(entry.directDemand, 0),
      connectingDemand: asNonNegativeInt(entry.connectingDemand, 0),
      totalDemand: asNonNegativeInt(entry.totalDemand, 0),
      dailySeats: asNonNegativeInt(entry.dailySeats, 0),
      dailyRoundTrips: asNonNegativeInt(entry.dailyRoundTrips, 0),
      passengersCarried: asNonNegativeInt(entry.passengersCarried, 0),
      unservedPassengers: asNonNegativeInt(entry.unservedPassengers, 0),
      loadFactor: Math.max(0, Math.min(1, asFiniteNumber(entry.loadFactor, 0))),
      dailyRevenue: asFiniteNumber(entry.dailyRevenue, 0),
      dailyAncillaryRevenue: asFiniteNumber(entry.dailyAncillaryRevenue, 0),
      dailyCargoRevenue: asFiniteNumber(entry.dailyCargoRevenue, 0),
      dailyCost: asFiniteNumber(entry.dailyCost, 0),
      dailyProfit: asFiniteNumber(entry.dailyProfit, 0),
      throttleFactor: Math.max(0, Math.min(1, asFiniteNumber(entry.throttleFactor, 1))),
      seasonMultiplier: asFiniteNumber(entry.seasonMultiplier, 1),
      seasonYieldMultiplier: asFiniteNumber(entry.seasonYieldMultiplier, 1),
      seasonLabel:
        typeof entry.seasonLabel === 'string' ? entry.seasonLabel : undefined,
      hubFeedSpokes: asNonNegativeInt(entry.hubFeedSpokes, 0),
      hubFeedBonusPct: asNonNegativeInt(entry.hubFeedBonusPct, 0),
      hasDrivingPenalty: Boolean(entry.hasDrivingPenalty),
      cancelRiskPct: asFiniteNumber(entry.cancelRiskPct, 1.9),
      knockOnRiskLevel:
        entry.knockOnRiskLevel === 'High' ||
        entry.knockOnRiskLevel === 'Moderate' ||
        entry.knockOnRiskLevel === 'Low'
          ? entry.knockOnRiskLevel
          : 'Moderate',
      activeAircraftCount: asNonNegativeInt(entry.activeAircraftCount, 0),
      aogAircraftCount: asNonNegativeInt(entry.aogAircraftCount, 0),
      playerSharePct: Math.max(0, Math.min(100, asFiniteNumber(entry.playerSharePct, 100))),
      rivalOverlap: [],
      tagServiceId:
        typeof entry.tagServiceId === 'string' ? entry.tagServiceId : undefined,
      codesharePartnerName:
        typeof entry.codesharePartnerName === 'string'
          ? entry.codesharePartnerName
          : undefined,
      codesharePartnerCode:
        typeof entry.codesharePartnerCode === 'string'
          ? entry.codesharePartnerCode
          : undefined,
      codeshareBonusPct:
        typeof entry.codeshareBonusPct === 'number'
          ? entry.codeshareBonusPct
          : undefined,
    });
  }
  return routes;
}

function sanitizeFleet(
  rawFleet: unknown,
  validRouteIds: Set<string>
): OwnedAircraft[] | null {
  if (!Array.isArray(rawFleet)) return null;
  const fleet: OwnedAircraft[] = [];
  const seenIds = new Set<string>();

  for (const entry of rawFleet) {
    if (!isRecord(entry)) continue;
    const id = asString(entry.id, '');
    const specCode = asString(entry.specCode, '');
    if (!id || seenIds.has(id) || !AIRCRAFT_BY_CODE[specCode]) continue;
    seenIds.add(id);

    const assignments: OwnedAircraft['assignments'] = [];
    if (Array.isArray(entry.assignments)) {
      for (const a of entry.assignments) {
        if (!isRecord(a)) continue;
        const routeId = asString(a.routeId, '');
        const dailyRoundTrips = asNonNegativeInt(a.dailyRoundTrips, 0);
        if (routeId && dailyRoundTrips > 0 && validRouteIds.has(routeId)) {
          assignments.push({ routeId, dailyRoundTrips });
        }
      }
    }

    fleet.push({
      id,
      registration: asString(entry.registration, `VH-${id.slice(-2).toUpperCase()}`),
      specCode,
      ownership: entry.ownership === 'leased' ? 'leased' : 'owned',
      assignments,
      phaseOffset: Math.max(0, Math.min(1, asFiniteNumber(entry.phaseOffset, 0.2))),
      direction: entry.direction === -1 ? -1 : 1,
      aogDaysRemaining: asNonNegativeInt(entry.aogDaysRemaining, 0),
      aogReason: typeof entry.aogReason === 'string' ? entry.aogReason : undefined,
      deliveredDay: asNonNegativeInt(entry.deliveredDay, 0),
      isUsed: Boolean(entry.isUsed),
      ageYears: asNonNegativeInt(entry.ageYears, 1),
      condition: Math.max(10, Math.min(100, asFiniteNumber(entry.condition, 99))),
      fuelBurnMult: Math.max(0.8, Math.min(1.6, asFiniteNumber(entry.fuelBurnMult, 1))),
      faultRiskMult: Math.max(0.5, Math.min(2.5, asFiniteNumber(entry.faultRiskMult, 1))),
    });
  }
  return fleet;
}

function sanitizeTagServices(
  rawTags: unknown,
  validRouteIds: Set<string>,
  validFleetIds: Set<string>
): TagService[] {
  if (!Array.isArray(rawTags)) return [];
  const tags: TagService[] = [];
  const seen = new Set<string>();
  for (const entry of rawTags) {
    if (!isRecord(entry)) continue;
    const id = asString(entry.id, '');
    const originCode = asString(entry.originCode, '');
    const stopoverCode = asString(entry.stopoverCode, '');
    const gatewayCode = asString(entry.gatewayCode, '');
    const leg1RouteId = asString(entry.leg1RouteId, '');
    const leg2RouteId = asString(entry.leg2RouteId, '');
    const aircraftId = asString(entry.aircraftId, '');
    if (
      !id ||
      seen.has(id) ||
      !AIRPORTS_BY_CODE[originCode] ||
      !AIRPORTS_BY_CODE[stopoverCode] ||
      !AIRPORTS_BY_CODE[gatewayCode] ||
      !validRouteIds.has(leg1RouteId) ||
      !validRouteIds.has(leg2RouteId) ||
      !validFleetIds.has(aircraftId)
    ) {
      continue;
    }
    seen.add(id);
    tags.push({
      id,
      originCode,
      stopoverCode,
      gatewayCode,
      leg1RouteId,
      leg2RouteId,
      aircraftId,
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
    });
  }
  return tags;
}

function sanitizeCodeshares(rawCodeshares: unknown): CodeshareAgreement[] {
  if (!Array.isArray(rawCodeshares)) return [];
  const agreements: CodeshareAgreement[] = [];
  const seen = new Set<string>();
  for (const entry of rawCodeshares) {
    if (!isRecord(entry)) continue;
    const partnerId = asString(entry.partnerId, '');
    if (!partnerId || seen.has(partnerId) || !CODESHARE_PARTNERS_BY_ID[partnerId]) {
      continue;
    }
    const status =
      typeof entry.status === 'string' &&
      VALID_CODESHARE_STATUS.has(entry.status as CodeshareStatus)
        ? (entry.status as CodeshareStatus)
        : 'active';
    const suspendedReason =
      entry.suspendedReason === 'reputation' || entry.suspendedReason === 'airspace'
        ? entry.suspendedReason
        : undefined;
    seen.add(partnerId);
    agreements.push({
      partnerId,
      status,
      signedDay: asNonNegativeInt(entry.signedDay, 0),
      lowRepDays: asNonNegativeInt(entry.lowRepDays, 0),
      suspendedReason,
    });
  }
  return agreements;
}

function sanitizeRivals(rawRivals: unknown): RivalAirline[] {
  if (!Array.isArray(rawRivals) || rawRivals.length === 0) {
    return createInitialRivals();
  }
  const rivals: RivalAirline[] = [];
  for (const entry of rawRivals) {
    if (!isRecord(entry)) continue;
    const id = asString(entry.id, '');
    const name = asString(entry.name, '');
    const code = asString(entry.code, '');
    const color = asString(entry.color, '#7B5E7B');
    if (!id || !name || !code) continue;
    const routes = Array.isArray(entry.routes)
      ? entry.routes
          .filter((r): r is Record<string, unknown> => isRecord(r))
          .filter(
            (r) =>
              typeof r.routeId === 'string' &&
              typeof r.from === 'string' &&
              typeof r.to === 'string' &&
              Boolean(AIRPORTS_BY_CODE[r.from]) &&
              Boolean(AIRPORTS_BY_CODE[r.to])
          )
          .map((r) => ({
            routeId: String(r.routeId),
            from: String(r.from),
            to: String(r.to),
            serviceTier:
              typeof r.serviceTier === 'string' && r.serviceTier in SERVICE_TIER_CONFIG
                ? (r.serviceTier as ServiceTier)
                : ('low-cost' as ServiceTier),
            dailyFrequency: Math.max(1, asNonNegativeInt(r.dailyFrequency, 1)),
            strength: Math.max(0.4, Math.min(2, asFiniteNumber(r.strength, 1))),
          }))
      : [];
    rivals.push({
      id,
      name,
      code,
      color,
      reputation: Math.max(20, Math.min(100, asFiniteNumber(entry.reputation, 75))),
      canOverflyNorthernAirspace:
        typeof entry.canOverflyNorthernAirspace === 'boolean'
          ? entry.canOverflyNorthernAirspace
          : id === 'rival-ee'
          ? true
          : undefined,
      isGlobalRival:
        typeof entry.isGlobalRival === 'boolean'
          ? entry.isGlobalRival
          : id === 'rival-ee' || id === 'rival-ma'
          ? true
          : undefined,
      routes,
    });
  }
  return rivals.length > 0 ? rivals : createInitialRivals();
}

function sanitizeUsedMarket(
  rawMarket: unknown,
  totalDays: number
): UsedAircraftListing[] {
  if (!Array.isArray(rawMarket)) return generateUsedMarket(totalDays);
  const listings: UsedAircraftListing[] = [];
  for (const entry of rawMarket) {
    if (!isRecord(entry)) continue;
    const id = asString(entry.id, '');
    const specCode = asString(entry.specCode, '');
    if (!id || !AIRCRAFT_BY_CODE[specCode]) continue;
    listings.push({
      id,
      specCode,
      ageYears: Math.max(1, asNonNegativeInt(entry.ageYears, 8)),
      condition: Math.max(40, Math.min(100, asFiniteNumber(entry.condition, 80))),
      price: Math.max(500_000, asNonNegativeInt(entry.price, 3_000_000)),
      discountPct: Math.max(5, Math.min(80, asNonNegativeInt(entry.discountPct, 35))),
      fuelBurnMult: Math.max(1, Math.min(1.5, asFiniteNumber(entry.fuelBurnMult, 1.14))),
      faultRiskMult: Math.max(1, Math.min(2, asFiniteNumber(entry.faultRiskMult, 1.3))),
      note: asString(entry.note, 'Pre-owned airframe'),
    });
  }
  return listings;
}

function sanitizeActiveEvent(raw: unknown): ActiveOpsEvent | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw.id !== 'number' ||
    typeof raw.title !== 'string' ||
    typeof raw.routeId !== 'string' ||
    typeof raw.aircraftId !== 'string'
  ) {
    return null;
  }
  return raw as unknown as ActiveOpsEvent;
}

function sanitizeActiveGlobalEvent(raw: unknown): ActiveGlobalEvent | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw.id !== 'number' ||
    typeof raw.title !== 'string' ||
    typeof raw.kind !== 'string' ||
    !Array.isArray(raw.choices) ||
    raw.choices.length === 0
  ) {
    return null;
  }
  return raw as unknown as ActiveGlobalEvent;
}

function sanitizeGlobalModifiers(raw: unknown): ActiveGlobalModifiers {
  const empty = createEmptyGlobalModifiers();
  if (!isRecord(raw)) return empty;
  const meNotamDays = asNonNegativeInt(raw.meNotamDays, 0);
  const shamalDays = asNonNegativeInt(raw.shamalDays, 0);
  const fuelShockDays = asNonNegativeInt(raw.fuelShockDays, 0);
  const fareWarDays = asNonNegativeInt(raw.fareWarDays, 0);
  return {
    meNotamDays,
    meNotamMode:
      meNotamDays > 0 && (raw.meNotamMode === 'detour' || raw.meNotamMode === 'pause')
        ? raw.meNotamMode
        : null,
    shamalDays,
    shamalMode:
      shamalDays > 0 && (raw.shamalMode === 'delay' || raw.shamalMode === 'recover')
        ? raw.shamalMode
        : null,
    fuelShockDays,
    fuelShockTier:
      fuelShockDays > 0 &&
      typeof raw.fuelShockTier === 'string' &&
      raw.fuelShockTier in FUEL_PRICE_CONFIG
        ? (raw.fuelShockTier as FuelPriceTier)
        : null,
    fareWarDays,
    fareWarMode:
      fareWarDays > 0 && (raw.fareWarMode === 'match' || raw.fareWarMode === 'premium')
        ? raw.fareWarMode
        : null,
  };
}

/**
 * Validates and hydrates a parsed JSON save payload into a live, fully recalculated GameState.
 * Returns null safely on schema mismatch or corrupt data.
 */
export function validateAndHydrateSavedRun(raw: unknown): LoadedActiveRun | null {
  if (!isRecord(raw)) return null;
  if (raw.schemaVersion !== ACTIVE_RUN_SCHEMA_VERSION) return null;
  const savedAt = asFiniteNumber(raw.savedAt, 0);
  if (savedAt <= 0) return null;

  const st = raw.state;
  if (!isRecord(st)) return null;
  if (st.started !== true) return null;
  if (st.gameOver !== null && st.gameOver !== undefined) return null;

  const gameMode =
    typeof st.gameMode === 'string' && VALID_GAME_MODES.has(st.gameMode as GameMode)
      ? (st.gameMode as GameMode)
      : null;
  if (!gameMode) return null;

  const startingHubCode = asString(st.startingHubCode, '');
  if (!startingHubCode || !AIRPORTS_BY_CODE[startingHubCode]) return null;

  if (typeof st.cash !== 'number' || !Number.isFinite(st.cash)) return null;
  if (typeof st.reputation !== 'number' || !Number.isFinite(st.reputation)) return null;

  const year = asNonNegativeInt(st.year, 0);
  const month = asNonNegativeInt(st.month, 0);
  const day = asNonNegativeInt(st.day, 0);
  if (year < 2020 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 30) {
    return null;
  }

  const routes = sanitizeRoutes(st.routes);
  if (routes === null) return null;
  const validRouteIds = new Set(routes.map((r) => r.id));

  const fleet = sanitizeFleet(st.fleet, validRouteIds);
  if (fleet === null) return null;
  const validFleetIds = new Set(fleet.map((f) => f.id));

  const tagServices = sanitizeTagServices(
    st.tagServices,
    validRouteIds,
    validFleetIds
  );
  const codeshares = sanitizeCodeshares(st.codeshares);
  const totalDays = asNonNegativeInt(st.totalDays, 0);

  const maintPolicy: MaintenancePolicy =
    typeof st.maintenancePolicy === 'string' &&
    st.maintenancePolicy in MAINTENANCE_POLICY_CONFIG
      ? (st.maintenancePolicy as MaintenancePolicy)
      : 'standard';

  const fuelPriceTier: FuelPriceTier =
    typeof st.fuelPriceTier === 'string' && st.fuelPriceTier in FUEL_PRICE_CONFIG
      ? (st.fuelPriceTier as FuelPriceTier)
      : 'normal';

  const northernAirspacePolicy: NorthernAirspacePolicy =
    st.northernAirspacePolicy === 'permit' ? 'permit' : 'avoid';

  const rawSpeed = st.speed as SimSpeed;
  const speed: SimSpeed = VALID_SPEEDS.has(rawSpeed) ? rawSpeed : 1;
  const rawResumeSpeed = st.resumeSpeed as SimSpeed;
  const resumeSpeed: SimSpeed =
    VALID_SPEEDS.has(rawResumeSpeed) && rawResumeSpeed > 0 ? rawResumeSpeed : 1;

  const activeEvent = sanitizeActiveEvent(st.activeEvent);
  const activeGlobalEvent = sanitizeActiveGlobalEvent(st.activeGlobalEvent);
  const globalModifiers = sanitizeGlobalModifiers(st.globalModifiers);

  const hydratedBase: GameState = {
    started: true,
    gameMode,
    startingHubCode,
    airlineName: asString(st.airlineName, 'Southern Cross').slice(0, 24),
    apacUnlocked: Boolean(st.apacUnlocked) || gameMode === 'sandbox',
    apacEligible: Boolean(st.apacEligible) || gameMode === 'sandbox',
    globalUnlocked: Boolean(st.globalUnlocked) || gameMode === 'sandbox',
    globalEligible: Boolean(st.globalEligible) || gameMode === 'sandbox',
    northernAirspacePolicy,
    year,
    month,
    day,
    totalDays,
    dayProgress: 0,
    speed: activeEvent || activeGlobalEvent ? 0 : speed === 0 ? 1 : speed,
    resumeSpeed,
    cash: st.cash,
    insolvencyDays: asNonNegativeInt(st.insolvencyDays, 0),
    dailyRevenue: 0,
    dailyCargoRevenue: 0,
    dailyCost: 0,
    dailyDelayPenalty: 0,
    dailyNetProfit: 0,
    monthlyLeaseTotal: 0,
    monthlyCodeshareTotal: 0,
    reputation: Math.max(0, Math.min(100, st.reputation)),
    dailyPassengers: 0,
    dailyConnectingPassengers: 0,
    totalPassengersCarried: asNonNegativeInt(st.totalPassengersCarried, 0),
    cumulativeCargoRevenue: Math.max(0, asFiniteNumber(st.cumulativeCargoRevenue, 0)),
    weatherEventsResolvedHighRep: asNonNegativeInt(st.weatherEventsResolvedHighRep, 0),
    winterHighLoadDays: asNonNegativeInt(st.winterHighLoadDays, 0),
    airspaceDetourProfitableDays: asNonNegativeInt(st.airspaceDetourProfitableDays, 0),
    globalEventsResolvedCount: asNonNegativeInt(st.globalEventsResolvedCount, 0),
    maxActiveRoutes: asNonNegativeInt(st.maxActiveRoutes, routes.length),
    peakFleetSize: Math.max(fleet.length, asNonNegativeInt(st.peakFleetSize, fleet.length)),
    maintenancePolicy: maintPolicy,
    fuelPriceTier,
    fuelPriceMult: FUEL_PRICE_CONFIG[fuelPriceTier].mult,
    usedMarket: sanitizeUsedMarket(st.usedMarket, totalDays),
    rivals: sanitizeRivals(st.rivals),
    airports: sanitizeAirports(st.airports, startingHubCode),
    routes,
    tagServices,
    codeshares,
    fleet,
    nextAircraftSeq: Math.max(
      fleet.length + 1,
      asNonNegativeInt(st.nextAircraftSeq, fleet.length + 1)
    ),
    nextEventSeq: Math.max(1, asNonNegativeInt(st.nextEventSeq, 1)),
    daysSinceLastEvent: asNonNegativeInt(st.daysSinceLastEvent, 0),
    daysSinceLastMinorEvent: asNonNegativeInt(st.daysSinceLastMinorEvent, 0),
    daysSinceLastGlobalEvent: asNonNegativeInt(st.daysSinceLastGlobalEvent, 0),
    lastMajorEventRealMs: 0,
    activeEvent,
    activeGlobalEvent,
    globalModifiers,
    gameOver: null,
    eventsResolvedCount: asNonNegativeInt(st.eventsResolvedCount, 0),
    notices: [],
  };

  const recalculated = recalculateNetworkMetrics(hydratedBase);
  return {
    state: recalculated,
    summary: buildSavedRunSummary(recalculated, savedAt),
  };
}

export function parseActiveRunJson(jsonText: string): LoadedActiveRun | null {
  try {
    const parsed: unknown = JSON.parse(jsonText);
    return validateAndHydrateSavedRun(parsed);
  } catch {
    return null;
  }
}

export function saveActiveRun(state: GameState): SavedRunSummary | null {
  if (!state.started || state.gameOver !== null) {
    return null;
  }
  const envelope = serializeActiveRun(state);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        ACTIVE_RUN_STORAGE_KEY,
        JSON.stringify(envelope)
      );
    } catch {
      return null;
    }
  }
  return buildSavedRunSummary(state, envelope.savedAt);
}

export function loadActiveRun(): LoadedActiveRun | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ACTIVE_RUN_STORAGE_KEY);
    if (!raw) return null;
    return parseActiveRunJson(raw);
  } catch {
    return null;
  }
}

export function clearActiveRun(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ACTIVE_RUN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export const ACCESSIBILITY_STORAGE_KEY = 'great_circle_accessibility_v1';

export interface AccessibilitySettings {
  differentiateWithoutColour: boolean;
  reduceMotion: boolean;
}

export function getSystemPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function loadAccessibilitySettings(): AccessibilitySettings {
  const defaultReduce = getSystemPrefersReducedMotion();
  if (typeof window === 'undefined') {
    return {
      differentiateWithoutColour: false,
      reduceMotion: defaultReduce,
    };
  }
  try {
    const raw = window.localStorage.getItem(ACCESSIBILITY_STORAGE_KEY);
    if (!raw) {
      return {
        differentiateWithoutColour: false,
        reduceMotion: defaultReduce,
      };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return {
        differentiateWithoutColour: false,
        reduceMotion: defaultReduce,
      };
    }
    return {
      differentiateWithoutColour:
        typeof parsed.differentiateWithoutColour === 'boolean'
          ? parsed.differentiateWithoutColour
          : false,
      reduceMotion:
        typeof parsed.reduceMotion === 'boolean'
          ? parsed.reduceMotion
          : defaultReduce,
    };
  } catch {
    return {
      differentiateWithoutColour: false,
      reduceMotion: defaultReduce,
    };
  }
}

export function saveAccessibilitySettings(
  settings: AccessibilitySettings
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      ACCESSIBILITY_STORAGE_KEY,
      JSON.stringify({
        differentiateWithoutColour: Boolean(settings.differentiateWithoutColour),
        reduceMotion: Boolean(settings.reduceMotion),
      })
    );
  } catch {
    // Ignore storage errors
  }
}
