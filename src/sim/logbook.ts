import { AIRPORTS_BY_CODE, APAC_GATEWAY_CODES } from './catalog';
import {
  getAircraftUtilisation,
  isRouteScheduleConnected,
} from './simulation';
import type { CountryCode, GameState } from '../types/game';

export const LOGBOOK_STORAGE_KEY = 'great_circle_logbook_v1';

export type StampInkFinish = 'charcoal' | 'vermilion' | 'navy' | 'gold';

export interface InkFinishSpec {
  id: StampInkFinish;
  label: string;
  color: string;
  bgTint: string;
}

export const STAMP_INK_FINISHES: Record<StampInkFinish, InkFinishSpec> = {
  charcoal: {
    id: 'charcoal',
    label: 'Charcoal',
    color: '#1E2226',
    bgTint: 'rgba(30, 34, 38, 0.06)',
  },
  vermilion: {
    id: 'vermilion',
    label: 'Vermilion',
    color: '#C4422D',
    bgTint: 'rgba(196, 66, 45, 0.08)',
  },
  navy: {
    id: 'navy',
    label: 'Navy',
    color: '#1F4970',
    bgTint: 'rgba(31, 73, 112, 0.08)',
  },
  gold: {
    id: 'gold',
    label: 'Gold Foil',
    color: '#A97B24',
    bgTint: 'rgba(181, 137, 58, 0.14)',
  },
};

export const INK_FINISH_ORDER: StampInkFinish[] = [
  'charcoal',
  'vermilion',
  'navy',
  'gold',
];

export interface CityStampSpec {
  id: string;
  code: string;
  city: string;
  country: CountryCode;
  motif: string;
  caption: string;
}

export const CITY_STAMPS: CityStampSpec[] = [
  {
    id: 'stamp-syd',
    code: 'SYD',
    city: 'Sydney',
    country: 'AU',
    motif: 'Opera House Sails',
    caption: 'Port Jackson harbour arcs & Bennelong Point sails.',
  },
  {
    id: 'stamp-akl',
    code: 'AKL',
    city: 'Auckland',
    country: 'NZ',
    motif: 'Sky Tower Spire',
    caption: 'Waitematā harbour spire & twin-coast beacon.',
  },
  {
    id: 'stamp-zqn',
    code: 'ZQN',
    city: 'Queenstown',
    country: 'NZ',
    motif: 'Remarkables Peaks',
    caption: 'Alpine ridge approach & Lake Wakatipu basin.',
  },
  {
    id: 'stamp-wlg',
    code: 'WLG',
    city: 'Wellington',
    country: 'NZ',
    motif: 'Cook Strait Wind-Vane',
    caption: 'Roaring Forties gusts & Rongotai harbour runway.',
  },
  {
    id: 'stamp-bne',
    code: 'BNE',
    city: 'Brisbane',
    country: 'AU',
    motif: 'River Bend & Bridge',
    caption: 'Subtropical Brisbane River loop & Story Bridge arch.',
  },
  {
    id: 'stamp-mel',
    code: 'MEL',
    city: 'Melbourne',
    country: 'AU',
    motif: 'Hoddle Grid & Tram',
    caption: 'Classic W-class tramway over Hoddle street grid.',
  },
  {
    id: 'stamp-per',
    code: 'PER',
    city: 'Perth',
    country: 'AU',
    motif: 'Indian Ocean Sun',
    caption: 'Western horizon sunset & Swan coastal plain.',
  },
  {
    id: 'stamp-chc',
    code: 'CHC',
    city: 'Christchurch',
    country: 'NZ',
    motif: 'Canterbury Plains Spire',
    caption: 'Cathedral spire compass framed by Southern Alps.',
  },
  {
    id: 'stamp-sin',
    code: 'SIN',
    city: 'Singapore',
    country: 'SG',
    motif: 'Marina Bay Skyline',
    caption: 'Changi crossroads & Marina Bay triple-tower SkyPark.',
  },
  {
    id: 'stamp-hnd',
    code: 'HND',
    city: 'Tokyo Haneda',
    country: 'JP',
    motif: 'Mt. Fuji & Torii Gate',
    caption: 'Tokyo Bay approach framed by Torii gate & Mt. Fuji.',
  },
  {
    id: 'stamp-tpe',
    code: 'TPE',
    city: 'Taipei',
    country: 'TW',
    motif: 'Taipei 101 Spire',
    caption: 'Stepped pagoda tower rising over Taoyuan tech corridor.',
  },
  {
    id: 'stamp-hkg',
    code: 'HKG',
    city: 'Hong Kong',
    country: 'HK',
    motif: 'Victoria Harbour Junk',
    caption: 'Chek Lap Kok gateway & classic battened harbour sail.',
  },
  {
    id: 'stamp-dps',
    code: 'DPS',
    city: 'Denpasar (Bali)',
    country: 'ID',
    motif: 'Candi Bentar Gate',
    caption: 'Iconic Balinese split temple gateway & tropical surf.',
  },
  {
    id: 'stamp-nan',
    code: 'NAN',
    city: 'Nadi',
    country: 'FJ',
    motif: 'South Pacific Palms',
    caption: 'Coral lagoon palms & Fiji island sun.',
  },
  {
    id: 'stamp-lhr',
    code: 'LHR',
    city: 'London Heathrow',
    country: 'GB',
    motif: 'Elizabeth Tower & Thames',
    caption: 'Westminster clock spire & Kangaroo Route western terminus.',
  },
  {
    id: 'stamp-dxb',
    code: 'DXB',
    city: 'Dubai',
    country: 'AE',
    motif: 'Burj Spire & Dunes',
    caption: 'Soaring desert needle & Gulf crossroads skyline.',
  },
  {
    id: 'stamp-doh',
    code: 'DOH',
    city: 'Doha',
    country: 'QA',
    motif: 'Arabian Dhow & Corniche',
    caption: 'Traditional lateen dhow sail framed by West Bay towers.',
  },
  {
    id: 'stamp-lax',
    code: 'LAX',
    city: 'Los Angeles',
    country: 'US',
    motif: 'Theme Arches & Palms',
    caption: 'Mid-century parabolic jet-age arches & Pacific palms.',
  },
  {
    id: 'stamp-jfk',
    code: 'JFK',
    city: 'New York JFK',
    country: 'US',
    motif: 'Liberty Torch & Spire',
    caption: 'Art Deco Manhattan spire & Atlantic harbour beacon.',
  },
  {
    id: 'stamp-scl',
    code: 'SCL',
    city: 'Santiago',
    country: 'CL',
    motif: 'Andes Peaks & Condor',
    caption: 'Snow-capped Cordillera wall & trans-Pacific southern hub.',
  },
  {
    id: 'stamp-eze',
    code: 'EZE',
    city: 'Buenos Aires',
    country: 'AR',
    motif: 'Obelisco & Río de la Plata',
    caption: 'Avenida 9 de Julio spire & South Atlantic river estuary.',
  },
  {
    id: 'stamp-gru',
    code: 'GRU',
    city: 'São Paulo',
    country: 'BR',
    motif: 'Octávio Frias Bridge',
    caption: 'Cable-stayed X-pylon icon & Latin America’s business powerhouse.',
  },
];

export const CITY_STAMPS_BY_ID: Record<string, CityStampSpec> =
  Object.fromEntries(CITY_STAMPS.map((s) => [s.id, s]));

export interface AircraftBlueprintSpec {
  id: string;
  name: string;
  era: string;
  badgeShort: string;
  accentColor: string;
  secondaryColor: string;
  description: string;
  specsLabel: string;
}

export const AIRCRAFT_BLUEPRINTS: AircraftBlueprintSpec[] = [
  {
    id: 'bp-retro-anz-widebody',
    name: '1970s Retro ANZ Widebody',
    era: '1974 HERITAGE LIVERY',
    badgeShort: 'RETRO 70s',
    accentColor: '#2C6E7F',
    secondaryColor: '#C45335',
    description:
      'Teal cheatline & golden sunburst heritage scheme from the dawn of trans-Tasman widebody travel.',
    specsLabel: 'DWG-74-WB · 296 PAX · MACH 0.84',
  },
  {
    id: 'bp-tasman-trijet',
    name: 'Classic Tasman Tri-Jet',
    era: '1981 S-DUCT STUDY',
    badgeShort: 'TRI-JET',
    accentColor: '#1F4970',
    secondaryColor: '#B5893A',
    description:
      'Three-engine long-overwater Tasman workhorse with tail-mounted #2 S-duct intake.',
    specsLabel: 'DWG-81-TJ · 252 PAX · 9,200 KM',
  },
  {
    id: 'bp-gold-b747sp',
    name: 'Gold-Foil B747SP',
    era: '1979 ULTRA-LONG RANGE',
    badgeShort: 'GOLD 747SP',
    accentColor: '#A97B24',
    secondaryColor: '#1E2226',
    description:
      'Special Performance short-fuselage queen of the Pacific skies in commemorative gold foil.',
    specsLabel: 'DWG-79-SP · 276 PAX · 12,300 KM',
  },
  {
    id: 'bp-pacific-sst',
    name: 'Supersonic Pacific Concept',
    era: '1992 MACH 2.2 STUDY',
    badgeShort: 'PACIFIC SST',
    accentColor: '#B83227',
    secondaryColor: '#2C6E7F',
    description:
      'Ogival delta-wing droop-nose study designed for 95-minute Sydney–Auckland crossings.',
    specsLabel: 'DWG-92-SST · 144 PAX · MACH 2.20',
  },
];

export const BLUEPRINTS_BY_ID: Record<string, AircraftBlueprintSpec> =
  Object.fromEntries(AIRCRAFT_BLUEPRINTS.map((b) => [b.id, b]));

export interface AchievementProgress {
  current: number;
  target: number;
  unlocked: boolean;
  label?: string;
}

export interface AchievementSpec {
  id: string;
  title: string;
  description: string;
  rewardTokens: number;
  category: 'network' | 'operations' | 'fleet' | 'challenge';
  evaluate: (state: GameState) => AchievementProgress;
}

const REGIONAL_CHALLENGE_CODES = new Set(['HBA', 'CNS', 'DRW', 'ZQN', 'DUD']);

export const ACHIEVEMENTS: AchievementSpec[] = [
  {
    id: 'first_takeoff',
    title: 'Cleared for Takeoff',
    description: 'Open your first commercial route (+2 starter Dispatch Tokens).',
    rewardTokens: 2,
    category: 'network',
    evaluate: (state) => {
      const count = state.routes.length;
      return {
        current: Math.min(1, count),
        target: 1,
        unlocked: state.started && count >= 1,
      };
    },
  },
  {
    id: 'trans_tasman',
    title: 'First Trans-Tasman Crossing',
    description: 'Operate an active route linking Australia and New Zealand.',
    rewardTokens: 2,
    category: 'network',
    evaluate: (state) => {
      const hasCrossing = state.routes.some((r) => {
        if (r.activeAircraftCount <= 0) return false;
        const a = AIRPORTS_BY_CODE[r.from];
        const b = AIRPORTS_BY_CODE[r.to];
        return a && b && a.country !== b.country;
      });
      return {
        current: hasCrossing ? 1 : 0,
        target: 1,
        unlocked: hasCrossing,
      };
    },
  },
  {
    id: 'full_utilisation',
    title: 'Full Utilisation',
    description:
      'Fly a single aircraft across 2+ connected routes at ≥85% daily utilisation.',
    rewardTokens: 2,
    category: 'fleet',
    evaluate: (state) => {
      let bestPct = 0;
      let achieved = false;
      for (const ac of state.fleet) {
        if (
          ac.assignments.length >= 2 &&
          isRouteScheduleConnected(ac.assignments, state.routes)
        ) {
          const u = getAircraftUtilisation(ac, state.routes);
          if (u.pct > bestPct) bestPct = u.pct;
          if (u.pct >= 85) achieved = true;
        }
      }
      return {
        current: Math.min(85, bestPct),
        target: 85,
        unlocked: achieved,
        label: `${bestPct}% / 85%`,
      };
    },
  },
  {
    id: 'budget_baron',
    title: 'Budget Baron',
    description: 'Turn a daily profit on an Extra Low-Cost (ULCC) route.',
    rewardTokens: 2,
    category: 'operations',
    evaluate: (state) => {
      const profitableUlcc = state.routes.some(
        (r) =>
          r.serviceTier === 'extra-low-cost' &&
          r.activeAircraftCount > 0 &&
          r.dailyProfit > 0
      );
      return {
        current: profitableUlcc ? 1 : 0,
        target: 1,
        unlocked: profitableUlcc,
      };
    },
  },
  {
    id: 'kiwi_roots',
    title: 'Kiwi Roots',
    description: 'Start your primary hub in New Zealand and reach 5 active routes.',
    rewardTokens: 2,
    category: 'network',
    evaluate: (state) => {
      const hubSpec = AIRPORTS_BY_CODE[state.startingHubCode];
      const isNzHub = state.started && hubSpec?.country === 'NZ';
      const activeCount = isNzHub
        ? state.routes.filter((r) => r.activeAircraftCount > 0).length
        : 0;
      return {
        current: Math.min(5, activeCount),
        target: 5,
        unlocked: isNzHub && activeCount >= 5,
        label: isNzHub ? `${activeCount} / 5 routes` : 'Start in NZ',
      };
    },
  },
  {
    id: 'regional_pioneer',
    title: 'Regional Pioneer',
    description: 'Launch from a Regional Challenge base (ZQN, DUD, HBA, CNS, DRW) and reach 3 active routes.',
    rewardTokens: 2,
    category: 'challenge',
    evaluate: (state) => {
      const isReg = state.started && REGIONAL_CHALLENGE_CODES.has(state.startingHubCode);
      const activeCount = isReg
        ? state.routes.filter((r) => r.activeAircraftCount > 0).length
        : 0;
      return {
        current: Math.min(3, activeCount),
        target: 3,
        unlocked: isReg && activeCount >= 3,
        label: isReg ? `${activeCount} / 3 routes` : 'Regional start',
      };
    },
  },
  {
    id: 'widebody_flagship',
    title: 'Widebody Flagship',
    description: 'Acquire and operate a B787-9 widebody on an active sector.',
    rewardTokens: 2,
    category: 'fleet',
    evaluate: (state) => {
      const flying787 = state.fleet.some(
        (ac) =>
          ac.specCode === 'B787-9' &&
          ac.assignments.length > 0 &&
          ac.aogDaysRemaining === 0
      );
      return {
        current: flying787 ? 1 : 0,
        target: 1,
        unlocked: flying787,
      };
    },
  },
  {
    id: 'hub_architect',
    title: 'Hub Architect',
    description: 'Establish a secondary hub to unlock 1-stop connecting traffic.',
    rewardTokens: 2,
    category: 'network',
    evaluate: (state) => {
      const hubCount = Object.values(state.airports).filter((a) => a.isHub).length;
      const secondaryCount = Math.max(0, hubCount - 1);
      return {
        current: Math.min(1, secondaryCount),
        target: 1,
        unlocked: state.started && secondaryCount >= 1,
      };
    },
  },
  {
    id: 'cargo_hauler',
    title: 'Cargo Hauler',
    description: 'Earn $250K cumulative belly cargo revenue in a single run.',
    rewardTokens: 2,
    category: 'operations',
    evaluate: (state) => {
      const cur = Math.round(state.cumulativeCargoRevenue);
      const target = 250_000;
      return {
        current: Math.min(target, cur),
        target,
        unlocked: cur >= target,
        label: `$${Math.round(cur / 1000)}K / $250K`,
      };
    },
  },
  {
    id: 'storm_rider',
    title: 'Storm Rider',
    description: 'Resolve 3 weather, diversion, or lightning events at ≥70% reputation.',
    rewardTokens: 2,
    category: 'operations',
    evaluate: (state) => {
      const cur = state.weatherEventsResolvedHighRep;
      return {
        current: Math.min(3, cur),
        target: 3,
        unlocked: cur >= 3,
        label: `${cur} / 3 alerts`,
      };
    },
  },
  {
    id: 'rush_survivor',
    title: 'Rush Survivor',
    description: 'Survive 120 operating days in Rush mode.',
    rewardTokens: 3,
    category: 'challenge',
    evaluate: (state) => {
      const days = state.gameMode === 'rush' ? state.totalDays : 0;
      return {
        current: Math.min(120, days),
        target: 120,
        unlocked: state.gameMode === 'rush' && state.totalDays >= 120,
        label: state.gameMode === 'rush' ? `${days} / 120 days` : 'Rush mode',
      };
    },
  },
  {
    id: 'golden_network',
    title: 'ANZ Trunk Network',
    description: 'Carry 2,500+ daily passengers across your active network.',
    rewardTokens: 3,
    category: 'network',
    evaluate: (state) => {
      const cur = state.dailyPassengers;
      return {
        current: Math.min(2500, cur),
        target: 2500,
        unlocked: cur >= 2500,
        label: `${cur.toLocaleString()} / 2,500 pax`,
      };
    },
  },
  {
    id: 'pacific_gateway',
    title: 'Pacific Gateway',
    description:
      'Open your first active international route to an Asia-Pacific gateway (NAN, DPS, SIN, TPE, HKG, or HND).',
    rewardTokens: 2,
    category: 'network',
    evaluate: (state) => {
      const hasApac = state.routes.some(
        (r) =>
          r.activeAircraftCount > 0 &&
          (APAC_GATEWAY_CODES.has(r.from) || APAC_GATEWAY_CODES.has(r.to))
      );
      return {
        current: hasApac ? 1 : 0,
        target: 1,
        unlocked: hasApac,
      };
    },
  },
  {
    id: 'long_haul_flagship',
    title: 'Long-Haul Flagship',
    description: 'Fly a B787-9 widebody on an active sector into HND, TPE, or SIN.',
    rewardTokens: 3,
    category: 'fleet',
    evaluate: (state) => {
      const flagshipGateways = new Set(['HND', 'TPE', 'SIN']);
      const active787Ids = new Set(
        state.fleet
          .filter((ac) => ac.specCode === 'B787-9' && ac.aogDaysRemaining === 0)
          .map((ac) => ac.id)
      );
      const hasFlagship = state.routes.some(
        (r) =>
          (flagshipGateways.has(r.from) || flagshipGateways.has(r.to)) &&
          r.aircraftIds.some((id) => active787Ids.has(id))
      );
      return {
        current: hasFlagship ? 1 : 0,
        target: 1,
        unlocked: hasFlagship,
      };
    },
  },
  {
    id: 'hub_feeder',
    title: 'Hub Feeder',
    description:
      'Reach the maximum +20% domestic hub feed bonus (4+ domestic spokes) on an active international trunk.',
    rewardTokens: 2,
    category: 'operations',
    evaluate: (state) => {
      let bestSpokes = 0;
      let achieved = false;
      for (const r of state.routes) {
        if (r.activeAircraftCount <= 0) continue;
        if (r.hubFeedSpokes > bestSpokes) bestSpokes = r.hubFeedSpokes;
        if (r.hubFeedBonusPct >= 20) achieved = true;
      }
      return {
        current: Math.min(4, bestSpokes),
        target: 4,
        unlocked: achieved,
        label: `${bestSpokes} / 4 spokes`,
      };
    },
  },
  {
    id: 'seasonal_strategist',
    title: 'Seasonal Strategist',
    description:
      'Maintain ≥85% average network load factor for 15 days during Southern Winter (Jun–Aug).',
    rewardTokens: 3,
    category: 'challenge',
    evaluate: (state) => {
      const days = state.winterHighLoadDays;
      return {
        current: Math.min(15, days),
        target: 15,
        unlocked: days >= 15,
        label: `${days} / 15 winter days`,
      };
    },
  },
  {
    id: 'fifth_freedom',
    title: 'Fifth freedom',
    description:
      'Profitably operate a one-stop fifth-freedom tag route linking an ANZ trunk with an Asia-Pacific gateway.',
    rewardTokens: 3,
    category: 'network',
    evaluate: (state) => {
      const profitableTag = state.tagServices.some(
        (ts) => ts.throughPassengers > 0 && ts.combinedDailyProfit > 0
      );
      return {
        current: profitableTag ? 1 : 0,
        target: 1,
        unlocked: profitableTag,
      };
    },
  },
  {
    id: 'alliance_partner',
    title: 'Alliance partner',
    description:
      'Sign your first international codeshare partnership (Formosa Wings, Lion City Air, Nihon Sky, or Albion Air).',
    rewardTokens: 2,
    category: 'operations',
    evaluate: (state) => {
      const hasCodeshare = state.codeshares.some(
        (c) => c.status === 'active' || c.status === 'warned'
      );
      return {
        current: hasCodeshare ? 1 : 0,
        target: 1,
        unlocked: hasCodeshare,
      };
    },
  },
  {
    id: 'kangaroo_route',
    title: 'Kangaroo route',
    description:
      'Connect Australia or New Zealand to Europe (LHR, CDG, or FRA) via a one-stop fifth-freedom tag or ultra-long-haul nonstop.',
    rewardTokens: 3,
    category: 'network',
    evaluate: (state) => {
      const europeCodes = new Set(['LHR', 'CDG', 'FRA']);
      const isAnz = (code: string) => {
        const s = AIRPORTS_BY_CODE[code];
        return Boolean(s && !s.isApacGateway && !s.isGlobalGateway);
      };
      const hasTagKangaroo = state.tagServices.some(
        (ts) =>
          ts.dailySeatsPerLeg > 0 &&
          ((isAnz(ts.originCode) && europeCodes.has(ts.gatewayCode)) ||
            (isAnz(ts.gatewayCode) && europeCodes.has(ts.originCode)))
      );
      const hasNonstopKangaroo = state.routes.some(
        (r) =>
          r.activeAircraftCount > 0 &&
          ((isAnz(r.from) && europeCodes.has(r.to)) ||
            (isAnz(r.to) && europeCodes.has(r.from)))
      );
      const achieved = hasTagKangaroo || hasNonstopKangaroo;
      return {
        current: achieved ? 1 : 0,
        target: 1,
        unlocked: achieved,
      };
    },
  },
  {
    id: 'global_carrier',
    title: 'Global carrier',
    description:
      'Operate active flights serving ANZ, Asia-Pacific, and at least two Global gateway regions (Middle East, Europe, North America, or South America).',
    rewardTokens: 3,
    category: 'network',
    evaluate: (state) => {
      let hasAnz = false;
      let hasApac = false;
      const globalRegions = new Set<string>();
      for (const r of state.routes) {
        if (r.activeAircraftCount <= 0) continue;
        for (const code of [r.from, r.to]) {
          const spec = AIRPORTS_BY_CODE[code];
          if (!spec) continue;
          if (spec.isGlobalGateway && spec.globalRegion) {
            globalRegions.add(spec.globalRegion);
          } else if (spec.isApacGateway) {
            hasApac = true;
          } else {
            hasAnz = true;
          }
        }
      }
      const score =
        (hasAnz ? 1 : 0) + (hasApac ? 1 : 0) + Math.min(2, globalRegions.size);
      const unlocked = hasAnz && hasApac && globalRegions.size >= 2;
      return {
        current: score,
        target: 4,
        unlocked,
        label: `${globalRegions.size}/2 global regions`,
      };
    },
  },
  {
    id: 'southern_ocean_crossing',
    title: 'Southern ocean crossing',
    description:
      'Profitably operate a nonstop route linking Australia or New Zealand with South America (SCL, EZE, or GRU).',
    rewardTokens: 3,
    category: 'network',
    evaluate: (state) => {
      const hasProfitableCrossing = state.routes.some((r) => {
        if (r.activeAircraftCount <= 0 || r.dailyProfit <= 0) return false;
        const a = AIRPORTS_BY_CODE[r.from];
        const b = AIRPORTS_BY_CODE[r.to];
        if (!a || !b) return false;
        const aIsAnz = !a.isApacGateway && !a.isGlobalGateway;
        const bIsAnz = !b.isApacGateway && !b.isGlobalGateway;
        const aIsSa = a.globalRegion === 'south-america';
        const bIsSa = b.globalRegion === 'south-america';
        return (aIsAnz && bIsSa) || (bIsAnz && aIsSa);
      });
      return {
        current: hasProfitableCrossing ? 1 : 0,
        target: 1,
        unlocked: hasProfitableCrossing,
      };
    },
  },
  {
    id: 'airspace_strategist',
    title: 'Airspace strategist',
    description:
      'Profitably operate a detoured Europe–East Asia sector avoiding Northern Airspace for 10 days, or resolve 2 global NOTAM events.',
    rewardTokens: 3,
    category: 'challenge',
    evaluate: (state) => {
      const detourDays = state.airspaceDetourProfitableDays;
      const eventsResolved = state.globalEventsResolvedCount;
      const unlocked = detourDays >= 10 || eventsResolved >= 2;
      return {
        current: unlocked ? 10 : Math.max(detourDays, eventsResolved * 5),
        target: 10,
        unlocked,
        label:
          eventsResolved >= 2
            ? `${eventsResolved} NOTAMs resolved`
            : `${detourDays}/10 detour days · ${eventsResolved}/2 NOTAMs`,
      };
    },
  },
];

export interface LogbookState {
  version: 1;
  tokens: number;
  duplicateShards: number; // 2 shards => +1 Dispatch Token refund
  unlockedAchievements: Record<string, number>; // achievementId -> unlock timestamp
  unlockedStamps: Record<string, StampInkFinish>; // stampId -> selected ink finish
  pinnedStampId: string | null;
  unlockedBlueprints: string[];
  activeBlueprintId: string | null;
  totalPulls: number;
  hasUnread: boolean;
}

export function createDefaultLogbook(): LogbookState {
  return {
    version: 1,
    tokens: 1, // 1 welcome token so players can immediately try the Dispenser (+2 more on first route)
    duplicateShards: 0,
    unlockedAchievements: {},
    unlockedStamps: {},
    pinnedStampId: null,
    unlockedBlueprints: [],
    activeBlueprintId: null,
    totalPulls: 0,
    hasUnread: false,
  };
}

export function loadLogbook(): LogbookState {
  if (typeof window === 'undefined') return createDefaultLogbook();
  try {
    const raw = window.localStorage.getItem(LOGBOOK_STORAGE_KEY);
    if (!raw) return createDefaultLogbook();
    const parsed = JSON.parse(raw) as Partial<LogbookState>;
    const base = createDefaultLogbook();
    return {
      version: 1,
      tokens:
        typeof parsed.tokens === 'number' && Number.isFinite(parsed.tokens)
          ? Math.max(0, Math.floor(parsed.tokens))
          : base.tokens,
      duplicateShards:
        typeof parsed.duplicateShards === 'number' &&
        Number.isFinite(parsed.duplicateShards)
          ? Math.max(0, Math.floor(parsed.duplicateShards))
          : 0,
      unlockedAchievements:
        parsed.unlockedAchievements && typeof parsed.unlockedAchievements === 'object'
          ? parsed.unlockedAchievements
          : {},
      unlockedStamps:
        parsed.unlockedStamps && typeof parsed.unlockedStamps === 'object'
          ? parsed.unlockedStamps
          : {},
      pinnedStampId:
        typeof parsed.pinnedStampId === 'string' &&
        parsed.unlockedStamps &&
        parsed.pinnedStampId in parsed.unlockedStamps
          ? parsed.pinnedStampId
          : null,
      unlockedBlueprints: Array.isArray(parsed.unlockedBlueprints)
        ? parsed.unlockedBlueprints.filter(
            (id): id is string => typeof id === 'string' && id in BLUEPRINTS_BY_ID
          )
        : [],
      activeBlueprintId:
        typeof parsed.activeBlueprintId === 'string' &&
        Array.isArray(parsed.unlockedBlueprints) &&
        parsed.unlockedBlueprints.includes(parsed.activeBlueprintId)
          ? parsed.activeBlueprintId
          : null,
      totalPulls:
        typeof parsed.totalPulls === 'number' && Number.isFinite(parsed.totalPulls)
          ? Math.max(0, Math.floor(parsed.totalPulls))
          : 0,
      hasUnread: Boolean(parsed.hasUnread),
    };
  } catch {
    return createDefaultLogbook();
  }
}

export function saveLogbook(logbook: LogbookState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOGBOOK_STORAGE_KEY, JSON.stringify(logbook));
  } catch {
    // Ignore storage failures in private browsing
  }
}

/**
 * Evaluates all achievements against the current GameState and unlocks any newly
 * satisfied achievements, awarding their Dispatch Tokens.
 */
export function evaluateLogbookAchievements(
  logbook: LogbookState,
  state: GameState
): { nextLogbook: LogbookState; newlyUnlocked: AchievementSpec[] } {
  if (!state.started) {
    return { nextLogbook: logbook, newlyUnlocked: [] };
  }

  const newlyUnlocked: AchievementSpec[] = [];
  let addedTokens = 0;

  for (const ach of ACHIEVEMENTS) {
    if (logbook.unlockedAchievements[ach.id]) continue;
    const res = ach.evaluate(state);
    if (res.unlocked) {
      newlyUnlocked.push(ach);
      addedTokens += ach.rewardTokens;
    }
  }

  if (newlyUnlocked.length === 0) {
    return { nextLogbook: logbook, newlyUnlocked: [] };
  }

  const now = Date.now();
  const nextUnlocked = { ...logbook.unlockedAchievements };
  for (const ach of newlyUnlocked) {
    nextUnlocked[ach.id] = now;
  }

  const nextLogbook: LogbookState = {
    ...logbook,
    tokens: logbook.tokens + addedTokens,
    unlockedAchievements: nextUnlocked,
    hasUnread: true,
  };

  return { nextLogbook, newlyUnlocked };
}

export type GachaPullItem =
  | { kind: 'stamp'; spec: CityStampSpec }
  | { kind: 'blueprint'; spec: AircraftBlueprintSpec };

export interface GachaPullResult {
  item: GachaPullItem;
  isDuplicate: boolean;
  refundedToken: boolean;
  upgradedGoldFoil: boolean;
}

/**
 * Spends 1 Dispatch Token to pull a collectible capsule from the archival dispenser.
 * Strongly weights unowned collectibles so players build their collection steadily,
 * while duplicate pulls convert into Brass Shards (2 shards = +1 Token refund)
 * and upgrade non-gold stamps to Gold Foil.
 */
export function pullGachaCapsule(
  logbook: LogbookState
): { nextLogbook: LogbookState; result: GachaPullResult | null } {
  if (logbook.tokens < 1) {
    return { nextLogbook: logbook, result: null };
  }

  const pool: { item: GachaPullItem; weight: number }[] = [];

  for (const stamp of CITY_STAMPS) {
    const owned = stamp.id in logbook.unlockedStamps;
    pool.push({
      item: { kind: 'stamp', spec: stamp },
      weight: owned ? 1.0 : 5.2,
    });
  }

  for (const bp of AIRCRAFT_BLUEPRINTS) {
    const owned = logbook.unlockedBlueprints.includes(bp.id);
    pool.push({
      item: { kind: 'blueprint', spec: bp },
      weight: owned ? 0.65 : 3.4,
    });
  }

  const totalWeight = pool.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = Math.random() * totalWeight;
  let picked = pool[pool.length - 1].item;
  for (const entry of pool) {
    roll -= entry.weight;
    if (roll <= 0) {
      picked = entry.item;
      break;
    }
  }

  let nextTokens = logbook.tokens - 1;
  let nextShards = logbook.duplicateShards;
  const nextStamps = { ...logbook.unlockedStamps };
  let nextBlueprints = [...logbook.unlockedBlueprints];
  let isDuplicate = false;
  let refundedToken = false;
  let upgradedGoldFoil = false;

  if (picked.kind === 'stamp') {
    const stampId = picked.spec.id;
    if (stampId in nextStamps) {
      isDuplicate = true;
      if (nextStamps[stampId] !== 'gold') {
        nextStamps[stampId] = 'gold';
        upgradedGoldFoil = true;
      }
      nextShards += 1;
      if (nextShards >= 2) {
        nextShards -= 2;
        nextTokens += 1;
        refundedToken = true;
      }
    } else {
      nextStamps[stampId] = 'charcoal';
    }
  } else {
    const bpId = picked.spec.id;
    if (nextBlueprints.includes(bpId)) {
      isDuplicate = true;
      nextShards += 1;
      if (nextShards >= 2) {
        nextShards -= 2;
        nextTokens += 1;
        refundedToken = true;
      }
    } else {
      nextBlueprints = [...nextBlueprints, bpId];
    }
  }

  const nextLogbook: LogbookState = {
    ...logbook,
    tokens: nextTokens,
    duplicateShards: nextShards,
    unlockedStamps: nextStamps,
    unlockedBlueprints: nextBlueprints,
    totalPulls: logbook.totalPulls + 1,
  };

  return {
    nextLogbook,
    result: {
      item: picked,
      isDuplicate,
      refundedToken,
      upgradedGoldFoil,
    },
  };
}
