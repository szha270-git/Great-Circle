import { GAME_MODE_CONFIG, formatMoneyCompact } from '../sim/catalog';
import type { GameMode, GameOverInfo, RushBestRecord } from '../types/game';

interface GameOverModalProps {
  gameMode: GameMode;
  airlineName: string;
  gameOver: GameOverInfo;
  rushBest?: RushBestRecord | null;
  isNewBestDays?: boolean;
  isNewBestPassengers?: boolean;
  onPlayAgain: () => void;
  onSwitchMode: () => void;
}

export function GameOverModal({
  gameMode,
  airlineName,
  gameOver,
  rushBest,
  isNewBestDays = false,
  isNewBestPassengers = false,
  onPlayAgain,
  onSwitchMode,
}: GameOverModalProps) {
  const modeCfg = GAME_MODE_CONFIG[gameMode];
  const anyNewBest = gameMode === 'rush' && (isNewBestDays || isNewBestPassengers);

  return (
    <div
      className="modal-backdrop gameover-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gameover-title"
    >
      <div id="gameover-modal" className="gameover-card">
        <div className="gameover-header">
          <div className="dispatch-kicker-row">
            <span className="dispatch-kicker">
              RUN SUMMARY · {modeCfg.label.toUpperCase()} MODE
            </span>
            {anyNewBest ? (
              <span className="gameover-best-pill" data-testid="new-best-badge">
                NEW BEST
              </span>
            ) : (
              <span className="dispatch-pill controllable">
                {gameOver.kind === 'gridlock'
                  ? 'GRIDLOCK'
                  : gameOver.kind === 'insolvency'
                  ? 'INSOLVENCY'
                  : 'BOARD VOTE'}
              </span>
            )}
          </div>

          <h2 id="gameover-title" className="gameover-title">
            {gameOver.title}
          </h2>
          <p className="gameover-detail">{gameOver.detail}</p>
        </div>

        <div className="gameover-body">
          <div className="gameover-airline-row mono">
            <span>{airlineName.toUpperCase()}</span>
            <span>{modeCfg.label}</span>
          </div>

          <div className="stat-grid gameover-stats">
            <div className="stat-box">
              <div className="stat-label-row">
                <span className="stat-label">Days Operated</span>
                {gameMode === 'rush' && isNewBestDays ? (
                  <span className="badge sage">New best</span>
                ) : null}
              </div>
              <div className="stat-value">
                {gameOver.daysOperated.toLocaleString()}
              </div>
              <div className="stat-sub">
                {gameOver.daysOperated === 1 ? 'day' : 'days'} in service
              </div>
            </div>

            <div className="stat-box">
              <div className="stat-label-row">
                <span className="stat-label">Passengers Carried</span>
                {gameMode === 'rush' && isNewBestPassengers ? (
                  <span className="badge sage">New best</span>
                ) : null}
              </div>
              <div className="stat-value">
                {gameOver.totalPassengers.toLocaleString()}
              </div>
              <div className="stat-sub">total pax flown</div>
            </div>

            <div className="stat-box">
              <div className="stat-label">Peak Fleet Size</div>
              <div className="stat-value">{gameOver.peakFleetSize}</div>
              <div className="stat-sub">
                {gameOver.peakFleetSize === 1 ? 'aircraft' : 'aircraft'}
              </div>
            </div>

            <div className="stat-box">
              <div className="stat-label">Final Standing</div>
              <div className="stat-value">
                {Math.round(gameOver.finalReputation)}% rep
              </div>
              <div
                className={`stat-sub mono ${
                  gameOver.finalCash < 0 ? 'neg-text' : ''
                }`}
              >
                Cash {formatMoneyCompact(gameOver.finalCash, true)}
              </div>
            </div>
          </div>

          {gameMode === 'rush' && rushBest ? (
            <div className="rush-best-pill mono">
              <span>RUSH RECORD:</span>
              <strong>
                {rushBest.bestDays} {rushBest.bestDays === 1 ? 'day' : 'days'} ·{' '}
                {rushBest.bestPassengers.toLocaleString()} pax
              </strong>
            </div>
          ) : null}

          <div className="gameover-actions">
            <button
              id="gameover-play-again"
              type="button"
              className="btn-primary gameover-btn"
              onClick={onPlayAgain}
            >
              <span>Play again ({modeCfg.label})</span>
            </button>
            <button
              id="gameover-switch-mode"
              type="button"
              className="btn-outline gameover-btn"
              onClick={onSwitchMode}
            >
              Switch mode
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
