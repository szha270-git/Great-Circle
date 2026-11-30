export type CountryCode =
  | 'AU'
  | 'NZ'
  | 'FJ'
  | 'ID'
  | 'SG'
  | 'TW'
  | 'HK'
  | 'JP'
  | 'AE'
  | 'QA'
  | 'GB'
  | 'FR'
  | 'DE'
  | 'US'
  | 'CA'
  | 'CL'
  | 'AR'
  | 'BR';
export type MapViewMode = 'anz' | 'apac' | 'global' | 'globe';
export type GlobalGatewayRegion =
  | 'middle-east'
  | 'europe'
  | 'north-america'
  | 'south-america';
export type NorthernAirspacePolicy = 'avoid' | 'permit';
export type SeasonProfile = 'standard' | 'ski-winter' | 'tropical-winter';
export type AircraftCategory =
  | 'turboprop'
  | 'regional-jet'
  | 'narrowbody'
  | 'long-narrowbody'
  | 'widebody';

export type GameMode = 'executive' | 'rush' | 'sandbox';
export type ServiceTier = 'full-service' | 'low-cost' | 'extra-low-cost';
export type MaintenancePolicy = 'lean' | 'standard' | 'rigorous';
export type FuelPriceTier = 'low' | 'normal' | 'elevated' | 'spike';
export type SimSpeed = 0 | 1 | 2 | 4;

export type GameOverReasonKind = 'gridlock' | 'ouster' | 'insolvency';

export interface GameOverInfo {
  kind: GameOverReasonKind;
  title: string;
  detail: string;
  airportCode?: string;
  daysOperated: number;
  totalPassengers: number;
  peakFleetSize: number;
  finalReputation: number;
  finalCash: number;
}

export interface RushBestRecord {
  bestDays: number;
  bestPassengers: number;
}

export type HazardEventType =
  | 'weather'
  | 'diversion'
  | 'knockon'
  | 'lightning'
  | 'mechanical';

export interface BitreTrunkOverride {
  cancelRate: number;
  delayRate: number;
  label: string;
}

export interface HazardSpec {
  id: string;
  name: string;
  type: HazardEventType;
  airports: string[];
  alternateAirports?: string[];
  peakMonths: number[];
  offPeakMultiplier: number;
  baseWeight: number;
  controllable: boolean;
  causesAOG: boolean;
  aogDaysRange?: [number, number];
  operationalCostRange: [number, number];
  summary: string;
}

export interface HazardsCatalog {
  bitreBaselines: {
    defaultCancelRate: number;
    defaultDelayRate: number;
    trunkOverrides: Record<string, BitreTrunkOverride>;
  };
  hazards: HazardSpec[];
}

export interface AirportSpec {
  code: string;
  name: string;
  country: CountryCode;
  region: string;
  lat: number;
  lon: number;
  runwayLengthM: number;
  initialGateSlots: number;
  basePopulation: number;
  annualGrowthRate: number;
  businessIndex: number;
  leisureIndex: number;
  starterHub: boolean;
  isApacGateway?: boolean;
  isGlobalGateway?: boolean;
  globalRegion?: GlobalGatewayRegion;
  cargoIndex?: number;
  seasonProfile: SeasonProfile;
  labelOffset: [number, number];
}

export interface AircraftSpec {
  code: string;
  name: string;
  category: AircraftCategory;
  seats: number;
  maxRangeKm: number;
  cruiseSpeedKmh: number;
  minRunwayM: number;
  purchaseCost: number;
  monthlyLeaseCost: number;
  operatingCostPerKm: number;
  landingFee: number;
  turnaroundHours: number;
  silhouetteScale: number;
  dailyHoursLimit?: number;
  bellyCargoTonnes?: number;
  dailyMaintMult?: number;
  fuelWeight?: number; // share of operatingCostPerKm sensitive to jet fuel cycles (0..1)
  usedMarketOnly?: boolean;
  description: string;
}

export interface AirportRuntime {
  code: string;
  population: number;
  gateSlots: number;
  extraSlotsPurchased: number;
  isHub: boolean;
  isPrimaryHub: boolean;
  usedSlots: number;
  backlog: number;
  backlogCapacity: number;
  pressure: number; // 0..1+
  overflowTimer: number; // 0..100 (Rush mode severe overcrowding countdown)
  isConnected: boolean;
  dailyUnserved: number;
  dailyDelayPenalty: number;
  dailyPassengersHandled: number;
}

export interface AircraftAssignment {
  routeId: string;
  dailyRoundTrips: number; // >= 1 daily return flights on this route
}

export interface OwnedAircraft {
  id: string;
  registration: string;
  specCode: string;
  ownership: 'owned' | 'leased';
  assignments: AircraftAssignment[];
  phaseOffset: number; // 0..1 animation phase offset
  direction: 1 | -1;
  // AOG Maintenance grounding (24-72 in-game hours = 1-3 in-game days)
  aogDaysRemaining: number;
  aogReason?: string;
  deliveredDay: number;
  isUsed: boolean;
  ageYears: number;
  condition: number; // 0..100
  fuelBurnMult: number; // 1.0 for new, 1.12..1.18 for used
  faultRiskMult: number; // 1.0 for new, 1.25..1.45 for used
}

export interface UsedAircraftListing {
  id: string;
  specCode: string;
  ageYears: number;
  condition: number;
  price: number;
  discountPct: number;
  fuelBurnMult: number;
  faultRiskMult: number;
  note: string;
}

export interface RivalRoute {
  routeId: string;
  from: string;
  to: string;
  serviceTier: ServiceTier;
  dailyFrequency: number;
  strength: number;
}

export interface RivalAirline {
  id: string;
  name: string;
  code: string;
  color: string;
  reputation: number;
  canOverflyNorthernAirspace?: boolean;
  isGlobalRival?: boolean;
  routes: RivalRoute[];
}

export interface RivalShareEntry {
  rivalId: string;
  name: string;
  code: string;
  color: string;
  sharePct: number;
  serviceTier: ServiceTier;
}

export interface Route {
  id: string;
  from: string;
  to: string;
  distanceKm: number;
  effectiveDistanceKm?: number;
  crossesNorthernAirspace?: boolean;
  detourPct?: number;
  warRiskSurcharge?: number;
  notamDetourPct?: number;
  pausedByNotam?: boolean;
  serviceTier: ServiceTier;
  aircraftIds: string[];
  // Live computed metrics (updated on route/day recalculation)
  directDemand: number;
  connectingDemand: number;
  totalDemand: number;
  dailySeats: number;
  dailyRoundTrips: number;
  passengersCarried: number;
  unservedPassengers: number;
  loadFactor: number; // 0..1
  dailyRevenue: number;
  dailyAncillaryRevenue: number;
  dailyCargoRevenue: number;
  dailyCost: number;
  dailyProfit: number;
  throttleFactor: number; // 0..1 if airport gate slots are oversubscribed
  seasonMultiplier: number;
  seasonYieldMultiplier: number;
  seasonLabel?: string;
  hubFeedSpokes: number;
  hubFeedBonusPct: number;
  hasDrivingPenalty: boolean;
  // BITRE & operational risk telemetry
  cancelRiskPct: number;
  knockOnRiskLevel: 'Low' | 'Moderate' | 'High';
  activeAircraftCount: number;
  aogAircraftCount: number;
  // Rival competition
  playerSharePct: number;
  rivalOverlap: RivalShareEntry[];
  // Fifth-freedom tag & international codeshare telemetry
  tagServiceId?: string;
  codesharePartnerName?: string;
  codesharePartnerCode?: string;
  codeshareBonusPct?: number;
  upliftCapped?: boolean;
}

export interface TagService {
  id: string;
  originCode: string;
  stopoverCode: string;
  gatewayCode: string;
  leg1RouteId: string;
  leg2RouteId: string;
  aircraftId: string;
  // Live computed 3-stream metrics
  leg1LocalDemand: number;
  leg2LocalDemand: number;
  throughDemand: number;
  throughDiscountPct: number;
  dailySeatsPerLeg: number;
  leg1LocalPassengers: number;
  leg2LocalPassengers: number;
  throughPassengers: number;
  throughDailyRevenue: number;
  combinedDailyRevenue: number;
  combinedDailyCost: number;
  combinedDailyProfit: number;
}

export type CodeshareStatus = 'active' | 'warned' | 'suspended';

export interface CodesharePartnerSpec {
  id: string;
  name: string;
  code: string;
  hubCode: string;
  tagline: string;
  monthlyFee: number;
  feedBonusPct: number;
  minReputation: number;
  suspendReputation: number;
  accentColor: string;
  blockedByNorthernOverflight?: boolean;
}

export interface CodeshareAgreement {
  partnerId: string;
  status: CodeshareStatus;
  signedDay: number;
  lowRepDays: number;
  suspendedReason?: 'reputation' | 'airspace';
}

export type GlobalEventKind =
  | 'me-notam'
  | 'gulf-shamal'
  | 'fuel-shock'
  | 'gulf-fare-war';

export interface GlobalEventChoice {
  id: string;
  label: string;
  tag: string;
  cashDelta: number;
  repDelta: number;
  effectSummary: string;
  recommended?: boolean;
}

export interface ActiveGlobalEvent {
  id: number;
  kind: GlobalEventKind;
  notamCode: string;
  regionLabel: string;
  title: string;
  summary: string;
  durationDays: number;
  affectedLabel: string;
  choices: GlobalEventChoice[];
}

export interface ActiveGlobalModifiers {
  meNotamDays: number;
  meNotamMode: 'detour' | 'pause' | null;
  shamalDays: number;
  shamalMode: 'delay' | 'recover' | null;
  fuelShockDays: number;
  fuelShockTier: FuelPriceTier | null;
  fareWarDays: number;
  fareWarMode: 'match' | 'premium' | null;
}

export interface ActiveOpsEvent {
  id: number;
  hazardId: string;
  type: HazardEventType;
  title: string;
  summary: string;
  controllable: boolean;
  routeId: string;
  routeLabel: string;
  airportCode: string;
  alternateAirportCode?: string;
  aircraftId: string;
  aircraftCode: string;
  aircraftReg: string;
  serviceTier: ServiceTier;
  affectedPassengers: number;
  operationalCost: number; // diversion fuel/repositioning or AOG repair bill
  aogDays: number; // 0 or 1..3 (24-72h)
  spareAircraftId?: string;
  spareAircraftLabel?: string;
}

export type OpsResolutionChoice =
  | { kind: 'minimum' }
  | { kind: 'vouchers' }
  | { kind: 'full-care' }
  | { kind: 'dispatch-spare' }
  | { kind: 'custom'; perPaxAmount: number };

export interface TutorialProgress {
  dismissed: boolean;
  step1OpenedRoute: boolean;
  step2ConfiguredServiceAndPlane: boolean;
  step3CheckedBacklogOrSlots: boolean;
  step4HandledEvent: boolean;
}

export interface ToastNotice {
  id: number;
  message: string;
  tone: 'info' | 'warn' | 'good';
  createdAt: number;
}

export type Selection =
  | { type: 'airport'; code: string }
  | { type: 'route'; id: string }
  | { type: 'aircraft'; id: string }
  | null;

export interface GameState {
  started: boolean;
  gameMode: GameMode;
  startingHubCode: string;
  airlineName: string;
  apacUnlocked: boolean;
  apacEligible: boolean;
  globalUnlocked: boolean;
  globalEligible: boolean;
  northernAirspacePolicy: NorthernAirspacePolicy;
  year: number;
  month: number; // 1..12
  day: number; // 1..30
  totalDays: number;
  dayProgress: number; // 0..1 continuous within current day
  speed: SimSpeed;
  resumeSpeed: SimSpeed;
  cash: number;
  insolvencyDays: number; // consecutive days cash < -$250K in Executive mode
  dailyRevenue: number;
  dailyCargoRevenue: number;
  dailyCost: number;
  dailyDelayPenalty: number;
  dailyNetProfit: number;
  monthlyLeaseTotal: number;
  monthlyCodeshareTotal: number;
  reputation: number; // 0..100
  dailyPassengers: number;
  dailyConnectingPassengers: number;
  totalPassengersCarried: number;
  cumulativeCargoRevenue: number;
  weatherEventsResolvedHighRep: number;
  winterHighLoadDays: number;
  airspaceDetourProfitableDays: number;
  globalEventsResolvedCount: number;
  maxActiveRoutes: number;
  peakFleetSize: number;
  maintenancePolicy: MaintenancePolicy;
  fuelPriceTier: FuelPriceTier;
  fuelPriceMult: number;
  usedMarket: UsedAircraftListing[];
  rivals: RivalAirline[];
  airports: Record<string, AirportRuntime>;
  routes: Route[];
  tagServices: TagService[];
  codeshares: CodeshareAgreement[];
  fleet: OwnedAircraft[];
  nextAircraftSeq: number;
  nextEventSeq: number;
  daysSinceLastEvent: number;
  daysSinceLastMinorEvent: number;
  daysSinceLastGlobalEvent: number;
  lastMajorEventRealMs: number;
  activeEvent: ActiveOpsEvent | null;
  activeGlobalEvent: ActiveGlobalEvent | null;
  globalModifiers: ActiveGlobalModifiers;
  gameOver: GameOverInfo | null;
  eventsResolvedCount: number;
  notices: ToastNotice[];
}
