import { useState } from 'react';
import {
  AIRPORTS_BY_CODE,
  GAME_MODE_CONFIG,
  STARTER_HUB_CODES,
  formatPopCompact,
  loadRushBestRecord,
} from '../sim/catalog';
import type { GameMode } from '../types/game';

interface HubSelectorModalProps {
  initialMode?: GameMode;
  initialAirlineName?: string;
  onSelectHub: (hubCode: string, airlineName: string, gameMode: GameMode) => void;
  onHoverHub: (hubCode: string | null) => void;
}

const MODES: GameMode[] = ['executive', 'rush', 'sandbox'];

const HUB_NOTES: Record<string, string> = {
  BNE: 'Fast-growing Sunbelt gateway (+2.1%/yr). Direct reach to Sydney, Melbourne, Cairns & the Tasman.',
  SYD: 'Australia’s premier business hub. Anchors the Golden Triangle and trans-Tasman flagship demand.',
  MEL: 'Surging southern metropolis (+1.9%/yr). Strong links to Sydney, Adelaide, Hobart & New Zealand.',
  AKL: 'New Zealand’s Pacific gateway. Command domestic NZ feeders plus high-yield Tasman trunk arcs.',
};

export function HubSelectorModal({
  initialMode = 'executive',
  initialAirlineName = 'Southern Cross',
  onSelectHub,
  onHoverHub,
}: HubSelectorModalProps) {
  const [airlineName, setAirlineName] = useState(initialAirlineName);
  const [gameMode, setGameMode] = useState<GameMode>(initialMode);
  const rushBest = loadRushBestRecord();
  const modeCfg = GAME_MODE_CONFIG[gameMode];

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
            Build a resilient trans-Tasman network as real city populations compound each month.
            Balance frequency, belly cargo, fuel cycles, maintenance policy, and rival competition.
          </p>
        </div>

        <div className="start-body">
          <div className="airline-name-row">
            <label htmlFor="airline-name-input" className="section-label" style={{ marginBottom: 0 }}>
              Airline Name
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

          <div className="section-label">Select Starting Hub</div>
          <div className="hub-grid">
            {STARTER_HUB_CODES.map((code) => {
              const ap = AIRPORTS_BY_CODE[code];
              return (
                <button
                  key={code}
                  id={`choose-hub-${code}`}
                  type="button"
                  className="hub-option"
                  onClick={() => onSelectHub(code, airlineName, gameMode)}
                  onMouseEnter={() => onHoverHub(code)}
                  onMouseLeave={() => onHoverHub(null)}
                >
                  <div className="hub-option-head">
                    <span className="hub-option-city">{ap.name}</span>
                    <span className="iata-pill hub">{ap.code}</span>
                  </div>
                  <div className="hub-option-stats">
                    <span>Pop {formatPopCompact(ap.basePopulation)}</span>
                    <span>+{(ap.annualGrowthRate * 100).toFixed(1)}%/yr</span>
                    <span>{ap.initialGateSlots} slots</span>
                  </div>
                  <div className="hub-option-note">{HUB_NOTES[code]}</div>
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
