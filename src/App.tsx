import { useCallback, useEffect, useRef, useState } from 'react';
import { FleetDrawer } from './components/FleetDrawer';
import { HubSelectorModal } from './components/HubSelectorModal';
import { InspectorPanel } from './components/InspectorPanel';
import { MapCanvas } from './components/MapCanvas';
import { OpsDispatchModal } from './components/OpsDispatchModal';
import { OpsManualModal } from './components/OpsManualModal';
import { SplitFlapBar } from './components/SplitFlapBar';
import { TutorialRibbon } from './components/TutorialRibbon';
import {
  acquireAircraftAction,
  assignAircraftToRouteAction,
  buyGateSlotsAction,
  closeRouteAction,
  createPreStartState,
  disposeAircraftAction,
  openRouteAction,
  resolveOpsEventAction,
  setRouteServiceTierAction,
  startGameWithHub,
  stepOneDay,
  unassignAircraftAction,
  upgradeHubAction,
} from './sim/simulation';
import type {
  GameState,
  OpsResolutionChoice,
  Selection,
  ServiceTier,
  SimSpeed,
  TutorialProgress,
} from './types/game';

const BASE_SECONDS_PER_DAY = 1.65;

const INITIAL_TUTORIAL: TutorialProgress = {
  dismissed: false,
  step1OpenedRoute: false,
  step2ConfiguredServiceAndPlane: false,
  step3CheckedBacklogOrSlots: false,
  step4HandledEvent: false,
};

export default function App() {
  const [state, setState] = useState<GameState>(() => createPreStartState());
  const [selection, setSelection] = useState<Selection>(null);
  const [fleetDrawerOpen, setFleetDrawerOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [focusedAircraftId, setFocusedAircraftId] = useState<string | null>(null);
  const [hoveredHubCode, setHoveredHubCode] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dismissedNoticeId, setDismissedNoticeId] = useState<number>(0);
  const [tutorial, setTutorial] = useState<TutorialProgress>(INITIAL_TUTORIAL);

  const lastSpeedRef = useRef<SimSpeed>(1);
  const dayAccumRef = useRef(0);

  // Smooth continuous simulation clock (auto-pauses during live Operations Dispatch alerts)
  useEffect(() => {
    if (!state.started || state.speed === 0 || state.activeEvent !== null) return;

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
            if (next.activeEvent) break;
            next = stepOneDay(next);
          }
          return next;
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [state.started, state.speed, state.activeEvent]);

  const handleSetSpeed = useCallback((speed: SimSpeed) => {
    if (speed > 0) lastSpeedRef.current = speed;
    setState((prev) => (prev.activeEvent ? prev : { ...prev, speed }));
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
      if (state.activeEvent) return;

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
  }, [state.started, state.activeEvent, manualOpen, handleSetSpeed]);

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

  const handleSelectHub = (hubCode: string) => {
    dayAccumRef.current = 0;
    const next = startGameWithHub(hubCode);
    setState(next);
    setHoveredHubCode(null);
    setSelection(null);
    setTutorial(INITIAL_TUTORIAL);
  };

  const handleSelect = useCallback((sel: Selection) => {
    setSelection(sel);
    if (sel?.type === 'airport') {
      setTutorial((prev) =>
        prev.step1OpenedRoute && !prev.step3CheckedBacklogOrSlots
          ? { ...prev, step3CheckedBacklogOrSlots: true }
          : prev
      );
    }
  }, []);

  const handleCreateRoute = useCallback(
    (fromCode: string, toCode: string) => {
      setState((prev) => {
        const res = openRouteAction(
          prev,
          fromCode,
          toCode,
          focusedAircraftId ?? undefined
        );
        if (res.routeId) {
          setSelection({ type: 'route', id: res.routeId });
          setTutorial((t) =>
            t.step1OpenedRoute ? t : { ...t, step1OpenedRoute: true }
          );
        }
        return res.state;
      });
    },
    [focusedAircraftId]
  );

  const handleSetServiceTier = useCallback((routeId: string, tier: ServiceTier) => {
    setState((prev) => {
      const next = setRouteServiceTierAction(prev, routeId, tier);
      const route = next.routes.find((r) => r.id === routeId);
      if (route && route.aircraftIds.length > 0) {
        setTutorial((t) =>
          t.step2ConfiguredServiceAndPlane
            ? t
            : { ...t, step1OpenedRoute: true, step2ConfiguredServiceAndPlane: true }
        );
      }
      return next;
    });
  }, []);

  const handleAssignAircraft = useCallback(
    (aircraftId: string, routeId: string) => {
      setState((prev) => {
        const res = assignAircraftToRouteAction(prev, aircraftId, routeId);
        if (!res.error) {
          setTutorial((t) =>
            t.step2ConfiguredServiceAndPlane
              ? t
              : { ...t, step1OpenedRoute: true, step2ConfiguredServiceAndPlane: true }
          );
        }
        return res.state;
      });
    },
    []
  );

  const handleUnassignAircraft = useCallback((aircraftId: string) => {
    setState((prev) => unassignAircraftAction(prev, aircraftId));
  }, []);

  const handleCloseRoute = useCallback((routeId: string) => {
    setState((prev) => closeRouteAction(prev, routeId));
    setSelection((cur) => (cur?.type === 'route' && cur.id === routeId ? null : cur));
  }, []);

  const handleAcquireAircraft = useCallback(
    (specCode: string, mode: 'buy' | 'lease') => {
      setState((prev) => {
        const res = acquireAircraftAction(prev, specCode, mode);
        if (res.aircraftId) {
          setFocusedAircraftId(res.aircraftId);
        }
        return res.state;
      });
    },
    []
  );

  const handleDisposeAircraft = useCallback((aircraftId: string) => {
    setState((prev) => disposeAircraftAction(prev, aircraftId));
    setFocusedAircraftId((cur) => (cur === aircraftId ? null : cur));
  }, []);

  const handleBuyGateSlots = useCallback((airportCode: string) => {
    setState((prev) => buyGateSlotsAction(prev, airportCode));
    setTutorial((t) =>
      t.step3CheckedBacklogOrSlots ? t : { ...t, step3CheckedBacklogOrSlots: true }
    );
  }, []);

  const handleUpgradeHub = useCallback((airportCode: string) => {
    setState((prev) => upgradeHubAction(prev, airportCode));
    setTutorial((t) =>
      t.step3CheckedBacklogOrSlots ? t : { ...t, step3CheckedBacklogOrSlots: true }
    );
  }, []);

  const handleResolveOpsEvent = useCallback((choice: OpsResolutionChoice) => {
    setState((prev) => resolveOpsEventAction(prev, choice));
    setTutorial((t) =>
      t.step4HandledEvent ? t : { ...t, step4HandledEvent: true }
    );
  }, []);

  const aogCount = state.fleet.filter((f) => f.aogDaysRemaining > 0).length;
  const idleCount = state.fleet.filter(
    (f) => f.assignedRouteId === null && f.aogDaysRemaining === 0
  ).length;

  return (
    <div className="app-shell">
      <SplitFlapBar
        state={state}
        fleetDrawerOpen={fleetDrawerOpen}
        manualOpen={manualOpen}
        onToggleFleetDrawer={() => setFleetDrawerOpen((v) => !v)}
        onToggleManual={() => setManualOpen((v) => !v)}
        onSetSpeed={handleSetSpeed}
      />

      {state.started && !state.activeEvent ? (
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
        zoom={zoom}
        pan={pan}
        onPanChange={setPan}
        onZoomChange={setZoom}
        onSelect={handleSelect}
        onCreateRoute={handleCreateRoute}
      />

      {!state.started ? (
        <HubSelectorModal
          onSelectHub={handleSelectHub}
          onHoverHub={setHoveredHubCode}
        />
      ) : null}

      {state.started &&
      !state.activeEvent &&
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
          onUnassignAircraft={handleUnassignAircraft}
          onCloseRoute={handleCloseRoute}
          onBuyGateSlots={handleBuyGateSlots}
          onUpgradeHub={handleUpgradeHub}
          onOpenMarket={() => setFleetDrawerOpen(true)}
        />
      ) : null}

      {manualOpen ? <OpsManualModal onClose={() => setManualOpen(false)} /> : null}

      {state.started && state.activeEvent ? (
        <OpsDispatchModal
          event={state.activeEvent}
          onResolve={handleResolveOpsEvent}
        />
      ) : null}

      {state.started ? (
        <>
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
