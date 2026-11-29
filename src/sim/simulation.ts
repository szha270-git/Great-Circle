import {
  AIRCRAFT_BY_CODE,
  AIRPORTS,
  AIRPORTS_BY_CODE,
  HAZARDS_CATALOG,
  MONTH_NAMES,
  SERVICE_TIER_CONFIG,
  formatMoneyCompact,
  getBitreBaseline,
} from './catalog';
import { greatCircleDistanceKm } from './geo';
import type {
  ActiveOpsEvent,
  AircraftSpec,
  AirportRuntime,
  AirportSpec,
  GameState,
  HazardSpec,
  OpsResolutionChoice,
  OwnedAircraft,
  Route,
  ServiceTier,
  ToastNotice,
} from '../types/game';

export const STARTING_CASH = 15_000_000;
export const HUB_UPGRADE_COST = 6_500_000;
export const HUB_EXTRA_SLOTS = 6;
export const GATE_SLOT_BUNDLE_SIZE = 2;

export function getGateSlotUpgradeCost(airport: AirportRuntime): number {
  const base = airport.isHub ? 1_100_000 : 850_000;
  return Math.round(base * Math.pow(1.28, airport.extraSlotsPurchased));
}

export function routeKey(a: string, b: string): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

export function getAircraftDailyRoundTrips(
  spec: AircraftSpec,
  distanceKm: number,
  serviceTier: ServiceTier = 'low-cost'
): number {
  const tierCfg = SERVICE_TIER_CONFIG[serviceTier];
  const effectiveTurnaround = Math.max(
    0.35,
    spec.turnaroundHours + tierCfg.turnaroundBufferHrs
  );
  const oneWayHours = distanceKm / spec.cruiseSpeedKmh + effectiveTurnaround;
  const rt = Math.floor(15.5 / (2 * oneWayHours));
  return Math.max(1, Math.min(4, rt));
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
      reason: `${from.code} runway ${from.runwayLengthM.toLocaleString()}m < ${spec.minRunwayM.toLocaleString()}m`,
    };
  }
  if (to.runwayLengthM < spec.minRunwayM) {
    return {
      compatible: false,
      reason: `${to.code} runway ${to.runwayLengthM.toLocaleString()}m < ${spec.minRunwayM.toLocaleString()}m`,
    };
  }
  return { compatible: true };
}

export function getRouteSeasonMultiplier(
  a: AirportSpec,
  b: AirportSpec,
  month: number
): number {
  let mult = 1.0;

  // Winter ski surge in Queenstown & South Island (Jun-Aug)
  if (month >= 6 && month <= 8) {
    if (a.code === 'ZQN' || b.code === 'ZQN') {
      mult *= 1.65;
    } else if (a.code === 'CHC' || b.code === 'CHC') {
      mult *= 1.18;
    }
  }

  // Mid-year tropical dry-season surge in Cairns & Darwin (Jun-Sep)
  if (month >= 6 && month <= 9) {
    if (
      a.code === 'CNS' ||
      b.code === 'CNS' ||
      a.code === 'DRW' ||
      b.code === 'DRW'
    ) {
      mult *= month === 9 ? 1.35 : 1.55;
    } else if (a.code === 'OOL' || b.code === 'OOL') {
      mult *= 1.16;
    }
  }

  // December / January trans-Tasman & summer holiday peak
  if (month === 12 || month === 1) {
    if (a.country !== b.country) {
      mult *= 1.45;
    }
    if (a.leisureIndex >= 8 || b.leisureIndex >= 8) {
      mult *= 1.2;
    }
  }

  return mult;
}

/**
 * Lightweight gravity model for daily two-way O&D demand between two ANZ cities.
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
  hasDrivingPenalty: boolean;
} {
  const distanceKm = greatCircleDistanceKm(a.lat, a.lon, b.lat, b.lon);

  const effPopA = popA + a.leisureIndex * a.leisureIndex * 8500;
  const effPopB = popB + b.leisureIndex * b.leisureIndex * 8500;

  const popFactor =
    Math.pow(effPopA / 1_000_000, 0.56) * Math.pow(effPopB / 1_000_000, 0.56);

  const distDecay = Math.pow(Math.max(distanceKm, 250) / 750, -0.34);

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

  const transTasman = a.country !== b.country ? 1.12 : 1.0;

  const seasonMultiplier = getRouteSeasonMultiplier(a, b, month);
  const repFactor = 0.72 + 0.36 * (reputation / 100);

  const raw =
    78 *
    popFactor *
    distDecay *
    drivingFactor *
    affinity *
    transTasman *
    seasonMultiplier *
    repFactor;

  return {
    demand: Math.max(14, Math.round(raw)),
    distanceKm,
    seasonMultiplier,
    hasDrivingPenalty,
  };
}

function makeRegistration(country: 'AU' | 'NZ', seq: number, specCode: string): string {
  const prefix = country === 'NZ' ? 'ZK' : 'VH';
  const letter = specCode[0] ?? 'A';
  const suffix = String(seq).padStart(2, '0');
  return `${prefix}-${letter}${suffix}`;
}

export function createInitialAirports(hubCode?: string): Record<string, AirportRuntime> {
  const map: Record<string, AirportRuntime> = {};
  for (const spec of AIRPORTS) {
    const isPrimary = spec.code === hubCode;
    map[spec.code] = {
      code: spec.code,
      population: spec.basePopulation,
      gateSlots: spec.initialGateSlots,
      extraSlotsPurchased: 0,
      isHub: isPrimary,
      isPrimaryHub: isPrimary,
      usedSlots: 0,
      backlog: 0,
      backlogCapacity: spec.initialGateSlots * 36,
      pressure: 0,
      isConnected: isPrimary,
      dailyUnserved: 0,
      dailyDelayPenalty: 0,
      dailyPassengersHandled: 0,
    };
  }
  return map;
}

export function createPreStartState(): GameState {
  return {
    started: false,
    year: 2026,
    month: 1,
    day: 1,
    totalDays: 0,
    dayProgress: 0,
    speed: 1,
    resumeSpeed: 1,
    cash: STARTING_CASH,
    dailyRevenue: 0,
    dailyCost: 0,
    dailyDelayPenalty: 0,
    dailyNetProfit: 0,
    monthlyLeaseTotal: 0,
    reputation: 82,
    dailyPassengers: 0,
    dailyConnectingPassengers: 0,
    airports: createInitialAirports(),
    routes: [],
    fleet: [],
    nextAircraftSeq: 1,
    nextEventSeq: 1,
    daysSinceLastEvent: 0,
    daysSinceLastMinorEvent: 0,
    lastMajorEventRealMs: 0,
    activeEvent: null,
    eventsResolvedCount: 0,
    notices: [],
  };
}

export function startGameWithHub(hubCode: string): GameState {
  const hubSpec = AIRPORTS_BY_CODE[hubCode] ?? AIRPORTS_BY_CODE.SYD;
  const country = hubSpec.country;

  const starterFleet: OwnedAircraft[] = [
    {
      id: 'ac-1',
      registration: makeRegistration(country, 1, 'ATR-72'),
      specCode: 'ATR-72',
      ownership: 'owned',
      assignedRouteId: null,
      phaseOffset: 0.12,
      direction: 1,
      aogDaysRemaining: 0,
      deliveredDay: 0,
    },
    {
      id: 'ac-2',
      registration: makeRegistration(country, 2, 'E190-E2'),
      specCode: 'E190-E2',
      ownership: 'owned',
      assignedRouteId: null,
      phaseOffset: 0.58,
      direction: -1,
      aogDaysRemaining: 0,
      deliveredDay: 0,
    },
  ];

  const base: GameState = {
    started: true,
    year: 2026,
    month: 1,
    day: 1,
    totalDays: 0,
    dayProgress: 0,
    speed: 1,
    resumeSpeed: 1,
    cash: STARTING_CASH,
    dailyRevenue: 0,
    dailyCost: 0,
    dailyDelayPenalty: 0,
    dailyNetProfit: 0,
    monthlyLeaseTotal: 0,
    reputation: 82,
    dailyPassengers: 0,
    dailyConnectingPassengers: 0,
    airports: createInitialAirports(hubSpec.code),
    routes: [],
    fleet: starterFleet,
    nextAircraftSeq: 3,
    nextEventSeq: 1,
    daysSinceLastEvent: 0,
    daysSinceLastMinorEvent: 0,
    lastMajorEventRealMs: 0,
    activeEvent: null,
    eventsResolvedCount: 0,
    notices: [
      {
        id: 1,
        message: `Hub opened at ${hubSpec.name} (${hubSpec.code}). Drag from ${hubSpec.code} to any city to launch your first route.`,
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

  const activeRouteByPair = new Map<string, Route>();
  const adj = new Map<string, Set<string>>();

  const nextRoutes: Route[] = state.routes.map((r) => {
    const clone: Route = {
      ...r,
      connectingDemand: 0,
      activeAircraftCount: 0,
      aogAircraftCount: 0,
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
      clone.activeAircraftCount += 1;
      const spec = AIRCRAFT_BY_CODE[ac.specCode];
      if (!spec) continue;
      rtSum += getAircraftDailyRoundTrips(spec, clone.distanceKm, clone.serviceTier);
    }

    clone.dailyRoundTrips = rtSum;
    airports[clone.from].usedSlots += rtSum;
    airports[clone.to].usedSlots += rtSum;

    if (clone.activeAircraftCount > 0) {
      activeRouteByPair.set(key, clone);
      if (!adj.has(clone.from)) adj.set(clone.from, new Set());
      if (!adj.has(clone.to)) adj.set(clone.to, new Set());
      adj.get(clone.from)!.add(clone.to);
      adj.get(clone.to)!.add(clone.from);
    }

    return clone;
  });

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
      if (activeRouteByPair.has(routeKey(codeA, codeB))) continue;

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

  let dailyRevenue = 0;
  let dailyCost = 0;
  let dailyPassengers = 0;

  for (const r of nextRoutes) {
    const specA = AIRPORTS_BY_CODE[r.from];
    const specB = AIRPORTS_BY_CODE[r.to];
    const apA = airports[r.from];
    const apB = airports[r.to];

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

    r.directDemand = Math.round(od.demand * tierDemandMult);
    r.connectingDemand = Math.round(r.connectingDemand * tierDemandMult);
    r.totalDemand = r.directDemand + r.connectingDemand;
    r.seasonMultiplier = od.seasonMultiplier;
    r.hasDrivingPenalty = od.hasDrivingPenalty;

    // BITRE corridor risk & service-tier turnaround knock-on indicator
    const bitre = getBitreBaseline(r.id);
    const effectiveCancelRate = bitre.cancelRate * (0.75 + 0.25 * tierCfg.knockOnRiskMult);
    r.cancelRiskPct = Number((effectiveCancelRate * 100).toFixed(1));
    const knockScore = bitre.delayRate * tierCfg.knockOnRiskMult;
    r.knockOnRiskLevel =
      knockScore >= 0.36 ? 'High' : knockScore >= 0.22 ? 'Moderate' : 'Low';

    // Gate-slot cap throttling
    const ratioA = apA.usedSlots > apA.gateSlots ? apA.gateSlots / apA.usedSlots : 1;
    const ratioB = apB.usedSlots > apB.gateSlots ? apB.gateSlots / apB.usedSlots : 1;
    r.throttleFactor = Math.min(ratioA, ratioB);

    let rawSeats = 0;
    let routeFlightCost = 0;

    for (const acId of r.aircraftIds) {
      const ac = fleetById[acId];
      if (!ac || ac.aogDaysRemaining > 0) continue;
      const acSpec = AIRCRAFT_BY_CODE[ac.specCode];
      if (!acSpec) continue;
      const rt = getAircraftDailyRoundTrips(acSpec, r.distanceKm, r.serviceTier);
      rawSeats += acSpec.seats * 2 * rt;
      const legs = 2 * rt;
      routeFlightCost +=
        legs * (r.distanceKm * acSpec.operatingCostPerKm + acSpec.landingFee);
    }

    r.dailySeats = Math.round(rawSeats * r.throttleFactor);
    r.passengersCarried = Math.min(r.totalDemand, r.dailySeats);
    r.unservedPassengers = Math.max(0, r.totalDemand - r.passengersCarried);
    r.loadFactor = r.dailySeats > 0 ? r.passengersCarried / r.dailySeats : 0;

    // Ticket yield + ancillary revenue minus per-passenger service cost
    const baseFare =
      42 + r.distanceKm * 0.098 * (r.distanceKm > 1600 ? 0.92 : 1.0);
    const repYield = 0.85 + 0.2 * (state.reputation / 100);
    const ticketPrice = baseFare * tierCfg.baseFareMult * repYield;

    const ticketRevenue = r.passengersCarried * ticketPrice;
    const ancillaryRevenue = r.passengersCarried * tierCfg.ancillaryPerPax;
    const paxServiceCost = r.passengersCarried * tierCfg.serviceCostPerPax;

    r.dailyAncillaryRevenue = Math.round(ancillaryRevenue);
    r.dailyRevenue = Math.round(ticketRevenue + ancillaryRevenue);
    r.dailyCost = Math.round(routeFlightCost + paxServiceCost);
    r.dailyProfit = r.dailyRevenue - r.dailyCost;

    dailyRevenue += r.dailyRevenue;
    dailyCost += r.dailyCost;
    dailyPassengers += r.passengersCarried;

    apA.dailyUnserved += r.unservedPassengers * 0.5;
    apB.dailyUnserved += r.unservedPassengers * 0.5;
    apA.dailyPassengersHandled += r.passengersCarried * 0.5;
    apB.dailyPassengersHandled += r.passengersCarried * 0.5;
  }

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
  const dailyNetProfit =
    dailyRevenue - dailyCost - dailyDelayPenalty - dailyLeaseEquivalent;

  return {
    ...state,
    airports,
    routes: nextRoutes,
    dailyRevenue,
    dailyCost,
    dailyDelayPenalty,
    dailyNetProfit,
    monthlyLeaseTotal,
    dailyPassengers,
    dailyConnectingPassengers: totalConnectingPax,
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
      (ac) => ac.assignedRouteId === route.id && ac.aogDaysRemaining === 0
    );
    const hasSeasonedPlane = routePlanes.some(
      (ac) => state.totalDays - ac.deliveredDay >= NEW_AIRCRAFT_GRACE_DAYS
    );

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
          ? 0.75 + 0.15 * tierCfg.knockOnRiskMult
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
    if (ac.assignedRouteId !== route.id || ac.aogDaysRemaining > 0) return false;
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
  const sparePlane = state.fleet.find((ac) => {
    if (ac.assignedRouteId !== null || ac.aogDaysRemaining > 0) return false;
    const sp = AIRCRAFT_BY_CODE[ac.specCode];
    return checkAircraftRouteCompatibility(sp, fromSpec, toSpec, route.distanceKm)
      .compatible;
  });

  const operationalCost =
    Math.round(
      randBetween(
        hazard.operationalCostRange[0],
        hazard.operationalCostRange[1]
      ) / 1000
    ) * 1000;

  const aogDays =
    hazard.causesAOG && hazard.aogDaysRange
      ? Math.floor(randBetween(hazard.aogDaysRange[0], hazard.aogDaysRange[1] + 0.99))
      : 0;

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
      note: 'Swaps idle spare aircraft onto route immediately to restore flights.',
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

  let nextRoutes = state.routes;

  // If player chose Dispatch Spare, immediately put the idle spare plane on the affected route
  if (choice.kind === 'dispatch-spare' && event.spareAircraftId) {
    const spareId = event.spareAircraftId;
    nextFleet = nextFleet.map((ac) =>
      ac.id === spareId
        ? { ...ac, assignedRouteId: event.routeId, phaseOffset: Math.random() }
        : ac
    );
    nextRoutes = nextRoutes.map((r) =>
      r.id === event.routeId && !r.aircraftIds.includes(spareId)
        ? { ...r, aircraftIds: [...r.aircraftIds, spareId] }
        : r
    );
  }

  const nextReputation = Math.max(
    20,
    Math.min(100, state.reputation + preview.repDelta)
  );
  const nextCash = state.cash + preview.cashDelta;

  const aogSuffix =
    event.aogDays > 0
      ? ` ${event.aircraftReg} in AOG maintenance (${event.aogDays * 24}h).`
      : '';
  const summaryMsg = `Dispatch resolved (${event.routeLabel}): ${formatMoneyCompact(
    preview.cashDelta,
    true
  )}, Rep ${preview.repDelta >= 0 ? `+${preview.repDelta}%` : `${preview.repDelta}%`}.${aogSuffix}`;

  return recalculateNetworkMetrics({
    ...state,
    cash: nextCash,
    reputation: nextReputation,
    fleet: nextFleet,
    routes: nextRoutes,
    activeEvent: null,
    daysSinceLastEvent: 0,
    lastMajorEventRealMs: Date.now(),
    eventsResolvedCount: state.eventsResolvedCount + 1,
    speed: state.resumeSpeed > 0 ? state.resumeSpeed : 1,
    notices: pushNotice(
      state.notices,
      summaryMsg,
      preview.repDelta >= 0 ? 'good' : 'warn'
    ),
  });
}

/**
 * Advances simulation by 1 full in-game day (decrementing AOG timers, checking hazards,
 * and triggering monthly population compounding & lease charges every 30 days).
 */
export function stepOneDay(prevState: GameState): GameState {
  if (prevState.activeEvent) return prevState;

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

  const spareSeatsByAirport: Record<string, number> = {};
  for (const r of state.routes) {
    const spare = Math.max(0, r.dailySeats - r.passengersCarried);
    spareSeatsByAirport[r.from] = (spareSeatsByAirport[r.from] ?? 0) + spare * 0.5;
    spareSeatsByAirport[r.to] = (spareSeatsByAirport[r.to] ?? 0) + spare * 0.5;
  }

  let repDelta = 0;
  let amberCount = 0;
  let redCount = 0;
  const nextAirports: Record<string, AirportRuntime> = {};

  for (const code of Object.keys(state.airports)) {
    const ap = state.airports[code];
    if (!ap.isConnected) {
      nextAirports[code] = { ...ap, backlog: 0, pressure: 0 };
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
      repDelta -= 0.35;
    } else if (pressure >= 0.48) {
      amberCount += 1;
      repDelta -= 0.12;
    }

    nextAirports[code] = {
      ...ap,
      backlog,
      pressure,
    };
  }

  if (
    redCount === 0 &&
    amberCount === 0 &&
    state.routes.some((r) => r.activeAircraftCount > 0)
  ) {
    repDelta += 0.2;
  }

  const nextReputation = Math.max(20, Math.min(100, state.reputation + repDelta));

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

    for (const spec of AIRPORTS) {
      const ap = nextAirports[spec.code];
      const monthlyFactor = Math.pow(1 + spec.annualGrowthRate, 1 / 12);
      nextAirports[spec.code] = {
        ...ap,
        population: Math.round(ap.population * monthlyFactor),
      };
    }

    if (state.monthlyLeaseTotal > 0) {
      nextCash -= state.monthlyLeaseTotal;
    }

    if (nextMonth === 6) {
      notices = pushNotice(
        notices,
        'Jun–Aug peak: Queenstown ski (+65%), Cairns/Darwin dry season (+55%), AKL winter fog risk.',
        'info'
      );
    } else if (nextMonth === 12) {
      notices = pushNotice(
        notices,
        'Summer surge: Trans-Tasman demand +45% across Dec–Jan; watch QLD/CNS thunderstorm cells.',
        'info'
      );
    } else if (nextMonth === 1 && nextYear > 2026) {
      notices = pushNotice(
        notices,
        `Happy ${nextYear}! ANZ city populations have compounded another full year.`,
        'good'
      );
    }
  }

  const hasFlyingRoutes = state.routes.some((r) => r.activeAircraftCount > 0);
  const nextDaysSinceEvent = hasFlyingRoutes ? state.daysSinceLastEvent + 1 : 0;
  let nextDaysSinceMinor = hasFlyingRoutes ? state.daysSinceLastMinorEvent + 1 : 0;

  let updated = recalculateNetworkMetrics({
    ...state,
    year: nextYear,
    month: nextMonth,
    day: nextDay,
    totalDays: state.totalDays + 1,
    cash: nextCash,
    reputation: nextReputation,
    airports: nextAirports,
    fleet: nextFleet,
    daysSinceLastEvent: nextDaysSinceEvent,
    daysSinceLastMinorEvent: nextDaysSinceMinor,
    notices,
  });

  const nowMs = Date.now();

  // Roll major crisis first (dual cooldown: in-game days + 35s real-world)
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
    // Minor weather slowdowns / routine delays: auto-handled with non-blocking toast
    const minor = maybeApplyMinorOpsDelay(updated);
    if (minor) {
      updated = {
        ...updated,
        cash: updated.cash + minor.cashDelta,
        reputation: Math.max(20, Math.min(100, updated.reputation + minor.repDelta)),
        daysSinceLastMinorEvent: 0,
        notices: minor.notice
          ? pushNotice(updated.notices, minor.notice, 'warn')
          : updated.notices,
      };
    }
  }

  return updated;
}

export function openRouteAction(
  state: GameState,
  fromCode: string,
  toCode: string,
  preferredAircraftId?: string
): { state: GameState; routeId: string | null; error?: string } {
  if (fromCode === toCode) return { state, routeId: null };

  const id = routeKey(fromCode, toCode);
  const existing = state.routes.find((r) => r.id === id);
  if (existing) {
    return { state, routeId: existing.id };
  }

  const specA = AIRPORTS_BY_CODE[fromCode];
  const specB = AIRPORTS_BY_CODE[toCode];
  if (!specA || !specB) return { state, routeId: null, error: 'Unknown airport' };

  const distanceKm = greatCircleDistanceKm(specA.lat, specA.lon, specB.lat, specB.lon);

  const idleAircraft = state.fleet.filter(
    (ac) => ac.assignedRouteId === null && ac.aogDaysRemaining === 0
  );
  let chosen: OwnedAircraft | undefined;

  if (preferredAircraftId) {
    const candidate = idleAircraft.find((ac) => ac.id === preferredAircraftId);
    if (candidate) {
      const spec = AIRCRAFT_BY_CODE[candidate.specCode];
      if (checkAircraftRouteCompatibility(spec, specA, specB, distanceKm).compatible) {
        chosen = candidate;
      }
    }
  }

  if (!chosen) {
    const compatibleIdle = idleAircraft.filter((ac) => {
      const spec = AIRCRAFT_BY_CODE[ac.specCode];
      return checkAircraftRouteCompatibility(spec, specA, specB, distanceKm).compatible;
    });
    compatibleIdle.sort(
      (a, b) =>
        AIRCRAFT_BY_CODE[a.specCode].maxRangeKm -
        AIRCRAFT_BY_CODE[b.specCode].maxRangeKm
    );
    chosen = compatibleIdle[0];
  }

  // Default to Full-Service on strong business trunks, Low-Cost on mixed/leisure routes
  const avgBiz = (specA.businessIndex + specB.businessIndex) / 2;
  const defaultTier: ServiceTier = avgBiz >= 8 ? 'full-service' : 'low-cost';

  const newRoute: Route = {
    id,
    from: fromCode,
    to: toCode,
    distanceKm,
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
    dailyCost: 0,
    dailyProfit: 0,
    throttleFactor: 1,
    seasonMultiplier: 1,
    hasDrivingPenalty: distanceKm < 300,
    cancelRiskPct: 1.9,
    knockOnRiskLevel: 'Moderate',
    activeAircraftCount: chosen ? 1 : 0,
    aogAircraftCount: 0,
  };

  const nextFleet = chosen
    ? state.fleet.map((ac) =>
        ac.id === chosen!.id ? { ...ac, assignedRouteId: id } : ac
      )
    : state.fleet;

  const noticeMsg = chosen
    ? `Opened ${fromCode} ⇄ ${toCode} (${distanceKm.toLocaleString()} km) with ${chosen.specCode} (${chosen.registration}).`
    : `Opened ${fromCode} ⇄ ${toCode} (${distanceKm.toLocaleString()} km). Assign a compatible aircraft to begin flights.`;

  const nextState = recalculateNetworkMetrics({
    ...state,
    routes: [...state.routes, newRoute],
    fleet: nextFleet,
    notices: pushNotice(state.notices, noticeMsg, chosen ? 'good' : 'warn'),
  });

  return { state: nextState, routeId: id };
}

export function closeRouteAction(state: GameState, routeId: string): GameState {
  const target = state.routes.find((r) => r.id === routeId);
  if (!target) return state;

  const nextFleet = state.fleet.map((ac) =>
    ac.assignedRouteId === routeId ? { ...ac, assignedRouteId: null } : ac
  );
  const nextRoutes = state.routes.filter((r) => r.id !== routeId);

  return recalculateNetworkMetrics({
    ...state,
    routes: nextRoutes,
    fleet: nextFleet,
    notices: pushNotice(
      state.notices,
      `Closed route ${target.from} ⇄ ${target.to}. Aircraft returned to idle.`,
      'info'
    ),
  });
}

export function setRouteServiceTierAction(
  state: GameState,
  routeId: string,
  serviceTier: ServiceTier
): GameState {
  const nextRoutes = state.routes.map((r) =>
    r.id === routeId ? { ...r, serviceTier } : r
  );
  return recalculateNetworkMetrics({ ...state, routes: nextRoutes });
}

export function assignAircraftToRouteAction(
  state: GameState,
  aircraftId: string,
  routeId: string
): { state: GameState; error?: string } {
  const ac = state.fleet.find((f) => f.id === aircraftId);
  const route = state.routes.find((r) => r.id === routeId);
  if (!ac || !route) return { state, error: 'Invalid selection' };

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
  const compat = checkAircraftRouteCompatibility(spec, from, to, route.distanceKm);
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

  const nextRoutes = state.routes.map((r) => {
    const without = r.aircraftIds.filter((id) => id !== aircraftId);
    if (r.id === routeId) {
      return { ...r, aircraftIds: [...without, aircraftId] };
    }
    return { ...r, aircraftIds: without };
  });

  const nextFleet = state.fleet.map((f) =>
    f.id === aircraftId
      ? {
          ...f,
          assignedRouteId: routeId,
          phaseOffset: Math.random(),
          direction: Math.random() > 0.5 ? (1 as const) : (-1 as const),
        }
      : f
  );

  return {
    state: recalculateNetworkMetrics({
      ...state,
      routes: nextRoutes,
      fleet: nextFleet,
    }),
  };
}

export function unassignAircraftAction(
  state: GameState,
  aircraftId: string
): GameState {
  const nextRoutes = state.routes.map((r) => ({
    ...r,
    aircraftIds: r.aircraftIds.filter((id) => id !== aircraftId),
  }));
  const nextFleet = state.fleet.map((f) =>
    f.id === aircraftId ? { ...f, assignedRouteId: null } : f
  );
  return recalculateNetworkMetrics({
    ...state,
    routes: nextRoutes,
    fleet: nextFleet,
  });
}

export function acquireAircraftAction(
  state: GameState,
  specCode: string,
  mode: 'buy' | 'lease'
): { state: GameState; aircraftId: string | null; error?: string } {
  const spec = AIRCRAFT_BY_CODE[specCode];
  if (!spec) return { state, aircraftId: null, error: 'Unknown aircraft' };

  const upfrontCost = mode === 'buy' ? spec.purchaseCost : spec.monthlyLeaseCost;
  if (state.cash < upfrontCost) {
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
    assignedRouteId: null,
    phaseOffset: Math.random(),
    direction: 1,
    aogDaysRemaining: 0,
    deliveredDay: state.totalDays,
  };

  const nextState = recalculateNetworkMetrics({
    ...state,
    cash: state.cash - upfrontCost,
    fleet: [...state.fleet, newPlane],
    nextAircraftSeq: state.nextAircraftSeq + 1,
    notices: pushNotice(
      state.notices,
      `${mode === 'buy' ? 'Purchased' : 'Leased'} ${spec.code} (${registration}) — ready for assignment.`,
      'good'
    ),
  });

  return { state: nextState, aircraftId: id };
}

export function disposeAircraftAction(
  state: GameState,
  aircraftId: string
): GameState {
  const ac = state.fleet.find((f) => f.id === aircraftId);
  if (!ac) return state;
  const spec = AIRCRAFT_BY_CODE[ac.specCode];
  const refund = ac.ownership === 'owned' ? Math.round(spec.purchaseCost * 0.72) : 0;

  const nextRoutes = state.routes.map((r) => ({
    ...r,
    aircraftIds: r.aircraftIds.filter((id) => id !== aircraftId),
  }));
  const nextFleet = state.fleet.filter((f) => f.id !== aircraftId);

  return recalculateNetworkMetrics({
    ...state,
    cash: state.cash + refund,
    routes: nextRoutes,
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

export function buyGateSlotsAction(
  state: GameState,
  airportCode: string
): GameState {
  const ap = state.airports[airportCode];
  if (!ap) return state;

  const cost = getGateSlotUpgradeCost(ap);
  if (state.cash < cost) {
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
    cash: state.cash - cost,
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

  if (state.cash < HUB_UPGRADE_COST) {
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
    cash: state.cash - HUB_UPGRADE_COST,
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
