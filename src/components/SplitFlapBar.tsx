import { useEffect, useRef, useState } from 'react';
import { formatMoneyCompact, getSeasonInfo } from '../sim/catalog';
import { formatBoardDate } from '../sim/simulation';
import type { GameState, SimSpeed } from '../types/game';

interface FlapTileProps {
  label: string;
  value: string;
  tone?: 'default' | 'positive' | 'negative' | 'warning';
  width?: 'wide' | 'normal' | 'compact';
  onClick?: () => void;
  active?: boolean;
  badge?: string;
  badgeTone?: 'terracotta' | 'crimson';
  id?: string;
}

function FlapTile({
  label,
  value,
  tone = 'default',
  width = 'normal',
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
      className={`flap-cell ${onClick ? 'clickable' : ''}`}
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
        <span>{label}</span>
        {badge ? (
          <span className={`idle-pip ${badgeTone === 'crimson' ? 'aog' : ''}`}>
            {badge}
          </span>
        ) : null}
      </div>
      <div className={cls}>{value}</div>
    </div>
  );
}

interface SplitFlapBarProps {
  state: GameState;
  fleetDrawerOpen: boolean;
  manualOpen: boolean;
  onToggleFleetDrawer: () => void;
  onToggleManual: () => void;
  onSetSpeed: (speed: SimSpeed) => void;
}

export function SplitFlapBar({
  state,
  fleetDrawerOpen,
  manualOpen,
  onToggleFleetDrawer,
  onToggleManual,
  onSetSpeed,
}: SplitFlapBarProps) {
  const season = getSeasonInfo(state.month);
  const aogCount = state.fleet.filter((f) => f.aogDaysRemaining > 0).length;
  const idleCount = state.fleet.filter(
    (f) => f.assignedRouteId === null && f.aogDaysRemaining === 0
  ).length;

  const dateText = formatBoardDate(state.year, state.month, state.day);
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

  return (
    <header className="splitflap-bar" aria-label="Operations departure board">
      <div className="brand-plate">
        <div className="brand-mark" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" />
          </svg>
        </div>
        <div>
          <h1 className="brand-title">Southern Cross</h1>
          <div className="brand-sub">ANZ AIRWAYS OPS</div>
        </div>
      </div>

      <div className="flap-strip">
        <FlapTile id="flap-date" label="Date" value={dateText} width="wide" />
        <FlapTile
          id="flap-cash"
          label="Cash"
          value={cashText}
          tone={state.cash < 500_000 ? 'warning' : 'default'}
        />
        <FlapTile
          id="flap-daily-net"
          label="Daily Net"
          value={netText}
          tone={netTone}
        />
        <FlapTile
          id="flap-reputation"
          label="Reputation"
          value={repText}
          tone={repTone}
          width="compact"
        />
        <FlapTile
          id="flap-fleet"
          label="Fleet"
          value={String(state.fleet.length)}
          width="compact"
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
          <span className="season-tag-detail">{season.detail}</span>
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
              disabled={state.activeEvent !== null}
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
    </header>
  );
}
