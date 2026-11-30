import { useEffect, useRef, useState } from 'react';
import {
  FUEL_PRICE_CONFIG,
  GAME_MODE_CONFIG,
  MONTH_NAMES,
  formatMoneyCompact,
  getSeasonInfo,
} from '../sim/catalog';
import type { LogbookState } from '../sim/logbook';
import { formatBoardDate } from '../sim/simulation';
import type { GameState, SimSpeed } from '../types/game';
import { CityStampSvg } from './CollectibleArtwork';

interface FlapTileProps {
  label: string;
  mobileLabel?: string;
  value: string;
  mobileValue?: string;
  tone?: 'default' | 'positive' | 'negative' | 'warning';
  width?: 'wide' | 'normal' | 'compact';
  className?: string;
  onClick?: () => void;
  active?: boolean;
  badge?: string;
  badgeTone?: 'terracotta' | 'crimson';
  id?: string;
}

function FlapTile({
  label,
  mobileLabel,
  value,
  mobileValue,
  tone = 'default',
  width = 'normal',
  className = '',
  onClick,
  active,
  badge,
  badgeTone = 'terracotta',
  id,
}: FlapTileProps) {
  const prevRef = useRef(value);
  const [flipping, setFlipping] = useState(false);

  useEffect(() => {
    if (prevRef.current !== value) {
      prevRef.current = value;
      setFlipping(true);
      const t = window.setTimeout(() => setFlipping(false), 190);
      return () => window.clearTimeout(t);
    }
  }, [value]);

  const cls = [
    'flap-tile',
    width === 'wide' ? 'wide' : width === 'compact' ? 'compact' : '',
    tone !== 'default' ? tone : '',
    flipping ? 'flipping' : '',
    active ? 'active-drawer' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      id={id}
      className={`flap-cell ${onClick ? 'clickable' : ''} ${className}`.trim()}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
    >
      <div className="flap-label">
        {mobileLabel ? (
          <>
            <span className="flap-desktop-only">{label}</span>
            <span className="flap-mobile-only">{mobileLabel}</span>
          </>
        ) : (
          <span>{label}</span>
        )}
        {badge ? (
          <span className={`idle-pip ${badgeTone === 'crimson' ? 'aog' : ''}`}>
            {badge}
          </span>
        ) : null}
      </div>
      <div className={cls}>
        {mobileValue ? (
          <>
            <span className="flap-desktop-only">{value}</span>
            <span className="flap-mobile-only">{mobileValue}</span>
          </>
        ) : (
          value
        )}
      </div>
    </div>
  );
}

interface SplitFlapBarProps {
  state: GameState;
  logbook: LogbookState;
  fleetDrawerOpen: boolean;
  logbookOpen: boolean;
  manualOpen: boolean;
  muted: boolean;
  onToggleFleetDrawer: () => void;
  onToggleLogbook: () => void;
  onToggleManual: () => void;
  onToggleMute: () => void;
  onSetSpeed: (speed: SimSpeed) => void;
}

export function SplitFlapBar({
  state,
  logbook,
  fleetDrawerOpen,
  logbookOpen,
  manualOpen,
  muted,
  onToggleFleetDrawer,
  onToggleLogbook,
  onToggleManual,
  onToggleMute,
  onSetSpeed,
}: SplitFlapBarProps) {
  const season = getSeasonInfo(state.month);
  const fuelCfg = FUEL_PRICE_CONFIG[state.fuelPriceTier];
  const modeCfg = GAME_MODE_CONFIG[state.gameMode];
  const aogCount = state.fleet.filter((f) => f.aogDaysRemaining > 0).length;
  const idleCount = state.fleet.filter(
    (f) => f.assignments.length === 0 && f.aogDaysRemaining === 0
  ).length;

  const dateText = formatBoardDate(state.year, state.month, state.day);
  const mobileDateText = `${MONTH_NAMES[(state.month - 1) % 12]} Y${Math.max(1, state.year - 2025)}`;
  const cashText = formatMoneyCompact(state.cash);
  const netText = formatMoneyCompact(state.dailyNetProfit, true);
  const repText = `${Math.round(state.reputation)}%`;

  const netTone =
    state.dailyNetProfit > 0
      ? 'positive'
      : state.dailyNetProfit < 0
      ? 'negative'
      : 'default';

  const repTone =
    state.reputation >= 75
      ? 'positive'
      : state.reputation >= 52
      ? 'warning'
      : 'negative';

  const fuelTone =
    state.fuelPriceTier === 'low'
      ? 'positive'
      : state.fuelPriceTier === 'elevated'
      ? 'warning'
      : state.fuelPriceTier === 'spike'
      ? 'negative'
      : 'default';

  const speeds: { val: SimSpeed; label: string; id: string; title: string }[] = [
    { val: 0, label: 'Pause', id: 'speed-pause', title: 'Pause (Space)' },
    { val: 1, label: '1×', id: 'speed-1x', title: '1x speed' },
    { val: 2, label: '2×', id: 'speed-2x', title: '2x speed' },
    { val: 4, label: '4×', id: 'speed-4x', title: '4x speed' },
  ];

  const fleetBadge =
    aogCount > 0
      ? `${aogCount} AOG`
      : idleCount > 0
      ? `${idleCount} IDLE`
      : undefined;

  const pinnedStampId = logbook.pinnedStampId;
  const pinnedFinish = pinnedStampId
    ? logbook.unlockedStamps[pinnedStampId] ?? 'charcoal'
    : 'charcoal';
  const showLogbookDot = logbook.hasUnread || logbook.tokens > 0;

  return (
    <header className="splitflap-bar" aria-label="Operations departure board">
      <div className="brand-plate">
        <div className="brand-mark" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M4 17 Q 12 4 20 9" strokeLinecap="round" />
            <circle cx="4" cy="17" r="2.2" fill="currentColor" stroke="none" />
            <circle cx="20" cy="9" r="2.2" fill="currentColor" stroke="none" />
          </svg>
        </div>
        {pinnedStampId ? (
          <span className="brand-stamp-mobile" title="Pinned city stamp">
            <CityStampSvg stampId={pinnedStampId} finish={pinnedFinish} size={18} />
          </span>
        ) : null}
        <div className="brand-copy">
          <h1 className="brand-title">Great Circle</h1>
          <div className="brand-sub-row">
            {pinnedStampId ? (
              <span className="pinned-stamp-mini" title="Pinned city stamp">
                <CityStampSvg stampId={pinnedStampId} finish={pinnedFinish} size={16} />
              </span>
            ) : null}
            <div className="brand-sub">{state.airlineName.toUpperCase()}</div>
          </div>
        </div>
        {state.started ? (
          <span
            id="mode-badge"
            data-mode={state.gameMode}
            className={`mode-badge mode-${state.gameMode}`}
            title={`${modeCfg.label} mode`}
          >
            {modeCfg.label}
          </span>
        ) : null}
      </div>

      <div className="flap-strip" data-testid="mobile-telemetry-strip">
        <FlapTile
          id="flap-cash"
          label="Cash"
          mobileLabel="CASH"
          value={cashText}
          tone={state.cash < 500_000 ? 'warning' : 'default'}
        />
        <FlapTile
          id="flap-daily-net"
          label="Daily Net"
          mobileLabel="NET/DAY"
          value={netText}
          tone={netTone}
        />
        <FlapTile
          id="flap-reputation"
          label="Reputation"
          mobileLabel="REP"
          value={repText}
          tone={repTone}
          width="compact"
        />
        <FlapTile
          id="flap-date"
          label="Date"
          mobileLabel="DATE"
          value={dateText}
          mobileValue={mobileDateText}
          width="wide"
        />
        <FlapTile
          id="flap-fuel"
          label="Fuel"
          mobileLabel="FUEL"
          value={fuelCfg.short}
          tone={fuelTone}
          width="compact"
          className="flap-cell-mobile-only"
        />
        <FlapTile
          id="flap-fleet"
          label="Fleet"
          value={String(state.fleet.length)}
          width="compact"
          className="flap-cell-desktop-only"
          active={fleetDrawerOpen}
          onClick={onToggleFleetDrawer}
          badge={fleetBadge}
          badgeTone={aogCount > 0 ? 'crimson' : 'terracotta'}
        />
      </div>

      <div className="board-right">
        <div className="season-tag">
          <span className={`season-tag-name ${season.active ? '' : 'steady'}`}>
            {season.label}
          </span>
          <span className="season-tag-detail">
            FUEL:{' '}
            <strong
              className={`mono ${
                state.fuelPriceTier === 'spike'
                  ? 'fuel-spike'
                  : state.fuelPriceTier === 'elevated'
                  ? 'fuel-high'
                  : state.fuelPriceTier === 'low'
                  ? 'fuel-low'
                  : ''
              }`}
            >
              {fuelCfg.short} ({Math.round(fuelCfg.mult * 100)}%)
            </strong>{' '}
            · {season.detail}
          </span>
        </div>

        <div className="speed-rack" role="group" aria-label="Simulation speed">
          {speeds.map((s) => (
            <button
              key={s.val}
              id={s.id}
              type="button"
              className={`speed-btn ${s.val === 0 ? 'paused' : ''} ${
                state.speed === s.val ? 'active' : ''
              }`}
              disabled={
                state.activeEvent !== null ||
                state.activeGlobalEvent !== null ||
                state.gameOver !== null
              }
              onClick={() => onSetSpeed(s.val)}
              aria-label={s.title}
              title={s.title}
            >
              {s.val === 0 ? (
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 14 14"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <rect x="2.2" y="1.5" width="3.4" height="11" rx="1.1" />
                  <rect x="8.4" y="1.5" width="3.4" height="11" rx="1.1" />
                </svg>
              ) : s.val === 1 ? (
                <>
                  <svg
                    width="9"
                    height="9"
                    viewBox="0 0 12 12"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M2.5 1.6a.6.6 0 0 1 .9-.52l7 4.4a.6.6 0 0 1 0 1.04l-7 4.4a.6.6 0 0 1-.9-.52V1.6Z" />
                  </svg>
                  <span>1×</span>
                </>
              ) : (
                <span>{s.label}</span>
              )}
            </button>
          ))}
        </div>

        <div className="utility-rack">
          <button
            id="open-logbook-btn"
            type="button"
            className={`help-btn logbook-icon-btn ${logbookOpen ? 'active' : ''}`}
            onClick={onToggleLogbook}
            aria-label="Open Flight Logbook"
            title={`Flight Logbook (${logbook.tokens} Dispatch ${logbook.tokens === 1 ? 'Token' : 'Tokens'})`}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 20h14" />
              <path d="M6 17h12v-2a3 3 0 0 0-3-3H9a3 3 0 0 0-3 3v2Z" />
              <path d="M10 12V8.8a2.8 2.8 0 1 1 4 0V12" />
            </svg>
            {showLogbookDot ? (
              <span className="logbook-badge-dot" aria-hidden="true" />
            ) : null}
          </button>

          <button
            id="toggle-mute-btn"
            type="button"
            className={`help-btn ${muted ? 'muted' : ''}`}
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute soundscape' : 'Mute soundscape'}
            title={muted ? 'Unmute audio' : 'Mute audio'}
          >
            {muted ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <line x1="23" y1="9" x2="17" y2="15" />
                <line x1="17" y1="9" x2="23" y2="15" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              </svg>
            )}
          </button>

          <button
            id="open-manual-btn"
            type="button"
            className={`help-btn ${manualOpen ? 'active' : ''}`}
            onClick={onToggleManual}
            aria-label="Open Operations Manual"
            title="Operations Manual (?)"
          >
            ?
          </button>
        </div>
      </div>
    </header>
  );
}
