import { useState } from 'react';
import {
  ANZ_AIRPORTS,
  GAME_MODE_CONFIG,
  formatPopCompact,
  loadRushBestRecord,
} from '../sim/catalog';
import type { LogbookState } from '../sim/logbook';
import type { AirportSpec, GameMode } from '../types/game';
import { CityStampSvg } from './CollectibleArtwork';

interface HubSelectorModalProps {
  initialMode?: GameMode;
  initialAirlineName?: string;
  logbook: LogbookState;
  onSelectHub: (hubCode: string, airlineName: string, gameMode: GameMode) => void;
  onHoverHub: (hubCode: string | null) => void;
}

const MODES: GameMode[] = ['executive', 'rush', 'sandbox'];

function getDemandTier(ap: AirportSpec): {
  label: string;
  tone: 'teal' | 'neutral' | 'amber';
} {
  if (ap.basePopulation >= 1_700_000) {
    return { label: 'Major Hub', tone: 'teal' };
  }
  if (ap.basePopulation >= 400_000) {
    return { label: 'Mid-Tier Base', tone: 'neutral' };
  }
  return { label: 'Regional Challenge', tone: 'amber' };
}

const AU_AIRPORTS = ANZ_AIRPORTS.filter((a) => a.country === 'AU');
const NZ_AIRPORTS = ANZ_AIRPORTS.filter((a) => a.country === 'NZ');

export function HubSelectorModal({
  initialMode = 'executive',
  initialAirlineName = 'Southern Cross',
  logbook,
  onSelectHub,
  onHoverHub,
}: HubSelectorModalProps) {
  const [airlineName, setAirlineName] = useState(initialAirlineName);
  const [gameMode, setGameMode] = useState<GameMode>(initialMode);
  const [countryTab, setCountryTab] = useState<'AU' | 'NZ'>('AU');
  const rushBest = loadRushBestRecord();
  const modeCfg = GAME_MODE_CONFIG[gameMode];

  const visibleAirports = countryTab === 'AU' ? AU_AIRPORTS : NZ_AIRPORTS;
  const pinnedStampId = logbook.pinnedStampId;
  const pinnedFinish = pinnedStampId
    ? logbook.unlockedStamps[pinnedStampId] ?? 'charcoal'
    : 'charcoal';

  return (
    <div
      className="start-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hub-dialog-title"
    >
      <div className="start-card">
        <div className="start-header">
          <div className="start-header-kicker">
            GREAT CIRCLE · AUSTRALIA &amp; NEW ZEALAND · JAN 2026
          </div>
          <h2 id="hub-dialog-title">Launch Your ANZ Airline</h2>
          <p>
            Choose any Australian or New Zealand airport as your starting base.
            Balance frequency, belly cargo, fuel cycles, maintenance policy, and rival competition.
          </p>
        </div>

        <div className="start-body">
          <div className="airline-name-row">
            <label
              htmlFor="airline-name-input"
              className="section-label"
              style={{ marginBottom: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              {pinnedStampId ? (
                <CityStampSvg stampId={pinnedStampId} finish={pinnedFinish} size={24} />
              ) : null}
              <span>Airline Name</span>
            </label>
            <input
              id="airline-name-input"
              type="text"
              maxLength={24}
              value={airlineName}
              onChange={(e) => setAirlineName(e.target.value)}
              placeholder="Southern Cross"
              className="airline-name-input"
            />
          </div>

          <div className="mode-selector-block">
            <div className="section-label">Game Mode</div>
            <div className="segmented mode-segmented" role="radiogroup" aria-label="Game mode">
              {MODES.map((m) => {
                const cfg = GAME_MODE_CONFIG[m];
                const isSelected = gameMode === m;
                return (
                  <button
                    key={m}
                    id={`mode-${m}`}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    className={`seg-btn mode-seg-btn ${isSelected ? 'active' : ''}`}
                    onClick={() => setGameMode(m)}
                  >
                    <span>{cfg.label}</span>
                    <small>
                      {m === 'executive'
                        ? 'Strategic'
                        : m === 'rush'
                        ? 'Arcade'
                        : '$250M Free'}
                    </small>
                  </button>
                );
              })}
            </div>
            <p className="mode-description" data-testid="mode-description">
              {modeCfg.tagline}
            </p>
            {gameMode === 'rush' ? (
              <div className="rush-best-pill mono" data-testid="rush-best-pill">
                {rushBest ? (
                  <>
                    <span>RUSH BEST:</span>
                    <strong>
                      {rushBest.bestDays} {rushBest.bestDays === 1 ? 'day' : 'days'} ·{' '}
                      {rushBest.bestPassengers.toLocaleString()} pax
                    </strong>
                  </>
                ) : (
                  <span>RUSH BEST: No record yet — survive the escalating terminal rush</span>
                )}
              </div>
            ) : null}
          </div>

          <div className="hub-selector-header">
            <div className="section-label" style={{ marginBottom: 0 }}>
              Select Starting Base ({ANZ_AIRPORTS.length} ANZ Airports)
            </div>
            <div className="country-tabs" role="tablist" aria-label="Airport country filter">
              <button
                id="hub-tab-AU"
                type="button"
                role="tab"
                aria-selected={countryTab === 'AU'}
                className={`country-tab-btn ${countryTab === 'AU' ? 'active' : ''}`}
                onClick={() => setCountryTab('AU')}
              >
                Australia ({AU_AIRPORTS.length})
              </button>
              <button
                id="hub-tab-NZ"
                type="button"
                role="tab"
                aria-selected={countryTab === 'NZ'}
                className={`country-tab-btn ${countryTab === 'NZ' ? 'active' : ''}`}
                onClick={() => setCountryTab('NZ')}
              >
                New Zealand ({NZ_AIRPORTS.length})
              </button>
            </div>
          </div>

          <div className="hub-grid hub-grid-scroll">
            {visibleAirports.map((ap) => {
              const tier = getDemandTier(ap);
              const startSlots = Math.max(ap.initialGateSlots, 8);
              return (
                <button
                  key={ap.code}
                  id={`choose-hub-${ap.code}`}
                  type="button"
                  className="hub-option hub-option-compact"
                  onClick={() => onSelectHub(ap.code, airlineName, gameMode)}
                  onMouseEnter={() => onHoverHub(ap.code)}
                  onMouseLeave={() => onHoverHub(null)}
                >
                  <div className="hub-option-head">
                    <div className="hub-city-meta">
                      <span className="iata-pill hub">{ap.code}</span>
                      <div>
                        <div className="hub-option-city">{ap.name}</div>
                        <div className="hub-option-region">{ap.region}</div>
                      </div>
                    </div>
                    <span className={`badge ${tier.tone}`}>{tier.label}</span>
                  </div>
                  <div className="hub-option-stats">
                    <span>Pop {formatPopCompact(ap.basePopulation)}</span>
                    <span>+{(ap.annualGrowthRate * 100).toFixed(1)}%/yr</span>
                    <span>{startSlots} slots</span>
                    {ap.runwayLengthM < 2250 ? (
                      <span>{ap.runwayLengthM.toLocaleString()}m rwy</span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="start-footer">
            <span>
              <strong>Starting Allocation:</strong>{' '}
              {gameMode === 'sandbox'
                ? '$250M unlimited capital'
                : '$15.0M cash'}{' '}
              · 1× ATR-72 &amp; 1× E190-E2
            </span>
            <span className="mono">DRAG BETWEEN CITIES TO OPEN ROUTES</span>
          </div>
        </div>
      </div>
    </div>
  );
}
