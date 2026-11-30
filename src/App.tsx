import { useCallback, useEffect, useRef, useState } from 'react';
import { DispatchPosterModal } from './components/DispatchPosterModal';
import { EventModal } from './components/EventModal';
import { FleetDrawer } from './components/FleetDrawer';
import type { FleetDrawerTab } from './components/FleetDrawer';
import { GameOverModal } from './components/GameOverModal';
import { HubSelectorModal } from './components/HubSelectorModal';
import { InspectorPanel } from './components/InspectorPanel';
import { LogbookModal } from './components/LogbookModal';
import type { LogbookTab } from './components/LogbookModal';
import { MapCanvas } from './components/MapCanvas';
import { OpsDispatchModal } from './components/OpsDispatchModal';
import { OpsManualModal } from './components/OpsManualModal';
import { SplitFlapBar } from './components/SplitFlapBar';
import { TutorialRibbon } from './components/TutorialRibbon';
import { loadRushBestRecord, saveRushBestRecord } from './sim/catalog';
import {
  evaluateLogbookAchievements,
  loadLogbook,
  pullGachaCapsule,
  saveLogbook,
} from './sim/logbook';
import type {
  GachaPullResult,
  LogbookState,
  StampInkFinish,
} from './sim/logbook';
import {
  clearActiveRun,
  loadAccessibilitySettings,
  loadActiveRun,
  saveAccessibilitySettings,
  saveActiveRun,
} from './sim/persistence';
import type {
  AccessibilitySettings,
  LoadedActiveRun,
} from './sim/persistence';
import {
  initNativeBridge,
  triggerAchievementHaptic,
  triggerCriticalOverflowHaptic,
  triggerDispenserPullHaptic,
  triggerRouteOpenedHaptic,
  triggerStampPinHaptic,
} from './sim/native';
import {
  acquireAircraftAction,
  assignAircraftToRouteAction,
  buyGateSlotsAction,
  buyUsedAircraftAction,
  cancelCodeshareAction,
  closeRouteAction,
  createPreStartState,
  createTagServiceAction,
  disposeAircraftAction,
  openRouteAction,
  removeTagServiceAction,
  resolveGlobalEventAction,
  resolveOpsEventAction,
  setAircraftRouteFrequencyAction,
  setMaintenancePolicyAction,
  setNorthernAirspacePolicyAction,
  setRouteServiceTierAction,
  signCodeshareAction,
  startGameWithHub,
  stepOneDay,
  unassignAircraftAction,
  unlockApacGatewaysAction,
  upgradeHubAction,
} from './sim/simulation';
import {
  playAchievementChime,
  playCabinChime,
  playFlapClack,
  playOverflowWarningChime,
  playRadarPing,
  playStampThud,
  setAudioMuted,
  unlockAudio,
} from './sim/sound';
import type {
  GameMode,
  GameState,
  MaintenancePolicy,
  MapViewMode,
  NorthernAirspacePolicy,
  OpsResolutionChoice,
  RushBestRecord,
  Selection,
  ServiceTier,
  SimSpeed,
  TutorialProgress,
} from './types/game';

const BASE_SECONDS_PER_DAY = 1.65;

interface AchievementToast {
  id: number;
  title: string;
  rewardTokens: number;
  extraCount: number;
}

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
  const [fleetDrawerTab, setFleetDrawerTab] = useState<FleetDrawerTab>('fleet');
  const [logbookOpen, setLogbookOpen] = useState(false);
  const [logbookTab, setLogbookTab] = useState<LogbookTab>('achievements');
  const [manualOpen, setManualOpen] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const [showRivals, setShowRivals] = useState(true);
  const [rivalsLegendExpanded, setRivalsLegendExpanded] = useState(() =>
    typeof window !== 'undefined'
      ? window.innerWidth > 680 && window.innerHeight > 500
      : true
  );
  const [accessibility, setAccessibility] = useState<AccessibilitySettings>(() =>
    loadAccessibilitySettings()
  );
  const [viewMode, setViewMode] = useState<MapViewMode>('anz');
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
  const [logbook, setLogbook] = useState<LogbookState>(() => loadLogbook());
  const [savedRun, setSavedRun] = useState<LoadedActiveRun | null>(() =>
    loadActiveRun()
  );
  const [achievementToast, setAchievementToast] = useState<AchievementToast | null>(
    null
  );

  const stateRef = useRef<GameState>(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const logbookRef = useRef<LogbookState>(logbook);
  useEffect(() => {
    logbookRef.current = logbook;
  }, [logbook]);

  const lastSpeedRef = useRef<SimSpeed>(1);
  const dayAccumRef = useRef(0);
  const prevMonthRef = useRef(state.month);
  const prevEventIdRef = useRef<number | null>(null);
  const prevGlobalEventIdRef = useRef<number | null>(null);
  const recordedGameOverRef = useRef(false);
  const achToastSeqRef = useRef(0);
  const lastAutoSaveTsRef = useRef(0);

  const persistRunNow = useCallback((nextState: GameState) => {
    if (!nextState.started) return;
    if (nextState.gameOver) {
      clearActiveRun();
      setSavedRun(null);
      return;
    }
    const summary = saveActiveRun(nextState);
    if (summary) {
      lastAutoSaveTsRef.current = performance.now();
    }
  }, []);

  const syncAchievementsForState = useCallback((nextState: GameState) => {
    if (!nextState.started) return;
    const { nextLogbook, newlyUnlocked } = evaluateLogbookAchievements(
      logbookRef.current,
      nextState
    );
    if (newlyUnlocked.length > 0) {
      logbookRef.current = nextLogbook;
      saveLogbook(nextLogbook);
      setLogbook(nextLogbook);
      playAchievementChime();
      triggerAchievementHaptic();
      const totalTokens = newlyUnlocked.reduce(
        (sum, item) => sum + item.rewardTokens,
        0
      );
      achToastSeqRef.current += 1;
      setAchievementToast({
        id: achToastSeqRef.current,
        title: newlyUnlocked[0].title,
        rewardTokens: totalTokens,
        extraCount: newlyUnlocked.length - 1,
      });
    }
  }, []);

  // Configure native iOS StatusBar once on mount (safe no-op on web)
  useEffect(() => {
    void initNativeBridge();
  }, []);

  // Lock viewport scroll and resync canvas cleanly across iOS WKWebView orientation changes
  useEffect(() => {
    let settleTimer: number | null = null;
    let rafId = 0;

    const syncViewport = () => {
      window.scrollTo(0, 0);
      if (document.documentElement.scrollTop !== 0) {
        document.documentElement.scrollTop = 0;
      }
      if (document.body.scrollTop !== 0) {
        document.body.scrollTop = 0;
      }
      // Collapse rivals legend strip automatically in short phone-landscape to maximize map height
      if (window.innerHeight <= 500 && window.innerWidth > window.innerHeight) {
        setRivalsLegendExpanded(false);
      }
      window.dispatchEvent(new Event('greatcircle:viewport-sync'));
    };

    const handleOrientationOrViewport = () => {
      syncViewport();
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(syncViewport);
      if (settleTimer !== null) {
        window.clearTimeout(settleTimer);
      }
      settleTimer = window.setTimeout(syncViewport, 140);
    };

    window.addEventListener('orientationchange', handleOrientationOrViewport);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', handleOrientationOrViewport);
    vv?.addEventListener('scroll', syncViewport);

    return () => {
      cancelAnimationFrame(rafId);
      if (settleTimer !== null) {
        window.clearTimeout(settleTimer);
      }
      window.removeEventListener('orientationchange', handleOrientationOrViewport);
      vv?.removeEventListener('resize', handleOrientationOrViewport);
      vv?.removeEventListener('scroll', syncViewport);
    };
  }, []);

  // Flush active run on background / pagehide so iOS Safari & WKWebView never lose progress
  useEffect(() => {
    const flushSave = () => {
      const cur = stateRef.current;
      if (cur.started && !cur.gameOver) {
        saveActiveRun(cur);
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushSave();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flushSave);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', flushSave);
    };
  }, []);

  // Auto-hide achievement toast after 5.5s
  useEffect(() => {
    if (!achievementToast) return;
    const t = window.setTimeout(() => {
      setAchievementToast((cur) =>
        cur?.id === achievementToast.id ? null : cur
      );
    }, 5500);
    return () => window.clearTimeout(t);
  }, [achievementToast]);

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

  useEffect(() => {
    const id = state.activeGlobalEvent?.id ?? null;
    if (id !== null && id !== prevGlobalEventIdRef.current) {
      prevGlobalEventIdRef.current = id;
      playRadarPing();
    } else if (id === null) {
      prevGlobalEventIdRef.current = null;
    }
  }, [state.activeGlobalEvent]);

  // Rush mode: subtle throttled warning chime + haptic when any airport enters critical overflow (>75%)
  useEffect(() => {
    if (!state.started || state.gameMode !== 'rush' || state.gameOver !== null) {
      return;
    }
    const hasCritical = Object.values(state.airports).some(
      (ap) => ap.overflowTimer > 75
    );
    if (hasCritical) {
      playOverflowWarningChime();
      triggerCriticalOverflowHaptic();
    }
  }, [state.started, state.gameMode, state.gameOver, state.airports]);

  // Persist Rush personal best score and clear finished active run once Game Over triggers
  useEffect(() => {
    if (!state.gameOver) {
      recordedGameOverRef.current = false;
      return;
    }
    if (recordedGameOverRef.current) return;
    recordedGameOverRef.current = true;
    clearActiveRun();
    playRadarPing();
    if (state.gameMode === 'rush') {
      saveRushBestRecord(
        state.gameOver.daysOperated,
        state.gameOver.totalPassengers
      );
    }
  }, [state.gameOver, state.gameMode]);

  // Smooth continuous simulation clock (auto-pauses during live Operations Dispatch / NOTAM alerts or Game Over)
  useEffect(() => {
    if (
      !state.started ||
      state.speed === 0 ||
      state.activeEvent !== null ||
      state.activeGlobalEvent !== null ||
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
        let next = stateRef.current;
        for (let i = 0; i < steps; i++) {
          if (next.activeEvent || next.activeGlobalEvent || next.gameOver) break;
          next = stepOneDay(next);
        }
        stateRef.current = next;
        setState(next);
        syncAchievementsForState(next);
        // Throttled daily auto-save (~1.2s minimum interval so 4x speed never stutters)
        if (next.gameOver) {
          clearActiveRun();
          setSavedRun(null);
        } else if (ts - lastAutoSaveTsRef.current >= 1200) {
          saveActiveRun(next);
          lastAutoSaveTsRef.current = ts;
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    state.started,
    state.speed,
    state.activeEvent,
    state.activeGlobalEvent,
    state.gameOver,
    syncAchievementsForState,
  ]);

  const handleSetSpeed = useCallback((speed: SimSpeed) => {
    if (speed > 0) lastSpeedRef.current = speed;
    setState((prev) =>
      prev.activeEvent || prev.activeGlobalEvent || prev.gameOver
        ? prev
        : { ...prev, speed }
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

  const handleOpenLogbook = useCallback((tab?: LogbookTab) => {
    unlockAudio();
    if (tab) setLogbookTab(tab);
    setLogbookOpen(true);
    if (logbookRef.current.hasUnread) {
      const updated = { ...logbookRef.current, hasUnread: false };
      logbookRef.current = updated;
      saveLogbook(updated);
      setLogbook(updated);
    }
  }, []);

  const handleToggleLogbook = useCallback(() => {
    setLogbookOpen((wasOpen) => {
      const nextOpen = !wasOpen;
      if (nextOpen && logbookRef.current.hasUnread) {
        const updated = { ...logbookRef.current, hasUnread: false };
        logbookRef.current = updated;
        saveLogbook(updated);
        setLogbook(updated);
      }
      return nextOpen;
    });
  }, []);

  const handlePullCapsule = useCallback((): GachaPullResult | null => {
    const { nextLogbook, result } = pullGachaCapsule(logbookRef.current);
    if (!result) return null;
    triggerDispenserPullHaptic();
    logbookRef.current = nextLogbook;
    saveLogbook(nextLogbook);
    setLogbook(nextLogbook);
    return result;
  }, []);

  const handleSetStampInk = useCallback(
    (stampId: string, finish: StampInkFinish) => {
      const cur = logbookRef.current;
      if (!(stampId in cur.unlockedStamps)) return;
      const updated: LogbookState = {
        ...cur,
        unlockedStamps: {
          ...cur.unlockedStamps,
          [stampId]: finish,
        },
      };
      logbookRef.current = updated;
      saveLogbook(updated);
      setLogbook(updated);
    },
    []
  );

  const handleUpdateAccessibility = useCallback(
    (patch: Partial<AccessibilitySettings>) => {
      setAccessibility((prev) => {
        const next = { ...prev, ...patch };
        saveAccessibilitySettings(next);
        return next;
      });
    },
    []
  );

  const handleTogglePinStamp = useCallback((stampId: string) => {
    const cur = logbookRef.current;
    if (!(stampId in cur.unlockedStamps)) return;
    const isPinning = cur.pinnedStampId !== stampId;
    const updated: LogbookState = {
      ...cur,
      pinnedStampId: isPinning ? stampId : null,
    };
    logbookRef.current = updated;
    saveLogbook(updated);
    setLogbook(updated);
    if (isPinning) {
      unlockAudio();
      triggerStampPinHaptic();
      playStampThud();
    }
  }, []);

  const handleToggleBlueprintLivery = useCallback((blueprintId: string) => {
    const cur = logbookRef.current;
    if (!cur.unlockedBlueprints.includes(blueprintId)) return;
    const updated: LogbookState = {
      ...cur,
      activeBlueprintId:
        cur.activeBlueprintId === blueprintId ? null : blueprintId,
    };
    logbookRef.current = updated;
    saveLogbook(updated);
    setLogbook(updated);
  }, []);

  const handleOpenPoster = useCallback(() => {
    if (!stateRef.current.started) return;
    unlockAudio();
    setManualOpen(false);
    setLogbookOpen(false);
    setPosterOpen(true);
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
        if (posterOpen) {
          setPosterOpen(false);
          return;
        }
        if (logbookOpen) {
          setLogbookOpen(false);
          return;
        }
        if (manualOpen) {
          setManualOpen(false);
          return;
        }
        setSelection(null);
        setFleetDrawerOpen(false);
        setFocusedAircraftId(null);
        return;
      }
      if (state.activeEvent || state.activeGlobalEvent || state.gameOver) return;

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
  }, [
    state.started,
    state.activeEvent,
    state.activeGlobalEvent,
    state.gameOver,
    posterOpen,
    logbookOpen,
    manualOpen,
    handleSetSpeed,
  ]);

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
    persistRunNow(next);
    setHoveredHubCode(null);
    setSelection(null);
    setFleetDrawerOpen(false);
    setPosterOpen(false);
    setFocusedAircraftId(null);
    setDismissedNoticeId(0);
    setViewMode('anz');
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setTutorial(createInitialTutorial());
    setRushBaseline(loadRushBestRecord());
    playCabinChime();
  };

  const handleResumeRun = useCallback(() => {
    unlockAudio();
    const loaded = loadActiveRun() ?? savedRun;
    if (!loaded) {
      setSavedRun(null);
      return;
    }
    const resumed = loaded.state;
    dayAccumRef.current = 0;
    recordedGameOverRef.current = false;
    stateRef.current = resumed;
    prevMonthRef.current = resumed.month;
    lastSpeedRef.current = resumed.speed > 0 ? resumed.speed : 1;
    setState(resumed);
    setHoveredHubCode(null);
    setSelection(null);
    setFleetDrawerOpen(false);
    setPosterOpen(false);
    setFocusedAircraftId(null);
    setDismissedNoticeId(0);
    setViewMode('anz');
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setTutorial(
      resumed.routes.length > 0 || resumed.totalDays > 0
        ? {
            dismissed: true,
            step1OpenedRoute: resumed.routes.length > 0,
            step2ConfiguredServiceAndPlane: resumed.routes.length > 0,
            step3CheckedBacklogOrSlots: resumed.totalDays > 0,
            step4HandledEvent: resumed.eventsResolvedCount > 0,
          }
        : createInitialTutorial()
    );
    setRushBaseline(loadRushBestRecord());
    playCabinChime();
  }, [savedRun]);

  const handleReturnToMenu = useCallback(() => {
    const cur = stateRef.current;
    if (cur.started && !cur.gameOver) {
      saveActiveRun(cur);
      setSavedRun(loadActiveRun());
    }
    dayAccumRef.current = 0;
    recordedGameOverRef.current = false;
    const pre = {
      ...createPreStartState(cur.gameMode),
      airlineName: cur.airlineName,
    };
    stateRef.current = pre;
    prevMonthRef.current = pre.month;
    setState(pre);
    setManualOpen(false);
    setLogbookOpen(false);
    setPosterOpen(false);
    setSelection(null);
    setFleetDrawerOpen(false);
    setFocusedAircraftId(null);
    setDismissedNoticeId(0);
    setViewMode('anz');
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const handleSwitchViewMode = useCallback((mode: MapViewMode) => {
    setViewMode(mode);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const handleUnlockApac = useCallback(() => {
    unlockAudio();
    const next = unlockApacGatewaysAction(stateRef.current);
    const didUnlock = !stateRef.current.apacUnlocked && next.apacUnlocked;
    stateRef.current = next;
    setState(next);
    persistRunNow(next);
    if (didUnlock) {
      playAchievementChime();
      setViewMode('apac');
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  }, [persistRunNow]);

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
    persistRunNow(next);
    setSelection(null);
    setFleetDrawerOpen(false);
    setPosterOpen(false);
    setFocusedAircraftId(null);
    setDismissedNoticeId(0);
    setViewMode('anz');
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setTutorial(createInitialTutorial());
    setRushBaseline(loadRushBestRecord());
    playCabinChime();
  }, [persistRunNow]);

  const handleSwitchMode = useCallback(() => {
    const cur = stateRef.current;
    dayAccumRef.current = 0;
    recordedGameOverRef.current = false;
    setSavedRun(loadActiveRun());
    const next = {
      ...createPreStartState(cur.gameMode),
      airlineName: cur.airlineName,
    };
    stateRef.current = next;
    prevMonthRef.current = next.month;
    setState(next);
    setSelection(null);
    setFleetDrawerOpen(false);
    setPosterOpen(false);
    setFocusedAircraftId(null);
    setDismissedNoticeId(0);
    setViewMode('anz');
    setZoom(1);
    setPan({ x: 0, y: 0 });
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
      persistRunNow(res.state);
      syncAchievementsForState(res.state);
      if (res.routeId) {
        setSelection({ type: 'route', id: res.routeId });
      }
      if (res.created) {
        playCabinChime();
        triggerRouteOpenedHaptic();
        setTutorial((t) =>
          t.step1OpenedRoute ? t : { ...t, step1OpenedRoute: true }
        );
      }
    },
    [focusedAircraftId, persistRunNow, syncAchievementsForState]
  );

  const handleSetServiceTier = useCallback(
    (routeId: string, tier: ServiceTier) => {
      if (!stateRef.current.started) return;
      const prevRoute = stateRef.current.routes.find((r) => r.id === routeId);
      const next = setRouteServiceTierAction(stateRef.current, routeId, tier);
      stateRef.current = next;
      setState(next);
      persistRunNow(next);
      syncAchievementsForState(next);
      if (prevRoute && prevRoute.serviceTier !== tier) {
        setTutorial((t) => {
          if (t.step1OpenedRoute && !t.step2ConfiguredServiceAndPlane) {
            playCabinChime();
            return { ...t, step2ConfiguredServiceAndPlane: true };
          }
          return t;
        });
      }
    },
    [persistRunNow, syncAchievementsForState]
  );

  const handleAssignAircraft = useCallback(
    (aircraftId: string, routeId: string) => {
      if (!stateRef.current.started) return;
      const res = assignAircraftToRouteAction(stateRef.current, aircraftId, routeId, 1);
      stateRef.current = res.state;
      setState(res.state);
      persistRunNow(res.state);
      syncAchievementsForState(res.state);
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
    [persistRunNow, syncAchievementsForState]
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
      persistRunNow(res.state);
      syncAchievementsForState(res.state);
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
    [persistRunNow, syncAchievementsForState]
  );

  const handleUnassignAircraft = useCallback(
    (aircraftId: string, routeId?: string) => {
      if (!stateRef.current.started) return;
      const next = unassignAircraftAction(stateRef.current, aircraftId, routeId);
      stateRef.current = next;
      setState(next);
      persistRunNow(next);
    },
    [persistRunNow]
  );

  const handleCloseRoute = useCallback(
    (routeId: string) => {
      if (!stateRef.current.started) return;
      const next = closeRouteAction(stateRef.current, routeId);
      stateRef.current = next;
      setState(next);
      persistRunNow(next);
      setSelection((cur) => (cur?.type === 'route' && cur.id === routeId ? null : cur));
    },
    [persistRunNow]
  );

  const handleAcquireAircraft = useCallback(
    (specCode: string, mode: 'buy' | 'lease') => {
      const res = acquireAircraftAction(stateRef.current, specCode, mode);
      stateRef.current = res.state;
      setState(res.state);
      persistRunNow(res.state);
      syncAchievementsForState(res.state);
      if (res.aircraftId) {
        setFocusedAircraftId(res.aircraftId);
      }
    },
    [persistRunNow, syncAchievementsForState]
  );

  const handleBuyUsedAircraft = useCallback(
    (listingId: string) => {
      const res = buyUsedAircraftAction(stateRef.current, listingId);
      stateRef.current = res.state;
      setState(res.state);
      persistRunNow(res.state);
      syncAchievementsForState(res.state);
      if (res.aircraftId) {
        setFocusedAircraftId(res.aircraftId);
      }
    },
    [persistRunNow, syncAchievementsForState]
  );

  const handleSetMaintenancePolicy = useCallback(
    (policy: MaintenancePolicy) => {
      if (!stateRef.current.started) return;
      const next = setMaintenancePolicyAction(stateRef.current, policy);
      stateRef.current = next;
      setState(next);
      persistRunNow(next);
    },
    [persistRunNow]
  );

  const handleDisposeAircraft = useCallback(
    (aircraftId: string) => {
      if (!stateRef.current.started) return;
      const next = disposeAircraftAction(stateRef.current, aircraftId);
      stateRef.current = next;
      setState(next);
      persistRunNow(next);
      setFocusedAircraftId((cur) => (cur === aircraftId ? null : cur));
    },
    [persistRunNow]
  );

  const handleBuyGateSlots = useCallback(
    (airportCode: string) => {
      if (!stateRef.current.started) return;
      const next = buyGateSlotsAction(stateRef.current, airportCode);
      stateRef.current = next;
      setState(next);
      persistRunNow(next);
      setTutorial((t) =>
        t.step1OpenedRoute &&
        t.step2ConfiguredServiceAndPlane &&
        !t.step3CheckedBacklogOrSlots
          ? { ...t, step3CheckedBacklogOrSlots: true }
          : t
      );
    },
    [persistRunNow]
  );

  const handleUpgradeHub = useCallback(
    (airportCode: string) => {
      if (!stateRef.current.started) return;
      const next = upgradeHubAction(stateRef.current, airportCode);
      stateRef.current = next;
      setState(next);
      persistRunNow(next);
      syncAchievementsForState(next);
      setTutorial((t) =>
        t.step1OpenedRoute &&
        t.step2ConfiguredServiceAndPlane &&
        !t.step3CheckedBacklogOrSlots
          ? { ...t, step3CheckedBacklogOrSlots: true }
          : t
      );
    },
    [persistRunNow, syncAchievementsForState]
  );

  const handleCreateTagService = useCallback(
    (routeAId: string, routeBId: string, preferredAircraftId?: string) => {
      if (!stateRef.current.started) return;
      const res = createTagServiceAction(
        stateRef.current,
        routeAId,
        routeBId,
        preferredAircraftId
      );
      stateRef.current = res.state;
      setState(res.state);
      persistRunNow(res.state);
      if (res.tagServiceId) {
        playCabinChime();
        triggerRouteOpenedHaptic();
        syncAchievementsForState(res.state);
      }
    },
    [persistRunNow, syncAchievementsForState]
  );

  const handleRemoveTagService = useCallback(
    (tagServiceId: string) => {
      if (!stateRef.current.started) return;
      const next = removeTagServiceAction(stateRef.current, tagServiceId);
      stateRef.current = next;
      setState(next);
      persistRunNow(next);
    },
    [persistRunNow]
  );

  const handleSignCodeshare = useCallback(
    (partnerId: string) => {
      if (!stateRef.current.started) return;
      const res = signCodeshareAction(stateRef.current, partnerId);
      stateRef.current = res.state;
      setState(res.state);
      persistRunNow(res.state);
      if (!res.error) {
        playCabinChime();
        syncAchievementsForState(res.state);
      }
    },
    [persistRunNow, syncAchievementsForState]
  );

  const handleCancelCodeshare = useCallback(
    (partnerId: string) => {
      if (!stateRef.current.started) return;
      const next = cancelCodeshareAction(stateRef.current, partnerId);
      stateRef.current = next;
      setState(next);
      persistRunNow(next);
    },
    [persistRunNow]
  );

  const handleOpenFleetTab = useCallback((tab: FleetDrawerTab) => {
    setFleetDrawerTab(tab);
    setFleetDrawerOpen(true);
  }, []);

  const handleSetNorthernAirspacePolicy = useCallback(
    (policy: NorthernAirspacePolicy) => {
      if (!stateRef.current.started) return;
      const next = setNorthernAirspacePolicyAction(stateRef.current, policy);
      stateRef.current = next;
      setState(next);
      persistRunNow(next);
      syncAchievementsForState(next);
    },
    [persistRunNow, syncAchievementsForState]
  );

  const handleResolveGlobalEvent = useCallback(
    (choiceId: string) => {
      if (!stateRef.current.started || !stateRef.current.activeGlobalEvent) return;
      const next = resolveGlobalEventAction(stateRef.current, choiceId);
      stateRef.current = next;
      setState(next);
      persistRunNow(next);
      syncAchievementsForState(next);
      playCabinChime();
    },
    [persistRunNow, syncAchievementsForState]
  );

  const handleResolveOpsEvent = useCallback(
    (choice: OpsResolutionChoice) => {
      if (!stateRef.current.started || !stateRef.current.activeEvent) return;
      const next = resolveOpsEventAction(stateRef.current, choice);
      stateRef.current = next;
      setState(next);
      persistRunNow(next);
      syncAchievementsForState(next);
      setTutorial((t) => {
        if (!t.step4HandledEvent) {
          playCabinChime();
          return { ...t, step4HandledEvent: true };
        }
        return t;
      });
    },
    [persistRunNow, syncAchievementsForState]
  );

  const aogCount = state.fleet.filter((f) => f.aogDaysRemaining > 0).length;
  const idleCount = state.fleet.filter(
    (f) => f.assignments.length === 0 && f.aogDaysRemaining === 0
  ).length;

  return (
    <div
      className="app-shell"
      data-differentiate-color={
        accessibility.differentiateWithoutColour ? 'true' : undefined
      }
      data-reduce-motion={accessibility.reduceMotion ? 'true' : undefined}
    >
      <SplitFlapBar
        state={state}
        logbook={logbook}
        fleetDrawerOpen={fleetDrawerOpen}
        logbookOpen={logbookOpen}
        manualOpen={manualOpen}
        muted={muted}
        onToggleFleetDrawer={() => setFleetDrawerOpen((v) => !v)}
        onToggleLogbook={handleToggleLogbook}
        onToggleManual={() => setManualOpen((v) => !v)}
        onToggleMute={handleToggleMute}
        onSetSpeed={handleSetSpeed}
      />

      {state.started && !state.activeEvent && !state.activeGlobalEvent && !state.gameOver ? (
        <TutorialRibbon
          progress={tutorial}
          onDismiss={() => setTutorial((prev) => ({ ...prev, dismissed: true }))}
        />
      ) : null}

      {achievementToast ? (
        <div
          id="achievement-toast"
          className="achievement-toast"
          role="status"
          aria-live="polite"
        >
          <button
            type="button"
            className="achievement-toast-main"
            onClick={() => {
              setAchievementToast(null);
              handleOpenLogbook('dispenser');
            }}
          >
            <span className="achievement-toast-badge mono">
              +{achievementToast.rewardTokens} ◎
            </span>
            <span className="achievement-toast-copy">
              <strong className="mono">ACHIEVEMENT UNLOCKED</strong>
              <span>
                {achievementToast.title}
                {achievementToast.extraCount > 0
                  ? ` (+${achievementToast.extraCount} more)`
                  : ''}
              </span>
            </span>
          </button>
          <button
            type="button"
            className="close-btn"
            style={{ width: 22, height: 22, fontSize: 14 }}
            onClick={() => setAchievementToast(null)}
            aria-label="Dismiss achievement notification"
          >
            ×
          </button>
        </div>
      ) : null}

      <MapCanvas
        state={state}
        selection={selection}
        hoveredHubCode={hoveredHubCode}
        focusedAircraftId={focusedAircraftId}
        showRivals={showRivals}
        viewMode={viewMode}
        zoom={zoom}
        pan={pan}
        overlayActive={
          !state.started ||
          fleetDrawerOpen ||
          logbookOpen ||
          manualOpen ||
          posterOpen ||
          state.activeEvent !== null ||
          state.activeGlobalEvent !== null ||
          state.gameOver !== null
        }
        differentiateWithoutColour={accessibility.differentiateWithoutColour}
        reduceMotion={accessibility.reduceMotion}
        onPanChange={setPan}
        onZoomChange={setZoom}
        onSwitchViewMode={handleSwitchViewMode}
        onSelect={handleSelect}
        onCreateRoute={handleCreateRoute}
      />

      {!state.started ? (
        <HubSelectorModal
          key={savedRun ? `saved-${savedRun.summary.savedAt}` : 'fresh'}
          initialMode={state.gameMode}
          initialAirlineName={state.airlineName}
          logbook={logbook}
          savedRun={savedRun?.summary ?? null}
          onResumeRun={handleResumeRun}
          onSelectHub={handleSelectHub}
          onHoverHub={setHoveredHubCode}
        />
      ) : null}

      {state.started &&
      !state.activeEvent &&
      !state.activeGlobalEvent &&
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
          key={fleetDrawerTab}
          state={state}
          logbook={logbook}
          focusedAircraftId={focusedAircraftId}
          initialTab={fleetDrawerTab}
          onClose={() => {
            setFleetDrawerOpen(false);
            setFocusedAircraftId(null);
          }}
          onFocusAircraft={setFocusedAircraftId}
          onSelectRoute={(routeId) => {
            setSelection({ type: 'route', id: routeId });
            if (window.innerWidth <= 680) {
              setFleetDrawerOpen(false);
            }
          }}
          onAssignAircraft={handleAssignAircraft}
          onUnassignAircraft={handleUnassignAircraft}
          onAcquireAircraft={handleAcquireAircraft}
          onBuyUsedAircraft={handleBuyUsedAircraft}
          onSetMaintenancePolicy={handleSetMaintenancePolicy}
          onDisposeAircraft={handleDisposeAircraft}
          onSignCodeshare={handleSignCodeshare}
          onCancelCodeshare={handleCancelCodeshare}
          onSetNorthernAirspacePolicy={handleSetNorthernAirspacePolicy}
          onOpenLogbookCollection={() => handleOpenLogbook('collection')}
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
          onCreateTagService={handleCreateTagService}
          onRemoveTagService={handleRemoveTagService}
          onSignCodeshare={handleSignCodeshare}
          onSetNorthernAirspacePolicy={handleSetNorthernAirspacePolicy}
          onBuyGateSlots={handleBuyGateSlots}
          onUpgradeHub={handleUpgradeHub}
          onUnlockApac={handleUnlockApac}
          onOpenMarket={() => {
            if (window.innerWidth <= 680) setSelection(null);
            handleOpenFleetTab('market');
          }}
          onOpenPartners={() => {
            if (window.innerWidth <= 680) setSelection(null);
            handleOpenFleetTab('partners');
          }}
        />
      ) : null}

      {manualOpen ? (
        <OpsManualModal
          fuelPriceTier={state.fuelPriceTier}
          accessibility={accessibility}
          onUpdateAccessibility={handleUpdateAccessibility}
          canReturnToMenu={state.started && !state.gameOver}
          onReturnToMenu={handleReturnToMenu}
          onOpenPoster={state.started ? handleOpenPoster : undefined}
          onClose={() => setManualOpen(false)}
        />
      ) : null}

      {logbookOpen ? (
        <LogbookModal
          state={state}
          logbook={logbook}
          initialTab={logbookTab}
          reduceMotion={accessibility.reduceMotion}
          onClose={() => setLogbookOpen(false)}
          onOpenPoster={state.started ? handleOpenPoster : undefined}
          onPullCapsule={handlePullCapsule}
          onSetStampInk={handleSetStampInk}
          onTogglePinStamp={handleTogglePinStamp}
          onToggleBlueprintLivery={handleToggleBlueprintLivery}
        />
      ) : null}

      {state.started && posterOpen ? (
        <DispatchPosterModal
          state={state}
          logbook={logbook}
          activeViewMode={viewMode}
          differentiateWithoutColour={accessibility.differentiateWithoutColour}
          onClose={() => setPosterOpen(false)}
        />
      ) : null}

      {state.started && state.activeEvent && !state.gameOver ? (
        <OpsDispatchModal
          event={state.activeEvent}
          onResolve={handleResolveOpsEvent}
        />
      ) : null}

      {state.started &&
      state.activeGlobalEvent &&
      !state.activeEvent &&
      !state.gameOver ? (
        <EventModal
          event={state.activeGlobalEvent}
          onResolve={handleResolveGlobalEvent}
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
          <div
            className="instrument-dock-wrap"
            data-testid="bottom-instrument-dock"
          >
            {state.apacEligible && !state.apacUnlocked ? (
              <button
                id="unlock-apac-btn"
                type="button"
                className="apac-unlock-pill"
                onClick={handleUnlockApac}
                aria-label="Unlock Asia-Pacific international gateways"
              >
                <span className="apac-unlock-dot" aria-hidden="true" />
                <span>Milestone Ready · Unlock APAC Gateways (NAN, DPS, SIN, TPE, HKG, HND)</span>
              </button>
            ) : null}

            <div className="instrument-dock-row">
              <div className="instrument-dock-tray" role="toolbar" aria-label="Map instrument dock">
                {showRivals ? (
                  <div
                    id="rivals-legend-chip"
                    className={`dock-rivals-strip ${rivalsLegendExpanded ? 'expanded' : 'collapsed'}`}
                    role="status"
                    aria-label="Active rival airlines"
                  >
                    {rivalsLegendExpanded ? (
                      <>
                        <div className="dock-rivals-list">
                          {state.rivals.map((rival) => (
                            <span key={rival.id} className="rival-legend-item">
                              <span
                                className="rival-line-swatch"
                                style={{ borderColor: rival.color }}
                                aria-hidden="true"
                              />
                              <span className="rival-legend-name">{rival.name}</span>
                              <span className="rival-legend-count mono">
                                ({rival.routes.length})
                              </span>
                            </span>
                          ))}
                        </div>
                        <button
                          id="collapse-rivals-legend-btn"
                          type="button"
                          className="dock-strip-toggle mono"
                          onClick={() => setRivalsLegendExpanded(false)}
                          aria-label="Collapse rival airlines legend"
                          aria-expanded="true"
                          title="Collapse legend"
                        >
                          ▾
                        </button>
                      </>
                    ) : (
                      <button
                        id="expand-rivals-legend-btn"
                        type="button"
                        className="dock-rivals-summary-btn"
                        onClick={() => setRivalsLegendExpanded(true)}
                        aria-label={`Show ${state.rivals.length} active rival airlines`}
                        aria-expanded="false"
                      >
                        <span className="dock-rivals-swatches" aria-hidden="true">
                          {state.rivals.map((r) => (
                            <span
                              key={r.id}
                              className="dock-swatch-dot"
                              style={{ background: r.color }}
                            />
                          ))}
                        </span>
                        <span className="mono">{state.rivals.length} Rivals active</span>
                        <span className="dock-strip-chevron" aria-hidden="true">▴</span>
                      </button>
                    )}
                  </div>
                ) : null}

                <div className="instrument-dock-main">
                  <button
                    id="toggle-fleet-btn"
                    type="button"
                    aria-pressed={fleetDrawerOpen}
                    aria-label={`Fleet and Hangar, ${state.fleet.length} aircraft${
                      aogCount > 0
                        ? `, ${aogCount} grounded`
                        : idleCount > 0
                        ? `, ${idleCount} idle`
                        : ''
                    }`}
                    className={`dock-action-btn dock-fleet-btn ${
                      fleetDrawerOpen ? 'active' : ''
                    }`}
                    onClick={() => setFleetDrawerOpen((v) => !v)}
                  >
                    <span className="dock-label-desktop">Fleet &amp; Hangar</span>
                    <span className="dock-label-mobile">Fleet</span>
                    <span className="mono dock-count">({state.fleet.length})</span>
                    {aogCount > 0 ? (
                      <span className="idle-pip aog">{aogCount} AOG</span>
                    ) : idleCount > 0 ? (
                      <span className="idle-pip">{idleCount} IDLE</span>
                    ) : null}
                  </button>

                  <span className="dock-divider" aria-hidden="true" />

                  <div
                    className="dock-view-segment"
                    data-testid="map-view-toggle"
                    role="group"
                    aria-label="Map region view"
                  >
                    <button
                      id="view-anz-btn"
                      type="button"
                      aria-pressed={viewMode === 'anz'}
                      aria-label="Australia and New Zealand map view"
                      className={`view-toggle-btn mono ${viewMode === 'anz' ? 'active' : ''}`}
                      onClick={() => handleSwitchViewMode('anz')}
                      title="Australia & New Zealand map view"
                    >
                      ANZ
                    </button>
                    <button
                      id="view-apac-btn"
                      type="button"
                      aria-pressed={viewMode === 'apac'}
                      aria-label={
                        state.apacUnlocked
                          ? 'Asia-Pacific international map view'
                          : 'Preview Asia-Pacific gateways'
                      }
                      className={`view-toggle-btn mono ${viewMode === 'apac' ? 'active' : ''}`}
                      onClick={() => handleSwitchViewMode('apac')}
                      title={
                        state.apacUnlocked
                          ? 'Asia-Pacific international map view'
                          : 'Preview Asia-Pacific gateways'
                      }
                    >
                      APAC
                      {state.apacEligible && !state.apacUnlocked ? (
                        <span className="view-ready-dot" aria-hidden="true" />
                      ) : null}
                    </button>
                    <button
                      id="view-global-btn"
                      type="button"
                      aria-pressed={viewMode === 'global'}
                      aria-label={
                        state.globalUnlocked
                          ? 'Global intercontinental map view'
                          : 'Preview Global intercontinental gateways'
                      }
                      className={`view-toggle-btn mono ${viewMode === 'global' ? 'active' : ''}`}
                      onClick={() => handleSwitchViewMode('global')}
                      title={
                        state.globalUnlocked
                          ? 'Global intercontinental map view (Middle East, Europe, North & South America)'
                          : 'Preview Global intercontinental gateways (unlock with long-haul widebody)'
                      }
                    >
                      GLOBAL
                      {state.globalEligible && !state.globalUnlocked ? (
                        <span className="view-ready-dot" aria-hidden="true" />
                      ) : null}
                    </button>
                    <button
                      id="view-globe-btn"
                      type="button"
                      aria-pressed={viewMode === 'globe'}
                      aria-label="Interactive 3D Globe view"
                      className={`view-toggle-btn mono ${viewMode === 'globe' ? 'active' : ''}`}
                      onClick={() => handleSwitchViewMode('globe')}
                      title="Interactive matte-paper 3D Globe view"
                    >
                      3D
                    </button>
                  </div>

                  <span className="dock-divider" aria-hidden="true" />

                  <button
                    id="toggle-rivals-btn"
                    type="button"
                    aria-pressed={showRivals}
                    aria-label={`Rival airline corridors: ${showRivals ? 'On' : 'Off'}`}
                    className={`dock-action-btn dock-rivals-btn ${
                      showRivals ? 'active' : 'off'
                    }`}
                    onClick={() => setShowRivals((v) => !v)}
                    title="Toggle rival airline corridors"
                  >
                    <span
                      className={`rivals-toggle-dot ${showRivals ? 'on' : 'off'}`}
                      aria-hidden="true"
                    />
                    <span className="dock-label-desktop">
                      Rivals: {showRivals ? 'ON' : 'OFF'}
                    </span>
                    <span className="dock-label-mobile">Rivals</span>
                  </button>
                </div>
              </div>

              <div
                id="zoom-controls-rail"
                className="dock-zoom-rail"
                role="group"
                aria-label="Map zoom controls"
              >
                <button
                  id="zoom-in-btn"
                  type="button"
                  className="zoom-btn"
                  onClick={() =>
                    setZoom((z) => Math.min(2.6, Number((z + 0.2).toFixed(2))))
                  }
                  aria-label="Zoom in map"
                  title="Zoom in"
                >
                  +
                </button>
                <button
                  id="zoom-reset-btn"
                  type="button"
                  className="zoom-btn zoom-reset"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  aria-label={`Reset ${viewMode.toUpperCase()} map zoom to 1x`}
                  title={`Reset ${viewMode.toUpperCase()} zoom`}
                >
                  1×
                </button>
                <button
                  id="zoom-out-btn"
                  type="button"
                  className="zoom-btn"
                  onClick={() =>
                    setZoom((z) => Math.max(0.85, Number((z - 0.2).toFixed(2))))
                  }
                  aria-label="Zoom out map"
                  title="Zoom out"
                >
                  −
                </button>
              </div>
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
