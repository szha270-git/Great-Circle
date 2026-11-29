import { useCallback, useEffect, useRef, useState } from 'react';
import { FleetDrawer } from './components/FleetDrawer';
import { GameOverModal } from './components/GameOverModal';
import { HubSelectorModal } from './components/HubSelectorModal';
import { InspectorPanel } from './components/InspectorPanel';
import { MapCanvas } from './components/MapCanvas';
import { OpsDispatchModal } from './components/OpsDispatchModal';
import { OpsManualModal } from './components/OpsManualModal';
import { SplitFlapBar } from './components/SplitFlapBar';
import { TutorialRibbon } from './components/TutorialRibbon';
import { loadRushBestRecord, saveRushBestRecord } from './sim/catalog';
import {
  acquireAircraftAction,
  assignAircraftToRouteAction,
  buyGateSlotsAction,
  buyUsedAircraftAction,
  closeRouteAction,
  createPreStartState,
  disposeAircraftAction,
  openRouteAction,
  resolveOpsEventAction,
  setAircraftRouteFrequencyAction,
  setMaintenancePolicyAction,
  setRouteServiceTierAction,
  startGameWithHub,
  stepOneDay,
  unassignAircraftAction,
  upgradeHubAction,
} from './sim/simulation';
import {
  playCabinChime,
  playFlapClack,
  playOverflowWarningChime,
  playRadarPing,
  setAudioMuted,
  unlockAudio,
} from './sim/sound';
import type {
  GameMode,
  GameState,
  MaintenancePolicy,
  OpsResolutionChoice,
  RushBestRecord,
  Selection,
  ServiceTier,
  SimSpeed,
  TutorialProgress,
} from './types/game';

const BASE_SECONDS_PER_DAY = 1.65;

function createInitialTutorial(): TutorialProgress {
  return {
    dismissed: false,
    step1OpenedRoute: false,
    step2ConfiguredServiceAndPlane: false,
    step3CheckedBacklogOrSlots: false,
    step4HandledEvent: false,
  };
}

export default function App() {
  const [state, setState] = useState<GameState>(() => createPreStartState());
  const [selection, setSelection] = useState<Selection>(null);
  const [fleetDrawerOpen, setFleetDrawerOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [showRivals, setShowRivals] = useState(true);
  const [muted, setMuted] = useState(false);
  const [focusedAircraftId, setFocusedAircraftId] = useState<string | null>(null);
  const [hoveredHubCode, setHoveredHubCode] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dismissedNoticeId, setDismissedNoticeId] = useState<number>(0);
  const [tutorial, setTutorial] = useState<TutorialProgress>(() =>
    createInitialTutorial()
  );
  const [rushBaseline, setRushBaseline] = useState<RushBestRecord | null>(() =>
    loadRushBestRecord()
  );

  const stateRef = useRef<GameState>(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const lastSpeedRef = useRef<SimSpeed>(1);
  const dayAccumRef = useRef(0);
  const prevMonthRef = useRef(state.month);
  const prevEventIdRef = useRef<number | null>(null);
  const recordedGameOverRef = useRef(false);

  // Unlock Web Audio cleanly on first pointer/touch gesture (iOS Safari requirement)
  useEffect(() => {
    const onFirstGesture = () => {
      unlockAudio();
      window.removeEventListener('pointerdown', onFirstGesture);
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    return () => window.removeEventListener('pointerdown', onFirstGesture);
  }, []);

  // Sound cues on month rollover and major Operations Dispatch alerts
  useEffect(() => {
    if (!state.started) return;
    if (state.month !== prevMonthRef.current) {
      prevMonthRef.current = state.month;
      playFlapClack();
    }
  }, [state.started, state.month]);

  useEffect(() => {
    const id = state.activeEvent?.id ?? null;
    if (id !== null && id !== prevEventIdRef.current) {
      prevEventIdRef.current = id;
      playRadarPing();
    } else if (id === null) {
      prevEventIdRef.current = null;
    }
  }, [state.activeEvent]);

  // Rush mode: subtle throttled warning chime when any airport enters critical overflow (>75%)
  useEffect(() => {
    if (!state.started || state.gameMode !== 'rush' || state.gameOver !== null) {
      return;
    }
    const hasCritical = Object.values(state.airports).some(
      (ap) => ap.overflowTimer > 75
    );
    if (hasCritical) {
      playOverflowWarningChime();
    }
  }, [state.started, state.gameMode, state.gameOver, state.airports]);

  // Persist Rush personal best score to localStorage once when a Rush run ends
  useEffect(() => {
    if (!state.gameOver) {
      recordedGameOverRef.current = false;
      return;
    }
    if (recordedGameOverRef.current) return;
    recordedGameOverRef.current = true;
    playRadarPing();
    if (state.gameMode === 'rush') {
      saveRushBestRecord(
        state.gameOver.daysOperated,
        state.gameOver.totalPassengers
      );
    }
  }, [state.gameOver, state.gameMode]);

  // Smooth continuous simulation clock (auto-pauses during live Operations Dispatch alerts or Game Over)
  useEffect(() => {
    if (
      !state.started ||
      state.speed === 0 ||
      state.activeEvent !== null ||
      state.gameOver !== null
    ) {
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (ts: number) => {
      const dt = Math.min(0.1, (ts - lastTs) / 1000);
      lastTs = ts;

      dayAccumRef.current += (dt * state.speed) / BASE_SECONDS_PER_DAY;
      if (dayAccumRef.current >= 1) {
        const steps = Math.min(4, Math.floor(dayAccumRef.current));
        dayAccumRef.current -= steps;
        setState((prev) => {
          let next = prev;
          for (let i = 0; i < steps; i++) {
            if (next.activeEvent || next.gameOver) break;
            next = stepOneDay(next);
          }
          return next;
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [state.started, state.speed, state.activeEvent, state.gameOver]);

  const handleSetSpeed = useCallback((speed: SimSpeed) => {
    if (speed > 0) lastSpeedRef.current = speed;
    setState((prev) =>
      prev.activeEvent || prev.gameOver ? prev : { ...prev, speed }
    );
  }, []);

  const handleToggleMute = useCallback(() => {
    unlockAudio();
    setMuted((prev) => {
      const next = !prev;
      setAudioMuted(next);
      return next;
    });
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!state.started) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setManualOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        if (manualOpen) {
          setManualOpen(false);
          return;
        }
        setSelection(null);
        setFleetDrawerOpen(false);
        setFocusedAircraftId(null);
        return;
      }
      if (state.activeEvent || state.gameOver) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setState((prev) => {
          if (prev.speed === 0) {
            return { ...prev, speed: lastSpeedRef.current || 1 };
          }
          lastSpeedRef.current = prev.speed;
          return { ...prev, speed: 0 };
        });
      } else if (e.key === '1') {
        handleSetSpeed(1);
      } else if (e.key === '2') {
        handleSetSpeed(2);
      } else if (e.key === '3') {
        handleSetSpeed(4);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.started, state.activeEvent, state.gameOver, manualOpen, handleSetSpeed]);

  // Auto-hide toast notice after 6.5s
  const latestNotice = state.notices[state.notices.length - 1];
  useEffect(() => {
    if (!latestNotice) return;
    const t = window.setTimeout(() => {
      setDismissedNoticeId(latestNotice.id);
    }, 6500);
    return () => window.clearTimeout(t);
  }, [latestNotice]);

  // Auto-dismiss tutorial banner shortly after all 4 steps are completed
  const allTutorialDone =
    tutorial.step1OpenedRoute &&
    tutorial.step2ConfiguredServiceAndPlane &&
    tutorial.step3CheckedBacklogOrSlots &&
    tutorial.step4HandledEvent;

  useEffect(() => {
    if (!allTutorialDone || tutorial.dismissed) return;
    const t = window.setTimeout(() => {
      setTutorial((prev) => ({ ...prev, dismissed: true }));
    }, 6000);
    return () => window.clearTimeout(t);
  }, [allTutorialDone, tutorial.dismissed]);

  const handleSelectHub = (
    hubCode: string,
    airlineName: string,
    gameMode: GameMode
  ) => {
    unlockAudio();
    dayAccumRef.current = 0;
    recordedGameOverRef.current = false;
    const next = startGameWithHub(hubCode, airlineName, gameMode);
    stateRef.current = next;
    prevMonthRef.current = next.month;
    setState(next);
    setHoveredHubCode(null);
    setSelection(null);
    setFleetDrawerOpen(false);
    setFocusedAircraftId(null);
    setDismissedNoticeId(0);
    setTutorial(createInitialTutorial());
    setRushBaseline(loadRushBestRecord());
    playCabinChime();
  };

  const handlePlayAgain = useCallback(() => {
    const cur = stateRef.current;
    dayAccumRef.current = 0;
    recordedGameOverRef.current = false;
    const next = startGameWithHub(
      cur.startingHubCode,
      cur.airlineName,
      cur.gameMode
    );
    stateRef.current = next;
    prevMonthRef.current = next.month;
    setState(next);
    setSelection(null);
    setFleetDrawerOpen(false);
    setFocusedAircraftId(null);
    setDismissedNoticeId(0);
    setTutorial(createInitialTutorial());
    setRushBaseline(loadRushBestRecord());
    playCabinChime();
  }, []);

  const handleSwitchMode = useCallback(() => {
    const cur = stateRef.current;
    dayAccumRef.current = 0;
    recordedGameOverRef.current = false;
    const next = {
      ...createPreStartState(cur.gameMode),
      airlineName: cur.airlineName,
    };
    stateRef.current = next;
    prevMonthRef.current = next.month;
    setState(next);
    setSelection(null);
    setFleetDrawerOpen(false);
    setFocusedAircraftId(null);
    setDismissedNoticeId(0);
    setTutorial(createInitialTutorial());
    setRushBaseline(loadRushBestRecord());
  }, []);

  const handleSelect = useCallback((sel: Selection) => {
    setSelection(sel);
    if (!stateRef.current.started) return;
    if (sel?.type === 'airport') {
      setTutorial((prev) => {
        if (
          prev.step1OpenedRoute &&
          prev.step2ConfiguredServiceAndPlane &&
          !prev.step3CheckedBacklogOrSlots
        ) {
          playCabinChime();
          return { ...prev, step3CheckedBacklogOrSlots: true };
        }
        return prev;
      });
    }
  }, []);

  const handleCreateRoute = useCallback(
    (fromCode: string, toCode: string) => {
      if (!stateRef.current.started) return;
      const res = openRouteAction(
        stateRef.current,
        fromCode,
        toCode,
        focusedAircraftId ?? undefined
      );
      stateRef.current = res.state;
      setState(res.state);
      if (res.routeId) {
        setSelection({ type: 'route', id: res.routeId });
      }
      if (res.created) {
        playCabinChime();
        setTutorial((t) =>
          t.step1OpenedRoute ? t : { ...t, step1OpenedRoute: true }
        );
      }
    },
    [focusedAircraftId]
  );

  const handleSetServiceTier = useCallback((routeId: string, tier: ServiceTier) => {
    if (!stateRef.current.started) return;
    const prevRoute = stateRef.current.routes.find((r) => r.id === routeId);
    const next = setRouteServiceTierAction(stateRef.current, routeId, tier);
    stateRef.current = next;
    setState(next);
    if (prevRoute && prevRoute.serviceTier !== tier) {
      setTutorial((t) => {
        if (t.step1OpenedRoute && !t.step2ConfiguredServiceAndPlane) {
          playCabinChime();
          return { ...t, step2ConfiguredServiceAndPlane: true };
        }
        return t;
      });
    }
  }, []);

  const handleAssignAircraft = useCallback(
    (aircraftId: string, routeId: string) => {
      if (!stateRef.current.started) return;
      const res = assignAircraftToRouteAction(stateRef.current, aircraftId, routeId, 1);
      stateRef.current = res.state;
      setState(res.state);
      if (!res.error) {
        setTutorial((t) => {
          if (t.step1OpenedRoute && !t.step2ConfiguredServiceAndPlane) {
            playCabinChime();
            return { ...t, step2ConfiguredServiceAndPlane: true };
          }
          return t;
        });
      }
    },
    []
  );

  const handleSetAircraftFrequency = useCallback(
    (aircraftId: string, routeId: string, dailyRoundTrips: number) => {
      if (!stateRef.current.started) return;
      const res = setAircraftRouteFrequencyAction(
        stateRef.current,
        aircraftId,
        routeId,
        dailyRoundTrips
      );
      stateRef.current = res.state;
      setState(res.state);
      if (!res.error) {
        setTutorial((t) => {
          if (t.step1OpenedRoute && !t.step2ConfiguredServiceAndPlane) {
            playCabinChime();
            return { ...t, step2ConfiguredServiceAndPlane: true };
          }
          return t;
        });
      }
    },
    []
  );

  const handleUnassignAircraft = useCallback(
    (aircraftId: string, routeId?: string) => {
      setState((prev) => {
        const next = unassignAircraftAction(prev, aircraftId, routeId);
        stateRef.current = next;
        return next;
      });
    },
    []
  );

  const handleCloseRoute = useCallback((routeId: string) => {
    setState((prev) => {
      const next = closeRouteAction(prev, routeId);
      stateRef.current = next;
      return next;
    });
    setSelection((cur) => (cur?.type === 'route' && cur.id === routeId ? null : cur));
  }, []);

  const handleAcquireAircraft = useCallback(
    (specCode: string, mode: 'buy' | 'lease') => {
      const res = acquireAircraftAction(stateRef.current, specCode, mode);
      stateRef.current = res.state;
      setState(res.state);
      if (res.aircraftId) {
        setFocusedAircraftId(res.aircraftId);
      }
    },
    []
  );

  const handleBuyUsedAircraft = useCallback((listingId: string) => {
    const res = buyUsedAircraftAction(stateRef.current, listingId);
    stateRef.current = res.state;
    setState(res.state);
    if (res.aircraftId) {
      setFocusedAircraftId(res.aircraftId);
    }
  }, []);

  const handleSetMaintenancePolicy = useCallback((policy: MaintenancePolicy) => {
    setState((prev) => {
      const next = setMaintenancePolicyAction(prev, policy);
      stateRef.current = next;
      return next;
    });
  }, []);

  const handleDisposeAircraft = useCallback((aircraftId: string) => {
    setState((prev) => {
      const next = disposeAircraftAction(prev, aircraftId);
      stateRef.current = next;
      return next;
    });
    setFocusedAircraftId((cur) => (cur === aircraftId ? null : cur));
  }, []);

  const handleBuyGateSlots = useCallback((airportCode: string) => {
    if (!stateRef.current.started) return;
    const next = buyGateSlotsAction(stateRef.current, airportCode);
    stateRef.current = next;
    setState(next);
    setTutorial((t) =>
      t.step1OpenedRoute &&
      t.step2ConfiguredServiceAndPlane &&
      !t.step3CheckedBacklogOrSlots
        ? { ...t, step3CheckedBacklogOrSlots: true }
        : t
    );
  }, []);

  const handleUpgradeHub = useCallback((airportCode: string) => {
    if (!stateRef.current.started) return;
    const next = upgradeHubAction(stateRef.current, airportCode);
    stateRef.current = next;
    setState(next);
    setTutorial((t) =>
      t.step1OpenedRoute &&
      t.step2ConfiguredServiceAndPlane &&
      !t.step3CheckedBacklogOrSlots
        ? { ...t, step3CheckedBacklogOrSlots: true }
        : t
    );
  }, []);

  const handleResolveOpsEvent = useCallback((choice: OpsResolutionChoice) => {
    if (!stateRef.current.started || !stateRef.current.activeEvent) return;
    const next = resolveOpsEventAction(stateRef.current, choice);
    stateRef.current = next;
    setState(next);
    setTutorial((t) => {
      if (!t.step4HandledEvent) {
        playCabinChime();
        return { ...t, step4HandledEvent: true };
      }
      return t;
    });
  }, []);

  const aogCount = state.fleet.filter((f) => f.aogDaysRemaining > 0).length;
  const idleCount = state.fleet.filter(
    (f) => f.assignments.length === 0 && f.aogDaysRemaining === 0
  ).length;

  return (
    <div className="app-shell">
      <SplitFlapBar
        state={state}
        fleetDrawerOpen={fleetDrawerOpen}
        manualOpen={manualOpen}
        muted={muted}
        onToggleFleetDrawer={() => setFleetDrawerOpen((v) => !v)}
        onToggleManual={() => setManualOpen((v) => !v)}
        onToggleMute={handleToggleMute}
        onSetSpeed={handleSetSpeed}
      />

      {state.started && !state.activeEvent && !state.gameOver ? (
        <TutorialRibbon
          progress={tutorial}
          onDismiss={() => setTutorial((prev) => ({ ...prev, dismissed: true }))}
        />
      ) : null}

      <MapCanvas
        state={state}
        selection={selection}
        hoveredHubCode={hoveredHubCode}
        focusedAircraftId={focusedAircraftId}
        showRivals={showRivals}
        zoom={zoom}
        pan={pan}
        onPanChange={setPan}
        onZoomChange={setZoom}
        onSelect={handleSelect}
        onCreateRoute={handleCreateRoute}
      />

      {!state.started ? (
        <HubSelectorModal
          initialMode={state.gameMode}
          initialAirlineName={state.airlineName}
          onSelectHub={handleSelectHub}
          onHoverHub={setHoveredHubCode}
        />
      ) : null}

      {state.started &&
      !state.activeEvent &&
      !state.gameOver &&
      latestNotice &&
      latestNotice.id > dismissedNoticeId ? (
        <div
          className={`notice-banner ${latestNotice.tone} ${
            !tutorial.dismissed ? 'below-tutorial' : ''
          }`}
          role="status"
          aria-live="polite"
        >
          <span>{latestNotice.message}</span>
          <button
            type="button"
            className="close-btn"
            style={{ width: 22, height: 22, fontSize: 14 }}
            onClick={() => setDismissedNoticeId(latestNotice.id)}
            aria-label="Dismiss notice"
          >
            ×
          </button>
        </div>
      ) : null}

      {state.started && fleetDrawerOpen ? (
        <FleetDrawer
          state={state}
          focusedAircraftId={focusedAircraftId}
          onClose={() => {
            setFleetDrawerOpen(false);
            setFocusedAircraftId(null);
          }}
          onFocusAircraft={setFocusedAircraftId}
          onSelectRoute={(routeId) => setSelection({ type: 'route', id: routeId })}
          onAssignAircraft={handleAssignAircraft}
          onUnassignAircraft={handleUnassignAircraft}
          onAcquireAircraft={handleAcquireAircraft}
          onBuyUsedAircraft={handleBuyUsedAircraft}
          onSetMaintenancePolicy={handleSetMaintenancePolicy}
          onDisposeAircraft={handleDisposeAircraft}
        />
      ) : null}

      {state.started && selection ? (
        <InspectorPanel
          state={state}
          selection={selection}
          onClose={() => setSelection(null)}
          onSelectRoute={(routeId) => setSelection({ type: 'route', id: routeId })}
          onSelectAirport={(code) => handleSelect({ type: 'airport', code })}
          onSetServiceTier={handleSetServiceTier}
          onAssignAircraft={handleAssignAircraft}
          onSetAircraftFrequency={handleSetAircraftFrequency}
          onUnassignAircraft={handleUnassignAircraft}
          onCloseRoute={handleCloseRoute}
          onBuyGateSlots={handleBuyGateSlots}
          onUpgradeHub={handleUpgradeHub}
          onOpenMarket={() => setFleetDrawerOpen(true)}
        />
      ) : null}

      {manualOpen ? (
        <OpsManualModal
          fuelPriceTier={state.fuelPriceTier}
          onClose={() => setManualOpen(false)}
        />
      ) : null}

      {state.started && state.activeEvent && !state.gameOver ? (
        <OpsDispatchModal
          event={state.activeEvent}
          onResolve={handleResolveOpsEvent}
        />
      ) : null}

      {state.started && state.gameOver ? (
        <GameOverModal
          gameMode={state.gameMode}
          airlineName={state.airlineName}
          gameOver={state.gameOver}
          rushBest={
            state.gameMode === 'rush'
              ? {
                  bestDays: Math.max(
                    rushBaseline?.bestDays ?? 0,
                    state.gameOver.daysOperated
                  ),
                  bestPassengers: Math.max(
                    rushBaseline?.bestPassengers ?? 0,
                    state.gameOver.totalPassengers
                  ),
                }
              : null
          }
          isNewBestDays={
            state.gameMode === 'rush' &&
            state.gameOver.daysOperated > (rushBaseline?.bestDays ?? 0)
          }
          isNewBestPassengers={
            state.gameMode === 'rush' &&
            state.gameOver.totalPassengers > (rushBaseline?.bestPassengers ?? 0)
          }
          onPlayAgain={handlePlayAgain}
          onSwitchMode={handleSwitchMode}
        />
      ) : null}

      {state.started ? (
        <>
          <div className="map-controls-stack">
            <div className="map-controls">
              <button
                id="toggle-fleet-btn"
                type="button"
                className={`control-pill ${fleetDrawerOpen ? 'active' : ''}`}
                onClick={() => setFleetDrawerOpen((v) => !v)}
              >
                <span>Fleet &amp; Hangar</span>
                <span className="mono">({state.fleet.length})</span>
                {aogCount > 0 ? (
                  <span className="idle-pip aog">{aogCount} AOG</span>
                ) : idleCount > 0 ? (
                  <span className="idle-pip">{idleCount} IDLE</span>
                ) : null}
              </button>

              <button
                id="toggle-rivals-btn"
                type="button"
                aria-pressed={showRivals}
                className={`control-pill rivals-toggle ${showRivals ? 'active' : 'off'}`}
                onClick={() => setShowRivals((v) => !v)}
                title="Toggle rival airline corridors"
              >
                <span
                  className={`rivals-toggle-dot ${showRivals ? 'on' : 'off'}`}
                  aria-hidden="true"
                />
                <span>Rivals: {showRivals ? 'ON' : 'OFF'}</span>
              </button>

              <div className="zoom-group" role="group" aria-label="Map zoom controls">
                <button
                  id="zoom-out-btn"
                  type="button"
                  className="zoom-btn"
                  onClick={() => setZoom((z) => Math.max(0.85, Number((z - 0.2).toFixed(2))))}
                  title="Zoom out"
                >
                  −
                </button>
                <button
                  id="zoom-reset-btn"
                  type="button"
                  className="zoom-btn"
                  style={{ width: 42, fontSize: 10 }}
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  title="Reset ANZ framing"
                >
                  ANZ
                </button>
                <button
                  id="zoom-in-btn"
                  type="button"
                  className="zoom-btn"
                  onClick={() => setZoom((z) => Math.min(2.6, Number((z + 0.2).toFixed(2))))}
                  title="Zoom in"
                >
                  +
                </button>
              </div>
            </div>

            {showRivals ? (
              <div
                id="rivals-legend-chip"
                className="rivals-legend-chip"
                role="status"
                aria-label="Active rival airlines"
              >
                {state.rivals.map((rival) => (
                  <span key={rival.id} className="rival-legend-item">
                    <span
                      className="rival-line-swatch"
                      style={{ borderColor: rival.color }}
                      aria-hidden="true"
                    />
                    <span className="rival-legend-name">{rival.name}</span>
                    <span className="rival-legend-count mono">
                      ({rival.routes.length} {rival.routes.length === 1 ? 'route' : 'routes'})
                    </span>
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          <div className="map-hint-bar" aria-hidden="true">
            <span>
              <strong>Drag</strong> city → city to open route
            </span>
            <span>
              <span className="hint-dot" style={{ background: '#2C6E7F' }} />
              Active Arc
            </span>
            <span>
              <span className="hint-dot" style={{ background: '#D48A29' }} />
              Amber Backlog
            </span>
            <span>
              <span className="hint-dot" style={{ background: '#B83227' }} />
              Overcrowded / AOG
            </span>
          </div>
        </>
      ) : null}
    </div>
  );
}
