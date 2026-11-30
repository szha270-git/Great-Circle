import {
  AIRCRAFT_BY_CODE,
  AIRPORTS_BY_CODE,
  CODESHARE_PARTNER_BY_HUB,
  COUNTRY_LABELS,
  SERVICE_TIER_CONFIG,
  formatMoneyCompact,
  formatPopCompact,
} from '../sim/catalog';
import {
  GATE_SLOT_BUNDLE_SIZE,
  HUB_EXTRA_SLOTS,
  HUB_UPGRADE_COST,
  NORTHERN_WAR_RISK_DAILY_PER_ROUTE,
  checkAircraftRouteCompatibility,
  checkAircraftRouteConnectivity,
  checkAircraftRouteRemoval,
  getAircraftRouteFrequency,
  getAircraftUtilisation,
  getAirportSeasonSummary,
  getCodesharePartnerForRoute,
  getEffectiveRouteDistanceKm,
  getEligibleTagLinksForRoute,
  getGateSlotUpgradeCost,
  getMaxAdditionalRoundTrips,
  getRoundTripHours,
} from '../sim/simulation';
import type {
  GameState,
  NorthernAirspacePolicy,
  Selection,
  ServiceTier,
} from '../types/game';

interface InspectorPanelProps {
  state: GameState;
  selection: Selection;
  onClose: () => void;
  onSelectRoute: (routeId: string) => void;
  onSelectAirport: (code: string) => void;
  onSetServiceTier: (routeId: string, tier: ServiceTier) => void;
  onSetNorthernAirspacePolicy: (policy: NorthernAirspacePolicy) => void;
  onAssignAircraft: (aircraftId: string, routeId: string) => void;
  onSetAircraftFrequency: (
    aircraftId: string,
    routeId: string,
    dailyRoundTrips: number
  ) => void;
  onUnassignAircraft: (aircraftId: string, routeId: string) => void;
  onCloseRoute: (routeId: string) => void;
  onCreateTagService: (
    routeAId: string,
    routeBId: string,
    preferredAircraftId?: string
  ) => void;
  onRemoveTagService: (tagServiceId: string) => void;
  onSignCodeshare: (partnerId: string) => void;
  onBuyGateSlots: (airportCode: string) => void;
  onUpgradeHub: (airportCode: string) => void;
  onUnlockApac: () => void;
  onOpenMarket: () => void;
  onOpenPartners: () => void;
}

export function InspectorPanel({
  state,
  selection,
  onClose,
  onSelectRoute,
  onSelectAirport,
  onSetServiceTier,
  onSetNorthernAirspacePolicy,
  onAssignAircraft,
  onSetAircraftFrequency,
  onUnassignAircraft,
  onCloseRoute,
  onCreateTagService,
  onRemoveTagService,
  onSignCodeshare,
  onBuyGateSlots,
  onUpgradeHub,
  onUnlockApac,
  onOpenMarket,
  onOpenPartners,
}: InspectorPanelProps) {
  if (!selection) return null;

  if (selection.type === 'airport') {
    const spec = AIRPORTS_BY_CODE[selection.code];
    const ap = state.airports[selection.code];
    if (!spec || !ap) return null;

    const slotPct = Math.min(100, Math.round((ap.usedSlots / Math.max(1, ap.gateSlots)) * 100));
    const slotOverflow = ap.usedSlots > ap.gateSlots;
    const pressurePct = Math.min(100, Math.round(ap.pressure * 100));
    const pressureTone =
      ap.pressure >= 0.8 || slotOverflow
        ? 'crimson'
        : ap.pressure >= 0.48
        ? 'amber'
        : '';

    const slotCost = getGateSlotUpgradeCost(ap);
    const connectedRoutes = state.routes.filter(
      (r) => r.from === spec.code || r.to === spec.code
    );
    const seasonSummary = getAirportSeasonSummary(spec, state.month);
    const isLockedApac = Boolean(spec.isApacGateway) && !state.apacUnlocked;
    const isLockedGlobal = Boolean(spec.isGlobalGateway) && !state.globalUnlocked;
    const isLockedGateway = isLockedApac || isLockedGlobal;
    const globalRegionBadge =
      spec.globalRegion === 'middle-east'
        ? 'Middle East Gateway'
        : spec.globalRegion === 'europe'
        ? 'Europe Gateway'
        : spec.globalRegion === 'north-america'
        ? 'North America Gateway'
        : spec.globalRegion === 'south-america'
        ? 'South America Gateway'
        : 'Global Gateway';

    const runwaySummary =
      spec.runwayLengthM >= 3200
        ? 'All aircraft incl. A380-800'
        : spec.runwayLengthM >= 2800
        ? 'Up to A350-900 / B787-9 (A380 needs 3,200m+)'
        : spec.runwayLengthM >= 2250
        ? 'Up to A321XLR (No widebodies)'
        : spec.runwayLengthM >= 1900
        ? 'Up to A220-300 / A320N (Short field)'
        : 'Regional only (ATR-72 / E190-E2)';

    return (
      <aside className="inspector-card" aria-label={`Airport inspector for ${spec.name}`}>
        <div className="card-header">
          <div>
            <div className="card-kicker">
              {COUNTRY_LABELS[spec.country]} · {spec.region}
            </div>
            <div className="card-title-row">
              <span className={`iata-pill ${ap.isHub ? 'hub' : ''}`}>{spec.code}</span>
              <h2 className="card-title">{spec.name}</h2>
            </div>
          </div>
          <button
            id="close-inspector"
            type="button"
            className="close-btn"
            onClick={onClose}
            aria-label="Close inspector"
          >
            ×
          </button>
        </div>

        <div className="card-body">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {spec.isApacGateway ? (
              <span className={`badge ${isLockedApac ? 'amber' : 'teal'}`}>
                {isLockedApac ? 'APAC Gateway · Locked' : 'APAC International Gateway'}
              </span>
            ) : null}
            {spec.isGlobalGateway ? (
              <span className={`badge ${isLockedGlobal ? 'amber' : 'codeshare'}`}>
                {isLockedGlobal ? `${globalRegionBadge} · Locked` : globalRegionBadge}
              </span>
            ) : null}
            {spec.cargoIndex && spec.cargoIndex >= 8 ? (
              <span className="badge brass">
                Cargo Hub {spec.cargoIndex}/10
              </span>
            ) : null}
            {CODESHARE_PARTNER_BY_HUB[spec.code] ? (
              <span className="badge codeshare">
                Partner Hub · {CODESHARE_PARTNER_BY_HUB[spec.code].name} (+
                {CODESHARE_PARTNER_BY_HUB[spec.code].feedBonusPct}%)
              </span>
            ) : null}
            {seasonSummary ? (
              <span
                className={`badge ${seasonSummary.tone}`}
                data-testid="airport-season-badge"
              >
                {seasonSummary.label}
              </span>
            ) : null}
          </div>

          {isLockedGlobal ? (
            <div className="callout-box warn">
              <strong>Global Gateway Locked:</strong> Acquire a long-haul widebody
              (<strong>A330-900neo</strong>, <strong>B787-9</strong>,{' '}
              <strong>A350-900</strong>, or <strong>A380-800</strong>) to unlock
              Europe, Middle East, North America, and South America corridors.
              <button
                type="button"
                className="btn-primary"
                style={{ marginTop: 8, width: '100%', justifyContent: 'center' }}
                onClick={onOpenMarket}
              >
                Open Fleet Market
              </button>
            </div>
          ) : isLockedApac ? (
            <div className="callout-box warn">
              <strong>Asia-Pacific Gateway Locked:</strong>{' '}
              {state.apacEligible
                ? 'Milestone reached! Unlock APAC gateways to launch long-haul flights here.'
                : 'Acquire an A321XLR / B787-9 or operate 4 active ANZ routes to unlock APAC gateways.'}
              {state.apacEligible ? (
                <button
                  type="button"
                  className="btn-primary"
                  style={{ marginTop: 8, width: '100%', justifyContent: 'center' }}
                  onClick={onUnlockApac}
                >
                  Unlock APAC Gateways
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="stat-grid">
            <div className="stat-box">
              <div className="stat-label">Population</div>
              <div className="stat-value">{formatPopCompact(ap.population)}</div>
              <div className="stat-sub mono">
                +{(spec.annualGrowthRate * 100).toFixed(1)}%/yr compounding
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Runway</div>
              <div className="stat-value">{spec.runwayLengthM.toLocaleString()}m</div>
              <div className="stat-sub">{runwaySummary}</div>
            </div>
          </div>

          <div className="stat-grid">
            <div className="stat-box">
              <div className="stat-label">Business Index</div>
              <div className="stat-value">{spec.businessIndex} / 10</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Leisure Index</div>
              <div className="stat-value">{spec.leisureIndex} / 10</div>
            </div>
          </div>

          <div className="meter-block">
            <div className="meter-header">
              <span>Daily Gate Slots</span>
              <span className={`mono ${slotOverflow ? 'stat-value neg' : ''}`} style={{ fontSize: 12 }}>
                {ap.usedSlots} / {ap.gateSlots} used
              </span>
            </div>
            <div className="meter-track">
              <div
                className={`meter-fill ${slotOverflow ? 'crimson' : slotPct > 85 ? 'amber' : ''}`}
                style={{ width: `${slotPct}%` }}
              />
            </div>
          </div>

          {ap.isConnected ? (
            <div className="meter-block">
              <div className="meter-header">
                <span>Terminal Backlog</span>
                <span className="mono" style={{ fontSize: 12 }}>
                  {Math.round(ap.backlog)} / {Math.round(ap.backlogCapacity)} pax
                </span>
              </div>
              <div className="meter-track">
                <div
                  className={`meter-fill ${pressureTone}`}
                  style={{ width: `${pressurePct}%` }}
                />
              </div>
              {state.gameMode === 'rush' && ap.overflowTimer > 0 ? (
                <div className="callout-box crimson">
                  <strong>
                    Rush Gridlock Countdown ({Math.round(ap.overflowTimer)}%):
                  </strong>{' '}
                  Terminal overflow in progress — add seats or slots before the ring
                  reaches 100%!
                </div>
              ) : pressureTone === 'crimson' ? (
                <div className="callout-box crimson">
                  <strong>Overcrowded!</strong> Dragging down reputation and incurring{' '}
                  <span className="mono">{formatMoneyCompact(ap.dailyDelayPenalty)}/day</span>{' '}
                  delays. Add frequency, upgauge aircraft, buy gate slots, or open a secondary hub.
                </div>
              ) : pressureTone === 'amber' ? (
                <div className="callout-box warn">
                  Backlog rising — add seats or expand slots before queues turn critical.
                </div>
              ) : null}
            </div>
          ) : !isLockedGateway ? (
            <div className="callout-box info">
              Not yet served. Click and drag from a hub or connected city to{' '}
              <strong>{spec.code}</strong> on the map to launch flights.
            </div>
          ) : null}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              id={`buy-slots-${spec.code}`}
              type="button"
              className="btn-primary"
              disabled={state.cash < slotCost || isLockedGateway}
              onClick={() => onBuyGateSlots(spec.code)}
            >
              <span>Buy +{GATE_SLOT_BUNDLE_SIZE} Gate Slots</span>
              <span className="mono">{formatMoneyCompact(slotCost)}</span>
            </button>

            {!spec.isApacGateway && !spec.isGlobalGateway && !ap.isHub ? (
              <button
                id={`upgrade-hub-${spec.code}`}
                type="button"
                className="btn-teal"
                disabled={state.cash < HUB_UPGRADE_COST}
                onClick={() => onUpgradeHub(spec.code)}
              >
                <span>Establish Hub (+{HUB_EXTRA_SLOTS} slots &amp; 1-stop)</span>
                <span className="mono">{formatMoneyCompact(HUB_UPGRADE_COST)}</span>
              </button>
            ) : ap.isHub ? (
              <div className="badge teal" style={{ alignSelf: 'flex-start' }}>
                {ap.isPrimaryHub ? 'Primary Hub · 1-Stop & Feed Active' : 'Secondary Hub · 1-Stop & Feed Active'}
              </div>
            ) : null}
          </div>

          <div>
            <div className="section-label">
              Routes Serving {spec.code} ({connectedRoutes.length})
            </div>
            {connectedRoutes.length === 0 ? (
              <div className="row-sub">No active routes yet. Drag from {spec.code} to any airport.</div>
            ) : (
              <div className="item-list">
                {connectedRoutes.map((r) => {
                  const other = r.from === spec.code ? r.to : r.from;
                  const otherSpec = AIRPORTS_BY_CODE[other];
                  return (
                    <div
                      key={r.id}
                      className="list-row clickable"
                      onClick={() => onSelectRoute(r.id)}
                    >
                      <div className="row-main">
                        <div className="row-title">
                          <span className="mono">
                            {spec.code} ⇄ {other}
                          </span>
                          <span className="row-sub">{otherSpec.name}</span>
                        </div>
                        <div className="row-sub mono">
                          {SERVICE_TIER_CONFIG[r.serviceTier].short} · {r.passengersCarried}/{r.totalDemand} pax
                        </div>
                      </div>
                      <span
                        className={`mono stat-value ${r.dailyProfit >= 0 ? 'pos' : 'neg'}`}
                        style={{ fontSize: 12 }}
                      >
                        {formatMoneyCompact(r.dailyProfit, true)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </aside>
    );
  }

  if (selection.type === 'route') {
    const route = state.routes.find((r) => r.id === selection.id);
    if (!route) return null;

    const fromSpec = AIRPORTS_BY_CODE[route.from];
    const toSpec = AIRPORTS_BY_CODE[route.to];
    const routeById = Object.fromEntries(state.routes.map((r) => [r.id, r]));
    const effDistKm = getEffectiveRouteDistanceKm(route);

    const assignedFleet = state.fleet.filter(
      (f) => getAircraftRouteFrequency(f, route.id) > 0
    );
    const otherFleet = state.fleet
      .filter((f) => getAircraftRouteFrequency(f, route.id) === 0)
      .sort((a, b) => {
        const specA = AIRCRAFT_BY_CODE[a.specCode];
        const specB = AIRCRAFT_BY_CODE[b.specCode];
        const aCan =
          a.aogDaysRemaining === 0 &&
          checkAircraftRouteCompatibility(specA, fromSpec, toSpec, effDistKm)
            .compatible &&
          checkAircraftRouteConnectivity(a, route, state.routes).compatible &&
          getMaxAdditionalRoundTrips(a, route, state.routes) >= 1
            ? 0
            : 1;
        const bCan =
          b.aogDaysRemaining === 0 &&
          checkAircraftRouteCompatibility(specB, fromSpec, toSpec, effDistKm)
            .compatible &&
          checkAircraftRouteConnectivity(b, route, state.routes).compatible &&
          getMaxAdditionalRoundTrips(b, route, state.routes) >= 1
            ? 0
            : 1;
        if (aCan !== bCan) return aCan - bCan;
        return (
          getAircraftUtilisation(b, state.routes).remainingHours -
          getAircraftUtilisation(a, state.routes).remainingHours
        );
      });

    const assignableCount = otherFleet.filter((ac) => {
      if (ac.aogDaysRemaining > 0) return false;
      const spec = AIRCRAFT_BY_CODE[ac.specCode];
      return (
        checkAircraftRouteCompatibility(spec, fromSpec, toSpec, effDistKm)
          .compatible &&
        checkAircraftRouteConnectivity(ac, route, state.routes).compatible &&
        getMaxAdditionalRoundTrips(ac, route, state.routes) >= 1
      );
    }).length;

    const tiers: ServiceTier[] = ['full-service', 'low-cost', 'extra-low-cost'];
    const activeTierCfg = SERVICE_TIER_CONFIG[route.serviceTier];

    const knockTone =
      route.knockOnRiskLevel === 'High'
        ? 'crimson'
        : route.knockOnRiskLevel === 'Moderate'
        ? 'amber'
        : 'sage';

    const activeTag = route.tagServiceId
      ? state.tagServices.find((ts) => ts.id === route.tagServiceId) ?? null
      : null;
    const eligibleTagLinks = activeTag
      ? []
      : getEligibleTagLinksForRoute(state, route.id);
    const routePartner = getCodesharePartnerForRoute(route);
    const partnerAgreement = routePartner
      ? state.codeshares.find((c) => c.partnerId === routePartner.id) ?? null
      : null;
    const partnerBlockedByOverflight = Boolean(
      routePartner?.blockedByNorthernOverflight &&
        state.northernAirspacePolicy === 'permit'
    );
    const canQuickSignPartner =
      Boolean(routePartner) &&
      !partnerBlockedByOverflight &&
      (!partnerAgreement || partnerAgreement.status === 'suspended') &&
      route.activeAircraftCount > 0 &&
      state.reputation >= (routePartner?.minReputation ?? 70) &&
      (state.gameMode === 'sandbox' ||
        state.cash >= (routePartner?.monthlyFee ?? 0));

    return (
      <aside className="inspector-card" aria-label={`Route inspector ${route.from} to ${route.to}`}>
        <div className="card-header">
          <div>
            <div className="card-kicker">
              GREAT-CIRCLE SECTOR · {route.distanceKm.toLocaleString()} KM
              {effDistKm > route.distanceKm
                ? ` → ${effDistKm.toLocaleString()} KM DETOUR`
                : ''}
            </div>
            <div className="card-title-row">
              <button
                type="button"
                className="iata-pill"
                onClick={() => onSelectAirport(route.from)}
                title={`Inspect ${fromSpec.name}`}
              >
                {route.from}
              </button>
              <span className="mono" style={{ color: 'var(--ink-subtle)' }}>
                ⇄
              </span>
              <button
                type="button"
                className="iata-pill"
                onClick={() => onSelectAirport(route.to)}
                title={`Inspect ${toSpec.name}`}
              >
                {route.to}
              </button>
              <h2 className="card-title" style={{ fontSize: 15 }}>
                {fromSpec.name}–{toSpec.name}
              </h2>
            </div>
          </div>
          <button
            id="close-inspector"
            type="button"
            className="close-btn"
            onClick={onClose}
            aria-label="Close inspector"
          >
            ×
          </button>
        </div>

        <div className="card-body">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <span className={`badge ${knockTone}`}>
              BITRE Cancel {route.cancelRiskPct}% · Knock-On {route.knockOnRiskLevel}
            </span>
            {route.pausedByNotam ? (
              <span className="badge amber" data-testid="notam-paused-badge">
                Paused · ME Airspace NOTAM ({state.globalModifiers.meNotamDays}d)
              </span>
            ) : (route.notamDetourPct ?? 0) > 0 ? (
              <span className="badge amber" data-testid="notam-detour-badge">
                ME NOTAM Detour +{route.notamDetourPct}% ({state.globalModifiers.meNotamDays}d)
              </span>
            ) : null}
            {(route.detourPct ?? 0) > 0 ? (
              <span className="badge amber" data-testid="northern-detour-badge">
                Northern Airspace Detour +{route.detourPct}%
              </span>
            ) : (route.warRiskSurcharge ?? 0) > 0 ? (
              <span className="badge crimson" data-testid="war-risk-badge">
                War-Risk +{formatMoneyCompact(route.warRiskSurcharge ?? 0)}/d
              </span>
            ) : null}
            {route.codesharePartnerName && route.codeshareBonusPct ? (
              <span
                className={`badge ${
                  partnerAgreement?.status === 'warned' ? 'amber' : 'codeshare'
                }`}
                data-testid="codeshare-badge"
                title={`Codeshare with ${route.codesharePartnerName} (${route.codesharePartnerCode}) boosts passenger feed & belly cargo by +${route.codeshareBonusPct}%`}
              >
                Codeshare · {route.codesharePartnerName} +{route.codeshareBonusPct}%
                {partnerAgreement?.status === 'warned' ? ' (Warned)' : ''}
              </span>
            ) : null}
            {activeTag ? (
              <span
                className="badge brass"
                data-testid="tag-route-badge"
                title={`One-stop fifth-freedom tag: ${activeTag.originCode} → ${activeTag.stopoverCode} → ${activeTag.gatewayCode}`}
              >
                5th Freedom · {activeTag.originCode}–{activeTag.stopoverCode}–
                {activeTag.gatewayCode}
              </span>
            ) : null}
            {route.seasonLabel ? (
              <span
                className={`badge ${route.seasonMultiplier < 1 ? 'neutral' : 'amber'}`}
                data-testid="route-season-badge"
              >
                {route.seasonLabel}
              </span>
            ) : null}
            {route.hubFeedBonusPct > 0 ? (
              <span
                className="badge sage"
                data-testid="hub-feed-badge"
                title={`Domestic feeder spokes boost international load factor & belly cargo by +${route.hubFeedBonusPct}%`}
              >
                Hub feed +{route.hubFeedBonusPct}% ({route.hubFeedSpokes} spokes)
              </span>
            ) : null}
            {route.hasDrivingPenalty ? (
              <span className="badge neutral">&lt;300 km Drive Penalty</span>
            ) : null}
            {route.connectingDemand > 0 ? (
              <span className="badge teal">
                +{route.connectingDemand} 1-Stop Pax
              </span>
            ) : null}
            {route.throttleFactor < 0.99 ? (
              <span className="badge crimson">
                Throttled ({Math.round(route.throttleFactor * 100)}%)
              </span>
            ) : null}
          </div>

          {route.crossesNorthernAirspace ? (
            <div
              className="airspace-policy-card"
              data-testid="route-airspace-policy-card"
            >
              <div className="airspace-policy-head">
                <span className="section-label" style={{ marginBottom: 0 }}>
                  Northern Airspace Routing Policy
                </span>
                <span className="mono row-sub">
                  {state.northernAirspacePolicy === 'avoid'
                    ? `${effDistKm.toLocaleString()} km (+${route.detourPct ?? 16}%)`
                    : `${route.distanceKm.toLocaleString()} km direct`}
                </span>
              </div>
              <div
                className="segmented two"
                role="group"
                aria-label="Northern airspace routing policy"
              >
                <button
                  id="route-policy-avoid"
                  type="button"
                  className={`seg-btn ${
                    state.northernAirspacePolicy === 'avoid' ? 'active' : ''
                  }`}
                  onClick={() => onSetNorthernAirspacePolicy('avoid')}
                >
                  <span>Avoid restricted</span>
                  <small>+{route.detourPct || 16}% detour · keeps alliances</small>
                </button>
                <button
                  id="route-policy-permit"
                  type="button"
                  className={`seg-btn ${
                    state.northernAirspacePolicy === 'permit' ? 'active' : ''
                  }`}
                  onClick={() => onSetNorthernAirspacePolicy('permit')}
                >
                  <span>Permit overflight</span>
                  <small>
                    +{formatMoneyCompact(NORTHERN_WAR_RISK_DAILY_PER_ROUTE)}/d war-risk
                  </small>
                </button>
              </div>
              <div className="row-sub">
                {state.northernAirspacePolicy === 'avoid'
                  ? 'Detouring south via Central Asia adds distance, block hours & fuel burn — Eurasia Express gains a direct-overflight edge, while Nihon Sky & Albion Air codeshares stay open.'
                  : 'Flying direct saves fuel & time, but incurs war-risk insurance, daily Western/Japanese reputation drag, and suspends/blocks Nihon Sky & Albion Air codeshares.'}
              </div>
            </div>
          ) : null}

          {routePartner &&
          (!partnerAgreement || partnerAgreement.status === 'suspended') ? (
            <div
              className={`callout-box ${
                partnerBlockedByOverflight || partnerAgreement?.status === 'suspended'
                  ? 'warn'
                  : 'info'
              }`}
              data-testid="codeshare-offer-box"
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <strong>
                    {partnerBlockedByOverflight
                      ? `Codeshare Blocked · ${routePartner.name}`
                      : partnerAgreement?.status === 'suspended'
                      ? `Codeshare Suspended · ${routePartner.name}`
                      : `Codeshare Available · ${routePartner.name} (${routePartner.code})`}
                  </strong>
                  <div style={{ marginTop: 2 }}>
                    {partnerBlockedByOverflight ? (
                      <>
                        Blocked while Northern overflight is permitted. Switch to{' '}
                        <strong>Avoid restricted airspace</strong> to partner at{' '}
                        {routePartner.hubCode}.
                      </>
                    ) : (
                      <>
                        +{routePartner.feedBonusPct}% passenger &amp; cargo feed via{' '}
                        {routePartner.hubCode} ·{' '}
                        <span className="mono">
                          {formatMoneyCompact(routePartner.monthlyFee)}/mo
                        </span>
                        {state.reputation < routePartner.minReputation
                          ? ` (needs ≥${routePartner.minReputation}% rep)`
                          : ''}
                      </>
                    )}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    id={`route-sign-codeshare-${routePartner.id}`}
                    type="button"
                    className="btn-teal"
                    style={{ padding: '4px 9px', fontSize: 11 }}
                    disabled={!canQuickSignPartner}
                    onClick={() => onSignCodeshare(routePartner.id)}
                  >
                    {partnerAgreement?.status === 'suspended'
                      ? 'Re-sign'
                      : 'Sign Codeshare'}
                  </button>
                  <button
                    type="button"
                    className="btn-outline"
                    style={{ padding: '4px 8px', fontSize: 10.5 }}
                    onClick={onOpenPartners}
                  >
                    Partners
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {activeTag ? (
            <div className="tag-service-card" data-testid="tag-service-card">
              <div className="tag-card-head">
                <div>
                  <div className="card-kicker" style={{ marginBottom: 1 }}>
                    ONE-STOP FIFTH-FREEDOM TAG SERVICE
                  </div>
                  <div className="tag-corridor-title mono">
                    <span>{activeTag.originCode}</span>
                    <span className="tag-arrow">→</span>
                    <span className="tag-stop-pill">{activeTag.stopoverCode}</span>
                    <span className="tag-arrow">→</span>
                    <span>{activeTag.gatewayCode}</span>
                  </div>
                </div>
                <button
                  id="unlink-tag-btn"
                  type="button"
                  className="btn-outline"
                  style={{ fontSize: 10.5, padding: '3px 8px' }}
                  onClick={() => onRemoveTagService(activeTag.id)}
                >
                  Unlink Tag
                </button>
              </div>

              {(() => {
                const tagPlane = state.fleet.find(
                  (f) => f.id === activeTag.aircraftId
                );
                const pairedRouteId =
                  route.id === activeTag.leg1RouteId
                    ? activeTag.leg2RouteId
                    : activeTag.leg1RouteId;
                const pairedLabel =
                  route.id === activeTag.leg1RouteId
                    ? `${activeTag.stopoverCode} ⇄ ${activeTag.gatewayCode}`
                    : `${activeTag.originCode} ⇄ ${activeTag.stopoverCode}`;
                return (
                  <>
                    <div className="row-sub mono" style={{ marginBottom: 6 }}>
                      Single aircraft:{' '}
                      <strong>
                        {tagPlane
                          ? `${tagPlane.specCode} (${tagPlane.registration})`
                          : activeTag.aircraftId}
                      </strong>{' '}
                      · {activeTag.dailySeatsPerLeg} seats/leg
                    </div>
                    <div className="tag-streams-grid">
                      <div className="tag-stream-row">
                        <span className="tag-stream-label">
                          Leg 1 Local ({activeTag.originCode}⇄{activeTag.stopoverCode})
                        </span>
                        <span className="mono">
                          {activeTag.leg1LocalPassengers} / {activeTag.leg1LocalDemand} pax
                        </span>
                      </div>
                      <div className="tag-stream-row">
                        <span className="tag-stream-label">
                          Leg 2 Local ({activeTag.stopoverCode}⇄{activeTag.gatewayCode})
                        </span>
                        <span className="mono">
                          {activeTag.leg2LocalPassengers} / {activeTag.leg2LocalDemand} pax
                        </span>
                      </div>
                      <div className="tag-stream-row highlight">
                        <span className="tag-stream-label">
                          Through ({activeTag.originCode}⇄{activeTag.gatewayCode} -
                          {activeTag.throughDiscountPct}%)
                        </span>
                        <span className="mono" style={{ whiteSpace: 'nowrap' }}>
                          {activeTag.throughPassengers}/{activeTag.throughDemand} · +
                          {formatMoneyCompact(activeTag.throughDailyRevenue)}/d
                        </span>
                      </div>
                    </div>
                    <div className="tag-card-foot">
                      <span className="mono">
                        Combined 2-Leg Net:{' '}
                        <strong
                          className={
                            activeTag.combinedDailyProfit >= 0
                              ? 'stat-value pos'
                              : 'stat-value neg'
                          }
                          style={{ fontSize: 11.5 }}
                        >
                          {formatMoneyCompact(activeTag.combinedDailyProfit, true)}/d
                        </strong>
                      </span>
                      <button
                        type="button"
                        className="btn-outline mono"
                        style={{ fontSize: 10, padding: '2px 7px' }}
                        onClick={() => onSelectRoute(pairedRouteId)}
                      >
                        Inspect {pairedLabel} →
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          ) : eligibleTagLinks.length > 0 ? (
            <div className="tag-service-card offer" data-testid="tag-link-options">
              <div className="card-kicker" style={{ marginBottom: 4 }}>
                ONE-STOP FIFTH-FREEDOM TAG OPPORTUNITY
              </div>
              <div className="row-sub" style={{ marginBottom: 6 }}>
                Link this sector with a connected trunk on a single long-haul aircraft to capture local + through traffic:
              </div>
              <div className="item-list">
                {eligibleTagLinks.map((link) => (
                  <div
                    key={`${link.leg1RouteId}-${link.leg2RouteId}`}
                    className="list-row"
                    style={{ padding: '6px 8px' }}
                  >
                    <div className="row-main">
                      <div className="row-title mono" style={{ fontSize: 12 }}>
                        {link.originCode} → {link.stopoverCode} → {link.gatewayCode}
                      </div>
                      <div className="row-sub mono">
                        ~{link.estimatedThroughDemand} through pax/d ·{' '}
                        {link.bestAircraft
                          ? `${link.bestAircraft.specCode} (${link.bestAircraft.registration})`
                          : 'Needs compatible long-haul plane'}
                      </div>
                    </div>
                    <button
                      id={`link-tag-${link.originCode}-${link.stopoverCode}-${link.gatewayCode}`}
                      type="button"
                      className="btn-primary"
                      style={{ padding: '5px 10px', fontSize: 11 }}
                      disabled={!link.bestAircraft}
                      onClick={() =>
                        onCreateTagService(
                          link.leg1RouteId,
                          link.leg2RouteId,
                          link.bestAircraft?.id
                        )
                      }
                    >
                      Link Tag
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {fromSpec.country !== toSpec.country &&
          route.hubFeedBonusPct === 0 &&
          ((state.airports[route.from]?.isHub && !fromSpec.isApacGateway) ||
            (state.airports[route.to]?.isHub && !toSpec.isApacGateway)) ? (
            <div className="callout-box info" data-testid="hub-feed-tip">
              <strong>Hub Feed Bonus:</strong> Operate 2+ domestic feeder routes at{' '}
              <strong>
                {state.airports[route.from]?.isHub && !fromSpec.isApacGateway
                  ? route.from
                  : route.to}
              </strong>{' '}
              for up to <strong>+20%</strong> international load factor &amp; belly cargo.
            </div>
          ) : null}

          {route.aogAircraftCount > 0 && route.activeAircraftCount === 0 ? (
            <div className="callout-box crimson">
              <strong>Route Halted (AOG Maintenance):</strong> Assigned aircraft is
              grounded. Assign another plane with spare daily hours below to resume flights.
            </div>
          ) : route.aogAircraftCount > 0 ? (
            <div className="callout-box warn">
              <strong>Partial AOG Disruption:</strong> {route.aogAircraftCount} assigned
              aircraft grounded in maintenance.
            </div>
          ) : null}

          <div className="stat-grid three">
            <div className="stat-box">
              <div className="stat-label">Demand</div>
              <div className="stat-value">{route.totalDemand}</div>
              <div className="stat-sub mono">
                {route.directDemand} dir{route.connectingDemand > 0 ? `+${route.connectingDemand}` : ''}
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Seats / Load</div>
              <div className="stat-value">{route.dailySeats}</div>
              <div className="stat-sub mono">
                {Math.round(route.loadFactor * 100)}% LF
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Daily Net</div>
              <div
                className={`stat-value ${
                  route.dailyProfit > 0 ? 'pos' : route.dailyProfit < 0 ? 'neg' : ''
                }`}
              >
                {formatMoneyCompact(route.dailyProfit, true)}
              </div>
              <div className="stat-sub mono">
                Anc +{formatMoneyCompact(route.dailyAncillaryRevenue)} · Cargo +{formatMoneyCompact(route.dailyCargoRevenue)}
              </div>
            </div>
          </div>

          {route.rivalOverlap.length > 0 ? (
            <div className="rival-share-box">
              <div className="meter-header" style={{ marginBottom: 4 }}>
                <span>Sector Market Share</span>
                <span className="mono" style={{ fontSize: 11.5 }}>
                  You {route.playerSharePct}%
                </span>
              </div>
              <div className="share-bar-track">
                <div
                  className="share-bar-seg player"
                  style={{ width: `${route.playerSharePct}%` }}
                  title={`${state.airlineName}: ${route.playerSharePct}%`}
                />
                {route.rivalOverlap.map((rv) => (
                  <div
                    key={rv.rivalId}
                    className="share-bar-seg"
                    style={{
                      width: `${rv.sharePct}%`,
                      backgroundColor: rv.color,
                    }}
                    title={`${rv.name} (${rv.code}): ${rv.sharePct}%`}
                  />
                ))}
              </div>
              <div className="rival-share-legend">
                <span>
                  <i className="share-dot" style={{ background: 'var(--teal)' }} />
                  {state.airlineName} ({route.playerSharePct}%)
                </span>
                {route.rivalOverlap.map((rv) => (
                  <span key={rv.rivalId}>
                    <i className="share-dot" style={{ background: rv.color }} />
                    {rv.name} ({rv.sharePct}%)
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          {route.unservedPassengers > 25 ? (
            <div className="callout-box warn">
              <strong>{route.unservedPassengers} unserved pax/day</strong> spilling into
              airport backlog. Increase frequency, assign another aircraft, or upgauge seats.
            </div>
          ) : null}

          <div>
            <div className="section-label">Service Tier</div>
            <div className="segmented" role="group" aria-label="Route service tier">
              {tiers.map((tier) => {
                const cfg = SERVICE_TIER_CONFIG[tier];
                return (
                  <button
                    key={tier}
                    id={`service-${tier}`}
                    type="button"
                    className={`seg-btn ${route.serviceTier === tier ? 'active' : ''}`}
                    onClick={() => onSetServiceTier(route.id, tier)}
                  >
                    <span>{cfg.label}</span>
                    <small>
                      {Math.round(cfg.baseFareMult * 100)}% · +${cfg.ancillaryPerPax}
                    </small>
                  </button>
                );
              })}
            </div>
            <div className="row-sub" style={{ marginTop: 5 }}>
              {activeTierCfg.tagline}
            </div>
          </div>

          <div>
            <div className="section-label">
              Assigned Aircraft ({assignedFleet.length}) · {route.dailyRoundTrips} Daily Slots
            </div>
            {assignedFleet.length === 0 ? (
              <div className="callout-box info">
                No aircraft operating this sector yet. Assign a plane with spare daily hours below.
              </div>
            ) : (
              <div className="item-list">
                {assignedFleet.map((ac) => {
                  const spec = AIRCRAFT_BY_CODE[ac.specCode];
                  const isAog = ac.aogDaysRemaining > 0;
                  const freq = getAircraftRouteFrequency(ac, route.id);
                  const rtHours = getRoundTripHours(
                    spec,
                    effDistKm,
                    route.serviceTier
                  );
                  const util = getAircraftUtilisation(ac, state.routes);
                  const maxAdd = getMaxAdditionalRoundTrips(ac, route, state.routes);
                  const canAddMore = !isAog && maxAdd >= 1;
                  const removal = checkAircraftRouteRemoval(ac, route.id, state.routes);

                  return (
                    <div
                      key={ac.id}
                      className={`list-row assigned-plane-row ${isAog ? 'aog-row' : ''}`}
                    >
                      <div className="row-main">
                        <div className="row-title">
                          <span className="mono">{ac.specCode}</span>
                          <span className="badge neutral">{ac.registration}</span>
                          <span className="badge teal">
                            {util.usedHours.toFixed(1)}/{util.maxHours}h
                          </span>
                          {!removal.canRemove ? (
                            <span className="badge amber" title={removal.reason}>
                              Bridge
                            </span>
                          ) : null}
                          {isAog ? (
                            <span className="badge crimson">
                              AOG {ac.aogDaysRemaining * 24}h
                            </span>
                          ) : null}
                        </div>
                        <div className="row-sub mono">
                          {isAog
                            ? `${ac.aogReason ?? 'Maintenance'} · Halted`
                            : `${spec.seats} seats · ${freq * 2} flights/day (${(freq * 2 * spec.seats).toLocaleString()} seats/day) · ${(freq * rtHours).toFixed(1)}h`}
                        </div>
                      </div>

                      <div className="assigned-controls">
                        <div
                          className="freq-stepper"
                          role="group"
                          aria-label={`Daily return frequency for ${ac.registration}`}
                        >
                          <button
                            id={`freq-dec-${ac.id}`}
                            type="button"
                            className="freq-btn"
                            disabled={isAog || freq <= 1}
                            onClick={() =>
                              onSetAircraftFrequency(ac.id, route.id, freq - 1)
                            }
                            aria-label={`Decrease daily frequency for ${ac.registration}`}
                            title="Decrease daily frequency"
                          >
                            −
                          </button>
                          <span className="freq-val mono" data-testid={`freq-val-${ac.id}`}>
                            {freq}×
                          </span>
                          <button
                            id={`freq-inc-${ac.id}`}
                            type="button"
                            className="freq-btn"
                            disabled={!canAddMore}
                            onClick={() =>
                              onSetAircraftFrequency(ac.id, route.id, freq + 1)
                            }
                            aria-label={`Increase daily frequency for ${ac.registration}`}
                            title={
                              canAddMore
                                ? `Add +1×/day (+${rtHours.toFixed(1)}h)`
                                : `Needs ${rtHours.toFixed(1)}h free (${util.remainingHours.toFixed(1)}h remaining)`
                            }
                          >
                            +
                          </button>
                        </div>
                        <button
                          type="button"
                          className="btn-outline"
                          title={
                            removal.canRemove
                              ? `Unassign ${ac.registration} from ${route.from} ⇄ ${route.to}`
                              : removal.reason
                          }
                          onClick={() => onUnassignAircraft(ac.id, route.id)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 6,
              }}
            >
              <span className="section-label" style={{ marginBottom: 0 }}>
                Available Fleet ({assignableCount} ready)
              </span>
              <button
                type="button"
                className="btn-outline"
                style={{ fontSize: 10.5, padding: '3px 8px' }}
                onClick={onOpenMarket}
              >
                + Buy / Lease
              </button>
            </div>

            {otherFleet.length === 0 ? (
              <div className="row-sub">
                All fleet aircraft are already scheduled on this route. Lease or buy another plane to expand further.
              </div>
            ) : (
              <div className="item-list">
                {otherFleet.map((ac) => {
                  const spec = AIRCRAFT_BY_CODE[ac.specCode];
                  const isAog = ac.aogDaysRemaining > 0;
                  const compat = checkAircraftRouteCompatibility(
                    spec,
                    fromSpec,
                    toSpec,
                    effDistKm
                  );
                  const connectivity = checkAircraftRouteConnectivity(
                    ac,
                    route,
                    state.routes
                  );
                  const rtHours = getRoundTripHours(
                    spec,
                    effDistKm,
                    route.serviceTier
                  );
                  const util = getAircraftUtilisation(ac, state.routes);
                  const maxAdd = getMaxAdditionalRoundTrips(ac, route, state.routes);
                  const canAssign =
                    compat.compatible &&
                    connectivity.compatible &&
                    !isAog &&
                    maxAdd >= 1;

                  const otherRoutesSummary = ac.assignments
                    .map((a) => {
                      const otherRoute = routeById[a.routeId];
                      return otherRoute
                        ? `${otherRoute.from}–${otherRoute.to} (${a.dailyRoundTrips}×)`
                        : null;
                    })
                    .filter(Boolean)
                    .join(', ');

                  const disableReason = isAog
                    ? `In AOG Maintenance (${ac.aogDaysRemaining * 24}h remaining)`
                    : !compat.compatible && compat.reason
                    ? compat.reason
                    : !connectivity.compatible && connectivity.reason
                    ? connectivity.reason
                    : maxAdd < 1
                    ? `Needs ${rtHours.toFixed(1)}h/day · only ${util.remainingHours.toFixed(1)}h remaining`
                    : undefined;

                  return (
                    <div
                      key={ac.id}
                      className={`list-row ${canAssign ? '' : 'incompatible'}`}
                    >
                      <div className="row-main">
                        <div className="row-title">
                          <span className="mono">{ac.specCode}</span>
                          <span className="badge neutral">{ac.registration}</span>
                          {isAog ? (
                            <span className="badge crimson">
                              AOG {ac.aogDaysRemaining * 24}h
                            </span>
                          ) : ac.assignments.length === 0 ? (
                            <span className="badge sage">IDLE</span>
                          ) : (
                            <>
                              <span
                                className={`badge ${
                                  connectivity.compatible && maxAdd >= 1
                                    ? 'teal'
                                    : 'amber'
                                }`}
                              >
                                {util.remainingHours.toFixed(1)}h free
                              </span>
                              {!connectivity.compatible ? (
                                <span className="badge amber">Disconnected</span>
                              ) : null}
                            </>
                          )}
                        </div>
                        <div className="row-sub mono">
                          {spec.seats} seats · {rtHours.toFixed(1)}h/rt · {util.usedHours.toFixed(1)}/{util.maxHours}h used
                        </div>
                        {otherRoutesSummary ? (
                          <div className="row-sub">
                            Scheduled: <span className="mono">{otherRoutesSummary}</span>
                          </div>
                        ) : null}
                        {disableReason ? (
                          <div className="row-reason">{disableReason}</div>
                        ) : null}
                      </div>
                      <button
                        id={`assign-ac-${ac.id}`}
                        type="button"
                        className="btn-outline"
                        disabled={!canAssign}
                        title={disableReason ?? `Assign ${ac.registration} to ${route.from} ⇄ ${route.to}`}
                        onClick={() => onAssignAircraft(ac.id, route.id)}
                      >
                        Assign
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div style={{ marginTop: 'auto', paddingTop: 6 }}>
            <button
              id="close-route-btn"
              type="button"
              className="btn-danger-outline"
              onClick={() => onCloseRoute(route.id)}
            >
              Close Route ({route.from} ⇄ {route.to})
            </button>
          </div>
        </div>
      </aside>
    );
  }

  return null;
}
