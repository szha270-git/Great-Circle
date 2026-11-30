import airportsData from '../data/airports.json';
import aircraftData from '../data/aircraft.json';
import hazardsData from '../data/hazards.json';
import type {
  AircraftCategory,
  AircraftSpec,
  AirportSpec,
  CodesharePartnerSpec,
  CountryCode,
  FuelPriceTier,
  GameMode,
  HazardsCatalog,
  MaintenancePolicy,
  RushBestRecord,
  ServiceTier,
} from '../types/game';

export const AIRPORTS: AirportSpec[] = airportsData as AirportSpec[];
export const ANZ_AIRPORTS: AirportSpec[] = AIRPORTS.filter(
  (a) => !a.isApacGateway && !a.isGlobalGateway
);
export const APAC_AIRPORTS: AirportSpec[] = AIRPORTS.filter((a) =>
  Boolean(a.isApacGateway)
);
export const GLOBAL_AIRPORTS: AirportSpec[] = AIRPORTS.filter((a) =>
  Boolean(a.isGlobalGateway)
);
export const APAC_GATEWAY_CODES = new Set<string>(APAC_AIRPORTS.map((a) => a.code));
export const GLOBAL_GATEWAY_CODES = new Set<string>(
  GLOBAL_AIRPORTS.map((a) => a.code)
);
export const SOUTH_AMERICA_CODES = new Set<string>(
  GLOBAL_AIRPORTS.filter((a) => a.globalRegion === 'south-america').map((a) => a.code)
);
export const LONG_HAUL_WIDEBODY_CODES = new Set<string>([
  'A330-900neo',
  'B787-9',
  'A350-900',
  'A380-800',
]);

export const AIRCRAFT_CATALOG: AircraftSpec[] = aircraftData as AircraftSpec[];
export const HAZARDS_CATALOG: HazardsCatalog =
  hazardsData as unknown as HazardsCatalog;

export const AIRPORTS_BY_CODE: Record<string, AirportSpec> = Object.fromEntries(
  AIRPORTS.map((a) => [a.code, a])
);

export const AIRCRAFT_BY_CODE: Record<string, AircraftSpec> = Object.fromEntries(
  AIRCRAFT_CATALOG.map((ac) => [ac.code, ac])
);

export const STARTER_HUB_CODES: string[] = ANZ_AIRPORTS.map((a) => a.code);

export const COUNTRY_LABELS: Record<CountryCode, string> = {
  AU: 'AUSTRALIA',
  NZ: 'NEW ZEALAND',
  FJ: 'FIJI',
  ID: 'INDONESIA',
  SG: 'SINGAPORE',
  TW: 'TAIWAN',
  HK: 'HONG KONG',
  JP: 'JAPAN',
  AE: 'UNITED ARAB EMIRATES',
  QA: 'QATAR',
  GB: 'UNITED KINGDOM',
  FR: 'FRANCE',
  DE: 'GERMANY',
  US: 'UNITED STATES',
  CA: 'CANADA',
  CL: 'CHILE',
  AR: 'ARGENTINA',
  BR: 'BRAZIL',
};

export const MONTH_NAMES = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
] as const;

export interface ServiceTierSpec {
  label: string;
  short: string;
  baseFareMult: number;
  ancillaryPerPax: number;
  serviceCostPerPax: number;
  turnaroundBufferHrs: number;
  knockOnRiskMult: number;
  demandMult: number;
  businessBonusPerIdx: number;
  leisureBonusPerIdx: number;
  disruptionRepMult: number;
  weatherRepMult: number;
  tagline: string;
}

export const SERVICE_TIER_CONFIG: Record<ServiceTier, ServiceTierSpec> = {
  'full-service': {
    label: 'Full-Service',
    short: 'FULL',
    baseFareMult: 1.28,
    ancillaryPerPax: 12,
    serviceCostPerPax: 26,
    turnaroundBufferHrs: 0.32,
    knockOnRiskMult: 0.55,
    demandMult: 0.88,
    businessBonusPerIdx: 0.036,
    leisureBonusPerIdx: 0,
    disruptionRepMult: 1.35,
    weatherRepMult: 1.15,
    tagline: 'High yield · Business capture · Wide buffers',
  },
  'low-cost': {
    label: 'Low-Cost',
    short: 'LOW-COST',
    baseFareMult: 0.86,
    ancillaryPerPax: 24,
    serviceCostPerPax: 10,
    turnaroundBufferHrs: 0,
    knockOnRiskMult: 1.15,
    demandMult: 1.1,
    businessBonusPerIdx: 0.008,
    leisureBonusPerIdx: 0.012,
    disruptionRepMult: 1.0,
    weatherRepMult: 0.95,
    tagline: 'Balanced demand · Ancillaries · Tight turns',
  },
  'extra-low-cost': {
    label: 'Extra Low-Cost',
    short: 'ULCC',
    baseFareMult: 0.62,
    ancillaryPerPax: 36,
    serviceCostPerPax: 5,
    turnaroundBufferHrs: -0.16,
    knockOnRiskMult: 1.75,
    demandMult: 1.24,
    businessBonusPerIdx: -0.012,
    leisureBonusPerIdx: 0.032,
    disruptionRepMult: 0.85,
    weatherRepMult: 0.68,
    tagline: 'Ultra-low fare · High ancillary · High knock-on risk',
  },
};

export interface MaintenancePolicySpec {
  label: string;
  costMult: number;
  faultRiskMult: number;
  aogDaysReduction: number;
  dailyBasePerPlane: number;
  summary: string;
}

export const MAINTENANCE_POLICY_CONFIG: Record<
  MaintenancePolicy,
  MaintenancePolicySpec
> = {
  lean: {
    label: 'Lean',
    costMult: 0.75,
    faultRiskMult: 1.65,
    aogDaysReduction: 0,
    dailyBasePerPlane: 2800,
    summary: '-25% maintenance cost · +65% technical/AOG risk',
  },
  standard: {
    label: 'Standard',
    costMult: 1.0,
    faultRiskMult: 1.0,
    aogDaysReduction: 0,
    dailyBasePerPlane: 2800,
    summary: 'Baseline preventative checks & AOG turnaround',
  },
  rigorous: {
    label: 'Rigorous',
    costMult: 1.3,
    faultRiskMult: 0.45,
    aogDaysReduction: 1,
    dailyBasePerPlane: 2800,
    summary: '+30% cost · -55% fault risk & faster AOG release',
  },
};

export const FUEL_PRICE_CONFIG: Record<
  FuelPriceTier,
  { label: string; short: string; mult: number }
> = {
  low: { label: 'Low', short: 'LOW', mult: 0.82 },
  normal: { label: 'Normal', short: 'NORM', mult: 1.0 },
  elevated: { label: 'Elevated', short: 'HIGH', mult: 1.22 },
  spike: { label: 'Spike', short: 'SPIKE', mult: 1.48 },
};

// Passive belly cargo capacity factor by aircraft category (tonnes per leg)
export const BELLY_CARGO_TONNES: Record<AircraftCategory, number> = {
  turboprop: 0.6,
  'regional-jet': 1.2,
  narrowbody: 2.6,
  'long-narrowbody': 4.8,
  widebody: 11.5,
};

export function getAircraftBellyCargoTonnes(spec: AircraftSpec): number {
  return spec.bellyCargoTonnes ?? BELLY_CARGO_TONNES[spec.category];
}

// Maximum daily scheduled operating hours by aircraft category
export const DAILY_OPERATING_HOURS: Record<AircraftCategory, number> = {
  turboprop: 14,
  'regional-jet': 16,
  narrowbody: 16,
  'long-narrowbody': 16,
  widebody: 18,
};

export function getAircraftDailyHoursLimit(spec: AircraftSpec): number {
  return spec.dailyHoursLimit ?? DAILY_OPERATING_HOURS[spec.category];
}

const FUEL_WEIGHT_BY_CATEGORY: Record<AircraftCategory, number> = {
  turboprop: 0.45,
  'regional-jet': 0.5,
  narrowbody: 0.55,
  'long-narrowbody': 0.58,
  widebody: 0.62,
};

export function getAircraftFuelWeight(spec: AircraftSpec): number {
  return spec.fuelWeight ?? FUEL_WEIGHT_BY_CATEGORY[spec.category];
}

/**
 * Identifies smaller ANZ regional starting hubs (ZQN, WLG, HBA, DUD, CBR, CNS, DRW)
 * with base populations below 600,000 for balanced early-game home-base economics.
 */
export function isRegionalStarterHub(airportCode: string): boolean {
  const spec = AIRPORTS_BY_CODE[airportCode];
  return Boolean(
    spec && !spec.isApacGateway && !spec.isGlobalGateway && spec.basePopulation < 600_000
  );
}

export function getBitreBaseline(routeId: string): {
  cancelRate: number;
  delayRate: number;
  label?: string;
} {
  const override = HAZARDS_CATALOG.bitreBaselines.trunkOverrides[routeId];
  if (override) {
    return override;
  }
  return {
    cancelRate: HAZARDS_CATALOG.bitreBaselines.defaultCancelRate,
    delayRate: HAZARDS_CATALOG.bitreBaselines.defaultDelayRate,
  };
}

export function getSeasonInfo(month: number): {
  label: string;
  detail: string;
  active: boolean;
} {
  if (month === 12 || month === 1 || month === 2) {
    return {
      label: month === 1 ? 'SUMMER PEAK · JAN LULL' : 'SOUTHERN SUMMER PEAK',
      detail:
        month === 1
          ? 'Tasman/Holiday +35% · SYD–MEL/CBR biz -10%'
          : 'Coastal & Tasman holiday surge +26–35%',
      active: true,
    };
  }
  if (month >= 6 && month <= 8) {
    return {
      label: 'WINTER SKI & SUN',
      detail: 'ZQN/CHC/SCL ski +36–42% · CNS/DRW/NAN/DPS +38%',
      active: true,
    };
  }
  if (month === 9) {
    return {
      label: 'TROPICAL DRY PEAK',
      detail: 'CNS/DRW/NAN/DPS +24% · WLG Gales',
      active: true,
    };
  }
  return {
    label: 'STEADY SEASON',
    detail: 'Baseline ANZ & APAC demand',
    active: false,
  };
}

export function formatMoneyCompact(amount: number, showSign = false): string {
  const sign = amount < 0 ? '-' : showSign && amount > 0 ? '+' : '';
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) {
    return `${sign}$${(abs / 1_000_000).toFixed(abs >= 100_000_000 ? 0 : 2)}M`;
  }
  if (abs >= 1_000) {
    return `${sign}$${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}K`;
  }
  return `${sign}$${Math.round(abs)}`;
}

export function formatPopCompact(pop: number): string {
  if (pop >= 1_000_000) {
    return `${(pop / 1_000_000).toFixed(2)}M`;
  }
  return `${Math.round(pop / 1_000)}k`;
}

export interface GameModeSpec {
  id: GameMode;
  label: string;
  short: string;
  tagline: string;
  startingCash: number;
}

export const GAME_MODE_CONFIG: Record<GameMode, GameModeSpec> = {
  executive: {
    id: 'executive',
    label: 'Executive',
    short: 'EXEC',
    tagline:
      'Strategic management — backlogs bleed reputation & draw rivals; avoid 0% rep or 30-day insolvency.',
    startingCash: 15_000_000,
  },
  rush: {
    id: 'rush',
    label: 'Rush',
    short: 'RUSH',
    tagline:
      'Fast-paced arcade pressure — demand ramps ~1.4× faster and terminal overflow starts a 20-day gridlock countdown.',
    startingCash: 15_000_000,
  },
  sandbox: {
    id: 'sandbox',
    label: 'Sandbox',
    short: 'SANDBOX',
    tagline:
      'Relaxed network builder — $250M auto-replenishing capital with no bankruptcy, ouster, or overcrowding fail states.',
    startingCash: 250_000_000,
  },
};

const RUSH_BEST_STORAGE_KEY = 'great-circle-rush-best-v1';

export function loadRushBestRecord(): RushBestRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(RUSH_BEST_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RushBestRecord>;
    const bestDays = Number(parsed.bestDays ?? 0);
    const bestPassengers = Number(parsed.bestPassengers ?? 0);
    if (!Number.isFinite(bestDays) || !Number.isFinite(bestPassengers)) {
      return null;
    }
    if (bestDays <= 0 && bestPassengers <= 0) return null;
    return { bestDays, bestPassengers };
  } catch {
    return null;
  }
}

export function saveRushBestRecord(
  daysOperated: number,
  totalPassengers: number
): {
  record: RushBestRecord;
  isNewBestDays: boolean;
  isNewBestPassengers: boolean;
} {
  const prev = loadRushBestRecord();
  const isNewBestDays = daysOperated > (prev?.bestDays ?? 0);
  const isNewBestPassengers = totalPassengers > (prev?.bestPassengers ?? 0);
  const record: RushBestRecord = {
    bestDays: Math.max(prev?.bestDays ?? 0, daysOperated),
    bestPassengers: Math.max(prev?.bestPassengers ?? 0, totalPassengers),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(RUSH_BEST_STORAGE_KEY, JSON.stringify(record));
    } catch {
      // Ignore storage quota/privacy mode failures
    }
  }
  return { record, isNewBestDays, isNewBestPassengers };
}

export const CODESHARE_PARTNERS: CodesharePartnerSpec[] = [
  {
    id: 'partner-tpe',
    name: 'Formosa Wings',
    code: 'FW',
    hubCode: 'TPE',
    tagline: 'East Asian semiconductor & North Pacific onward feed via Taoyuan.',
    monthlyFee: 280_000,
    feedBonusPct: 15,
    minReputation: 70,
    suspendReputation: 50,
    accentColor: '#1F4970',
  },
  {
    id: 'partner-sin',
    name: 'Lion City Air',
    code: 'LC',
    hubCode: 'SIN',
    tagline: 'Changi regional & Euro-Asian connecting passenger and cargo network.',
    monthlyFee: 320_000,
    feedBonusPct: 18,
    minReputation: 70,
    suspendReputation: 50,
    accentColor: '#B5893A',
  },
  {
    id: 'partner-hnd',
    name: 'Nihon Sky',
    code: 'NS',
    hubCode: 'HND',
    tagline: 'Tokyo Bay domestic Japan & high-yield corporate connecting feed.',
    monthlyFee: 300_000,
    feedBonusPct: 16,
    minReputation: 70,
    suspendReputation: 50,
    accentColor: '#C4422D',
    blockedByNorthernOverflight: true,
  },
  {
    id: 'partner-lhr',
    name: 'Albion Air',
    code: 'AB',
    hubCode: 'LHR',
    tagline: 'Heathrow UK, European short-haul & transatlantic connecting feed.',
    monthlyFee: 360_000,
    feedBonusPct: 17,
    minReputation: 70,
    suspendReputation: 50,
    accentColor: '#2B4C7E',
    blockedByNorthernOverflight: true,
  },
  {
    id: 'partner-scl',
    name: 'Cordillera Air',
    code: 'CR',
    hubCode: 'SCL',
    tagline: 'Andean regional, Patagonia & South American belly cargo feed via Santiago.',
    monthlyFee: 300_000,
    feedBonusPct: 16,
    minReputation: 70,
    suspendReputation: 50,
    accentColor: '#3B6E5C',
  },
];

export const CODESHARE_PARTNERS_BY_ID: Record<string, CodesharePartnerSpec> =
  Object.fromEntries(CODESHARE_PARTNERS.map((p) => [p.id, p]));

export const CODESHARE_PARTNER_BY_HUB: Record<string, CodesharePartnerSpec> =
  Object.fromEntries(CODESHARE_PARTNERS.map((p) => [p.hubCode, p]));

