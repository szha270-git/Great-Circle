import { useEffect, useRef, useState } from 'react';
import {
  ACHIEVEMENTS,
  AIRCRAFT_BLUEPRINTS,
  CITY_STAMPS,
  INK_FINISH_ORDER,
  STAMP_INK_FINISHES,
} from '../sim/logbook';
import type {
  GachaPullResult,
  LogbookState,
  StampInkFinish,
} from '../sim/logbook';
import { playDispenserTurn } from '../sim/sound';
import type { GameState } from '../types/game';
import { BlueprintSvg, CityStampSvg } from './CollectibleArtwork';

export type LogbookTab = 'achievements' | 'dispenser' | 'collection';

interface LogbookModalProps {
  state: GameState;
  logbook: LogbookState;
  initialTab?: LogbookTab;
  reduceMotion?: boolean;
  onOpenPoster?: () => void;
  onClose: () => void;
  onPullCapsule: () => GachaPullResult | null;
  onSetStampInk: (stampId: string, finish: StampInkFinish) => void;
  onTogglePinStamp: (stampId: string) => void;
  onToggleBlueprintLivery: (blueprintId: string) => void;
}

export function LogbookModal({
  state,
  logbook,
  initialTab = 'achievements',
  reduceMotion = false,
  onOpenPoster,
  onClose,
  onPullCapsule,
  onSetStampInk,
  onTogglePinStamp,
  onToggleBlueprintLivery,
}: LogbookModalProps) {
  const [tab, setTab] = useState<LogbookTab>(initialTab);
  const [turning, setTurning] = useState(false);
  const [lastPull, setLastPull] = useState<GachaPullResult | null>(null);
  const [justPinnedId, setJustPinnedId] = useState<string | null>(null);
  const [selectedStampId, setSelectedStampId] = useState<string | null>(() => {
    if (logbook.pinnedStampId) return logbook.pinnedStampId;
    const owned = Object.keys(logbook.unlockedStamps);
    return owned[0] ?? null;
  });
  const timerRef = useRef<number | null>(null);
  const pinTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      if (pinTimerRef.current !== null) {
        window.clearTimeout(pinTimerRef.current);
      }
    };
  }, []);

  const handlePinStamp = (stampId: string) => {
    const willPin = logbook.pinnedStampId !== stampId;
    onTogglePinStamp(stampId);
    if (willPin && !reduceMotion) {
      setJustPinnedId(stampId);
      if (pinTimerRef.current !== null) {
        window.clearTimeout(pinTimerRef.current);
      }
      pinTimerRef.current = window.setTimeout(() => {
        setJustPinnedId(null);
      }, 360);
    }
  };

  const unlockedAchCount = Object.keys(logbook.unlockedAchievements).length;
  const unlockedStampCount = Object.keys(logbook.unlockedStamps).length;
  const unlockedBpCount = logbook.unlockedBlueprints.length;
  const totalCollected = unlockedStampCount + unlockedBpCount;
  const totalCatalog = CITY_STAMPS.length + AIRCRAFT_BLUEPRINTS.length;

  const handleTurnCrank = () => {
    if (turning || logbook.tokens < 1) return;
    setTurning(true);
    playDispenserTurn();
    timerRef.current = window.setTimeout(() => {
      const result = onPullCapsule();
      setLastPull(result);
      if (result && result.item.kind === 'stamp') {
        setSelectedStampId(result.item.spec.id);
      }
      setTurning(false);
      timerRef.current = null;
    }, reduceMotion ? 90 : 480);
  };

  const activeStampId =
    selectedStampId && selectedStampId in logbook.unlockedStamps
      ? selectedStampId
      : Object.keys(logbook.unlockedStamps)[0] ?? null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="logbook-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div id="logbook-modal" className="logbook-sheet">
        <div className="manual-header logbook-header">
          <div>
            <div className="start-header-kicker">
              GREAT CIRCLE · FLIGHT LOGBOOK &amp; COLLECTIBLES
            </div>
            <h2 id="logbook-modal-title">Flight Logbook</h2>
          </div>
          <div className="logbook-header-right">
            {state.started && onOpenPoster ? (
              <button
                id="open-poster-from-logbook"
                type="button"
                className="logbook-poster-btn mono"
                onClick={onOpenPoster}
                aria-label="Open shareable Airline Dispatch Poster"
              >
                Share poster
              </button>
            ) : null}
            <div className="token-balance-pill mono" data-testid="logbook-token-count">
              <span className="token-coin" aria-hidden="true">◎</span>
              <span>{logbook.tokens}</span>
              <small>{logbook.tokens === 1 ? 'TOKEN' : 'TOKENS'}</small>
            </div>
            <button
              id="close-logbook-btn"
              type="button"
              className="manual-close-btn"
              onClick={onClose}
              aria-label="Close flight logbook"
            >
              ×
            </button>
          </div>
        </div>

        <div className="logbook-tabs" role="tablist" aria-label="Logbook sections">
          <button
            id="logbook-tab-achievements"
            type="button"
            role="tab"
            aria-selected={tab === 'achievements'}
            className={`drawer-tab ${tab === 'achievements' ? 'active' : ''}`}
            onClick={() => setTab('achievements')}
          >
            Achievements ({unlockedAchCount}/{ACHIEVEMENTS.length})
          </button>
          <button
            id="logbook-tab-dispenser"
            type="button"
            role="tab"
            aria-selected={tab === 'dispenser'}
            className={`drawer-tab ${tab === 'dispenser' ? 'active' : ''}`}
            onClick={() => setTab('dispenser')}
          >
            Dispenser
            {logbook.tokens > 0 ? (
              <span className="tab-pip mono">{logbook.tokens}</span>
            ) : null}
          </button>
          <button
            id="logbook-tab-collection"
            type="button"
            role="tab"
            aria-selected={tab === 'collection'}
            className={`drawer-tab ${tab === 'collection' ? 'active' : ''}`}
            onClick={() => setTab('collection')}
          >
            Collection ({totalCollected}/{totalCatalog})
          </button>
        </div>

        <div className="logbook-body">
          {tab === 'achievements' ? (
            <div className="achievement-list">
              <div className="callout-box info" style={{ marginBottom: 4 }}>
                Earn <strong>Dispatch Tokens</strong> by completing milestones across any game mode.
                Spend tokens in the <strong>Dispenser</strong> for bespoke ANZ city stamps &amp; retro aircraft blueprints.
              </div>
              {ACHIEVEMENTS.map((ach) => {
                const isUnlocked = Boolean(logbook.unlockedAchievements[ach.id]);
                const progress = ach.evaluate(state);
                const pct = isUnlocked
                  ? 100
                  : Math.min(
                      100,
                      Math.round((progress.current / Math.max(1, progress.target)) * 100)
                    );
                const progressLabel = isUnlocked
                  ? 'Unlocked'
                  : progress.label ?? `${progress.current} / ${progress.target}`;

                return (
                  <div
                    key={ach.id}
                    data-achievement-id={ach.id}
                    className={`achievement-card ${isUnlocked ? 'unlocked' : ''}`}
                  >
                    <div className="achievement-head">
                      <div className="achievement-title-wrap">
                        <span
                          className={`ach-check ${isUnlocked ? 'done' : ''}`}
                          aria-hidden="true"
                        >
                          {isUnlocked ? '✓' : '○'}
                        </span>
                        <span className="achievement-title">{ach.title}</span>
                      </div>
                      <span
                        className={`badge ${isUnlocked ? 'sage' : 'brass'}`}
                      >
                        +{ach.rewardTokens} {ach.rewardTokens === 1 ? 'TOKEN' : 'TOKENS'}
                      </span>
                    </div>
                    <div className="row-sub">{ach.description}</div>
                    <div className="ach-progress-row">
                      <div className="meter-track" style={{ flex: 1 }}>
                        <div
                          className={`meter-fill ${isUnlocked ? 'sage' : ''}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="mono ach-progress-text">{progressLabel}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          {tab === 'dispenser' ? (
            <div className="dispenser-stage">
              <div className="dispenser-machine-card">
                <div className="dispenser-visual" aria-hidden="true">
                  <svg width="164" height="168" viewBox="0 0 164 168">
                    {/* Brass top finial flush on glass dome */}
                    <rect x="64" y="34" width="36" height="9" rx="4.5" fill="#B5893A" stroke="#1E2226" strokeWidth="1.6" />
                    {/* Archival glass dome */}
                    <path
                      d="M32 82 C32 34, 132 34, 132 82 Z"
                      fill="#FBF9F3"
                      stroke="#1E2226"
                      strokeWidth="2"
                    />
                    {/* Colourful paper/brass capsules inside */}
                    <g className={turning ? 'capsule-jostle' : ''}>
                      <circle cx="58" cy="68" r="11" fill="#2C6E7F" stroke="#1E2226" strokeWidth="1.5" />
                      <path d="M47 68 A11 11 0 0 1 69 68 Z" fill="#F4EFE3" stroke="#1E2226" strokeWidth="1.2" />
                      <circle cx="82" cy="64" r="12" fill="#C45335" stroke="#1E2226" strokeWidth="1.5" />
                      <path d="M70 64 A12 12 0 0 1 94 64 Z" fill="#F4EFE3" stroke="#1E2226" strokeWidth="1.2" />
                      <circle cx="106" cy="68" r="11" fill="#B5893A" stroke="#1E2226" strokeWidth="1.5" />
                      <path d="M95 68 A11 11 0 0 1 117 68 Z" fill="#F4EFE3" stroke="#1E2226" strokeWidth="1.2" />
                      <circle cx="71" cy="50" r="10" fill="#1F4970" stroke="#1E2226" strokeWidth="1.5" />
                      <circle cx="96" cy="51" r="10" fill="#367A58" stroke="#1E2226" strokeWidth="1.5" />
                    </g>
                    {/* Dome glass reflection */}
                    <path
                      d="M44 68 C46 48, 60 40, 74 38"
                      fill="none"
                      stroke="rgba(255,255,255,0.85)"
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                    {/* Brass collar */}
                    <rect x="24" y="80" width="116" height="12" rx="4" fill="#B5893A" stroke="#1E2226" strokeWidth="1.8" />
                    {/* Charcoal & paper cabinet body */}
                    <rect x="30" y="92" width="104" height="66" rx="7" fill="#1E2226" stroke="#1E2226" strokeWidth="1.8" />
                    {/* Brass crank plate & rotating handle */}
                    <circle cx="82" cy="118" r="16" fill="#2A2F35" stroke="#D7AE57" strokeWidth="1.8" />
                    <g
                      className={`crank-handle ${turning ? 'spinning' : ''}`}
                      style={{ transformOrigin: '82px 118px' }}
                    >
                      <rect x="69" y="114" width="26" height="8" rx="4" fill="#D7AE57" stroke="#1E2226" strokeWidth="1.4" />
                      <circle cx="82" cy="118" r="4" fill="#1E2226" />
                    </g>
                    {/* Capsule chute */}
                    <rect x="62" y="140" width="40" height="13" rx="3" fill="#111315" stroke="#586068" strokeWidth="1.2" />
                  </svg>
                </div>

                <div className="dispenser-info">
                  <div className="card-kicker">ARCHIVAL CAPSULE MACHINE</div>
                  <h3 className="dispenser-title">ANZ Collectibles Dispenser</h3>
                  <p className="row-sub" style={{ margin: '4px 0 10px' }}>
                    Turn the brass dial to dispense a bespoke ANZ city passport stamp or
                    collector aircraft blueprint. Duplicate pulls yield Brass Shards (2 shards = +1 Token)
                    and gild stamps in Gold Foil.
                  </p>
                  <div className="dispenser-meta mono">
                    <span>Collected: {totalCollected}/{totalCatalog}</span>
                    <span>·</span>
                    <span>Shards: {logbook.duplicateShards}/2</span>
                  </div>
                  <button
                    id="gacha-pull-btn"
                    type="button"
                    className="btn-primary dispenser-pull-btn"
                    disabled={turning || logbook.tokens < 1}
                    onClick={handleTurnCrank}
                  >
                    <span>
                      {turning
                        ? 'Dispensing capsule…'
                        : logbook.tokens > 0
                        ? 'Turn Brass Crank · 1 Token'
                        : 'No Dispatch Tokens — Complete Achievements'}
                    </span>
                    <span className="mono">{logbook.tokens} ◎</span>
                  </button>
                </div>
              </div>

              {lastPull ? (
                <div
                  className="pull-reveal-card"
                  data-testid="gacha-reveal-card"
                  role="status"
                  aria-live="polite"
                >
                  <div className="pull-reveal-top">
                    <span className="badge teal">
                      {lastPull.item.kind === 'stamp'
                        ? 'CITY STAMP'
                        : 'COLLECTOR BLUEPRINT'}
                    </span>
                    {lastPull.isDuplicate ? (
                      <span className="badge amber">
                        DUPLICATE ·{' '}
                        {lastPull.refundedToken
                          ? '+1 TOKEN REFUNDED'
                          : '+1 BRASS SHARD'}
                        {lastPull.upgradedGoldFoil ? ' · GOLD FOIL UNLOCKED' : ''}
                      </span>
                    ) : (
                      <span className="badge sage">NEW UNLOCK</span>
                    )}
                  </div>

                  <div className="pull-reveal-body">
                    <div className="pull-reveal-art">
                      {lastPull.item.kind === 'stamp' ? (
                        <CityStampSvg
                          stampId={lastPull.item.spec.id}
                          finish={
                            logbook.unlockedStamps[lastPull.item.spec.id] ?? 'charcoal'
                          }
                          size={88}
                        />
                      ) : (
                        <BlueprintSvg blueprintId={lastPull.item.spec.id} />
                      )}
                    </div>
                    <div className="pull-reveal-copy">
                      <div className="pull-reveal-name">
                        {lastPull.item.kind === 'stamp'
                          ? `${lastPull.item.spec.city} (${lastPull.item.spec.code})`
                          : lastPull.item.spec.name}
                      </div>
                      <div className="row-sub">
                        {lastPull.item.kind === 'stamp'
                          ? lastPull.item.spec.caption
                          : lastPull.item.spec.description}
                      </div>
                      <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                        {lastPull.item.kind === 'stamp' ? (
                          <button
                            type="button"
                            className="btn-outline"
                            aria-pressed={logbook.pinnedStampId === lastPull.item.spec.id}
                            onClick={() => handlePinStamp(lastPull.item.spec.id)}
                          >
                            {logbook.pinnedStampId === lastPull.item.spec.id
                              ? 'Pinned to Header ✓'
                              : 'Pin Stamp to Header'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn-outline"
                            aria-pressed={logbook.activeBlueprintId === lastPull.item.spec.id}
                            onClick={() =>
                              onToggleBlueprintLivery(lastPull.item.spec.id)
                            }
                          >
                            {logbook.activeBlueprintId === lastPull.item.spec.id
                              ? 'Active Fleet Livery ✓'
                              : 'Equip in Fleet Drawer'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-outline"
                          onClick={() => setTab('collection')}
                        >
                          View Collection →
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {tab === 'collection' ? (
            <div className="collection-shelves">
              {/* Shelf 1: City Stamps */}
              <section className="collection-section">
                <div className="collection-section-head">
                  <span className="section-label" style={{ marginBottom: 0 }}>
                    City Passport Stamps ({unlockedStampCount}/{CITY_STAMPS.length})
                  </span>
                  {logbook.pinnedStampId ? (
                    <span className="badge teal">
                      Pinned:{' '}
                      {CITY_STAMPS.find((s) => s.id === logbook.pinnedStampId)?.code}
                    </span>
                  ) : null}
                </div>

                <div className="stamp-grid">
                  {CITY_STAMPS.map((stamp) => {
                    const isOwned = stamp.id in logbook.unlockedStamps;
                    const finish = logbook.unlockedStamps[stamp.id] ?? 'charcoal';
                    const isSelected = activeStampId === stamp.id;
                    const isPinned = logbook.pinnedStampId === stamp.id;
                    const isJustPinned = justPinnedId === stamp.id;
                    return (
                      <button
                        key={stamp.id}
                        type="button"
                        data-stamp-id={stamp.id}
                        aria-label={`${stamp.city} (${stamp.code}) passport stamp${
                          isPinned ? ', pinned' : isOwned ? '' : ', locked'
                        }`}
                        aria-pressed={isSelected}
                        className={`stamp-tile ${isOwned ? 'owned' : 'locked'} ${
                          isSelected ? 'selected' : ''
                        } ${isJustPinned ? 'stamp-just-pinned' : ''}`}
                        disabled={!isOwned}
                        onClick={() => setSelectedStampId(stamp.id)}
                      >
                        {isPinned ? (
                          <span className="stamp-pin-tag mono">PIN</span>
                        ) : null}
                        <CityStampSvg
                          stampId={stamp.id}
                          finish={finish}
                          size={66}
                          locked={!isOwned}
                        />
                        <span className="stamp-tile-city">{stamp.city}</span>
                        <span className="stamp-tile-motif">
                          {isOwned ? stamp.motif : 'Locked'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {activeStampId && activeStampId in logbook.unlockedStamps ? (
                  <div className="stamp-customizer" data-testid="stamp-customizer">
                    {(() => {
                      const stSpec = CITY_STAMPS.find((s) => s.id === activeStampId)!;
                      const curFinish = logbook.unlockedStamps[activeStampId];
                      const isPinned = logbook.pinnedStampId === activeStampId;
                      return (
                        <>
                          <div className="stamp-customizer-top">
                            <div>
                              <div className="row-title">
                                <span>{stSpec.city}</span>
                                <span className="badge neutral">{stSpec.code}</span>
                              </div>
                              <div className="row-sub">{stSpec.caption}</div>
                            </div>
                            <button
                              id="pin-stamp-btn"
                              type="button"
                              aria-pressed={isPinned}
                              className={`btn-outline ${isPinned ? 'active-pin' : ''}`}
                              onClick={() => handlePinStamp(activeStampId)}
                            >
                              {isPinned ? 'Pinned ✓' : 'Pin Favourite'}
                            </button>
                          </div>

                          <div className="ink-picker-row">
                            <span className="section-label" style={{ marginBottom: 0 }}>
                              Ink Finish
                            </span>
                            <div className="ink-swatch-group" role="group" aria-label="Stamp ink finish">
                              {INK_FINISH_ORDER.map((inkId) => {
                                const ink = STAMP_INK_FINISHES[inkId];
                                return (
                                  <button
                                    key={inkId}
                                    id={`ink-${inkId}`}
                                    type="button"
                                    className={`ink-btn ${curFinish === inkId ? 'active' : ''}`}
                                    onClick={() => onSetStampInk(activeStampId, inkId)}
                                  >
                                    <span
                                      className="ink-dot"
                                      style={{ background: ink.color }}
                                      aria-hidden="true"
                                    />
                                    <span>{ink.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                ) : (
                  <div className="row-sub">
                    Pull capsules in the Dispenser to unlock city stamps, customise their ink finish, and pin a favourite to your airline banner.
                  </div>
                )}
              </section>

              {/* Shelf 2: Collector Aircraft Blueprints */}
              <section className="collection-section">
                <div className="collection-section-head">
                  <span className="section-label" style={{ marginBottom: 0 }}>
                    Collector Aircraft Blueprints ({unlockedBpCount}/{AIRCRAFT_BLUEPRINTS.length})
                  </span>
                </div>

                <div className="blueprint-grid">
                  {AIRCRAFT_BLUEPRINTS.map((bp) => {
                    const isOwned = logbook.unlockedBlueprints.includes(bp.id);
                    const isEquipped = logbook.activeBlueprintId === bp.id;
                    return (
                      <div
                        key={bp.id}
                        data-blueprint-id={bp.id}
                        className={`blueprint-card ${isOwned ? 'owned' : 'locked'} ${
                          isEquipped ? 'equipped' : ''
                        }`}
                      >
                        <div className="blueprint-card-head">
                          <div>
                            <div className="card-kicker">{bp.era}</div>
                            <div className="row-title">{bp.name}</div>
                          </div>
                          {isOwned ? (
                            <button
                              type="button"
                              className={`btn-outline ${isEquipped ? 'active-pin' : ''}`}
                              onClick={() => onToggleBlueprintLivery(bp.id)}
                            >
                              {isEquipped ? 'Active Livery ✓' : 'Toggle Livery'}
                            </button>
                          ) : (
                            <span className="badge neutral">LOCKED</span>
                          )}
                        </div>
                        <div className="blueprint-art-frame">
                          <BlueprintSvg blueprintId={bp.id} locked={!isOwned} />
                        </div>
                        <div className="row-sub">
                          {isOwned
                            ? bp.description
                            : 'Dispense archival capsules to unlock this collector technical blueprint.'}
                        </div>
                        <div className="blueprint-specs mono">{bp.specsLabel}</div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
