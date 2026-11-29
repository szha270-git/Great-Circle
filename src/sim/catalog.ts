import airportsData from '../data/airports.json';
import aircraftData from '../data/aircraft.json';
import hazardsData from '../data/hazards.json';
import type {
  AircraftSpec,
  AirportSpec,
  HazardsCatalog,
  ServiceTier,
} from '../types/game';

export const AIRPORTS: AirportSpec[] = airportsData as AirportSpec[];
export const AIRCRAFT_CATALOG: AircraftSpec[] = aircraftData as AircraftSpec[];
export const HAZARDS_CATALOG: HazardsCatalog =
  hazardsData as unknown as HazardsCatalog;

export const AIRPORTS_BY_CODE: Record<string, AirportSpec> = Object.fromEntries(
  AIRPORTS.map((a) => [a.code, a])
);

export const AIRCRAFT_BY_CODE: Record<string, AircraftSpec> = Object.fromEntries(
  AIRCRAFT_CATALOG.map((ac) => [ac.code, ac])
);

export const STARTER_HUB_CODES = ['BNE', 'SYD', 'MEL', 'AKL'] as const;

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
  if (month === 12 || month === 1) {
    return {
      label: 'SUMMER TASMAN PEAK',
      detail: 'Trans-Tasman +45% · QLD Storm Risk',
      active: true,
    };
  }
  if (month >= 6 && month <= 8) {
    return {
      label: 'WINTER SKI & FOG',
      detail: 'ZQN +65% · AKL Fog & Alpine Cloud',
      active: true,
    };
  }
  if (month === 9) {
    return {
      label: 'TROPICAL DRY PEAK',
      detail: 'Cairns & Top End +35% · WLG Gales',
      active: true,
    };
  }
  return {
    label: 'STEADY SEASON',
    detail: 'Baseline ANZ demand & weather',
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
